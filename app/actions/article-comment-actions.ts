'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getCurrentUserProfile, verifyAdmin, verifyAuthenticatedUser } from '@/lib/auth/roles';
import { checkRateLimit } from '@/lib/rateLimit';
import { isArticlePubliclyLive } from '@/lib/articles/public-filters';
import {
  validateCommentBody,
  type ArticleCommentItem,
  type CommentModerationStatus,
} from '@/lib/articles/comments';
import { getSupabaseAdmin } from '@/utils/supabase/admin';

export interface AdminCommentItem {
  id: string;
  articleId: string;
  articleTitle: string;
  articleSlug: string;
  authorName: string;
  authorEmail: string;
  body: string;
  status: CommentModerationStatus;
  parentId: string | null;
  createdAt: string;
}

const UuidSchema = z.string().uuid('Identifiant invalide.');

const CreateCommentSchema = z.object({
  articleId: UuidSchema,
  parentId: UuidSchema.optional().nullable(),
  body: z.string(),
});

const ListAdminCommentsSchema = z
  .object({
    status: z.enum(['all', 'visible', 'hidden', 'deleted']).optional(),
    search: z.string().trim().max(120).optional(),
  })
  .optional();

const ModerateCommentSchema = z.object({
  commentId: UuidSchema,
  nextStatus: z.enum(['visible', 'hidden', 'deleted']),
});

/**
 * Liste les commentaires visibles d'un article publié (sans jamais exposer d'email).
 */
export async function listPublicArticleComments(articleId: string): Promise<ArticleCommentItem[]> {
  const parsedId = UuidSchema.safeParse(articleId);
  if (!parsedId.success) return [];

  const [currentUser, supabaseAdmin] = [await getCurrentUserProfile(), getSupabaseAdmin()];

  const { data: article } = await supabaseAdmin
    .from('articles')
    .select('id, status, published_at')
    .eq('id', parsedId.data)
    .maybeSingle();

  if (!article || !isArticlePubliclyLive(String(article.status), article.published_at as string | null)) {
    return [];
  }

  const { data: comments, error } = await supabaseAdmin
    .from('article_comments')
    .select('id, article_id, user_id, parent_id, body, created_at')
    .eq('article_id', parsedId.data)
    .eq('status', 'visible')
    .order('created_at', { ascending: true })
    .limit(200);

  if (error || !comments || comments.length === 0) {
    return [];
  }

  const userIds = Array.from(new Set(comments.map((c) => String(c.user_id))));
  const { data: authors } = await supabaseAdmin
    .from('profiles')
    .select('id, full_name, avatar_url')
    .in('id', userIds);

  const authorMap = new Map<string, { fullName: string; avatarUrl: string | null }>();
  for (const a of authors || []) {
    authorMap.set(a.id, {
      fullName: a.full_name || 'Membre Ayibuzz',
      avatarUrl: a.avatar_url || null,
    });
  }

  return comments.map((row) => {
    const author = authorMap.get(String(row.user_id)) || {
      fullName: 'Membre Ayibuzz',
      avatarUrl: null,
    };
    const isOwner = Boolean(currentUser && currentUser.id === row.user_id);
    const isAdmin = currentUser?.role === 'admin';
    return {
      id: String(row.id),
      articleId: String(row.article_id),
      parentId: (row.parent_id as string | null) ?? null,
      body: String(row.body),
      createdAt: String(row.created_at),
      author: {
        id: String(row.user_id),
        fullName: author.fullName,
        avatarUrl: author.avatarUrl,
      },
      canDelete: isOwner || isAdmin,
    };
  });
}

/**
 * Publie immédiatement un commentaire ou une réponse à 1 niveau (utilisateurs connectés).
 */
export async function createArticleComment(
  input: z.input<typeof CreateCommentSchema>
): Promise<{
  success: boolean;
  data?: ArticleCommentItem;
  error?: string;
  diagnosticId?: string;
}> {
  const diagnosticId = 'cmt_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAuthenticatedUser();
    if (!auth.authorized) {
      return { success: false, error: 'Connectez-vous pour commenter.', diagnosticId };
    }

    const rate = checkRateLimit(`comment:${auth.profile.id}`);
    if (!rate.allowed) {
      return {
        success: false,
        error: `Vous commentez trop vite. Réessayez dans ${rate.retryAfterSeconds}s.`,
        diagnosticId,
      };
    }

    const parsed = CreateCommentSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: 'Paramètres de commentaire invalides.', diagnosticId };
    }

    const bodyValidation = validateCommentBody(parsed.data.body);
    if (!bodyValidation.valid) {
      return { success: false, error: bodyValidation.error, diagnosticId };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: article } = await supabaseAdmin
      .from('articles')
      .select('id, slug, status, published_at')
      .eq('id', parsed.data.articleId)
      .maybeSingle();

    if (!article || !isArticlePubliclyLive(String(article.status), article.published_at as string | null)) {
      return { success: false, error: 'Cet article n\'accepte pas les commentaires.', diagnosticId };
    }

    if (parsed.data.parentId) {
      const { data: parent } = await supabaseAdmin
        .from('article_comments')
        .select('id, article_id, parent_id, status')
        .eq('id', parsed.data.parentId)
        .maybeSingle();

      if (
        !parent ||
        parent.article_id !== article.id ||
        parent.status !== 'visible' ||
        parent.parent_id !== null
      ) {
        return {
          success: false,
          error: 'Impossible de répondre à ce commentaire.',
          diagnosticId,
        };
      }
    }

    const { data: created, error: insertError } = await supabaseAdmin
      .from('article_comments')
      .insert([
        {
          article_id: article.id,
          user_id: auth.profile.id,
          parent_id: parsed.data.parentId || null,
          body: bodyValidation.body,
          status: 'visible',
        },
      ])
      .select('id, article_id, parent_id, body, created_at')
      .single();

    if (insertError || !created) {
      console.error(`[Comments] Erreur insert [${diagnosticId}]:`, insertError);
      return { success: false, error: 'Impossible de publier le commentaire.', diagnosticId };
    }

    revalidatePath(`/articles/${article.slug}`);
    return {
      success: true,
      data: {
        id: created.id,
        articleId: created.article_id,
        parentId: created.parent_id,
        body: created.body,
        createdAt: created.created_at,
        author: {
          id: auth.profile.id,
          fullName: auth.profile.fullName,
          avatarUrl: auth.profile.avatarUrl,
        },
        canDelete: true,
      },
    };
  } catch (err) {
    console.error(`[Comments] Exception createArticleComment [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors de la publication.', diagnosticId };
  }
}

/**
 * Supprime (soft-delete) un commentaire par son auteur ou par un administrateur.
 * Si le commentaire est un parent, ses réponses visibles sont également marquées supprimées pour garder le compteur cohérent.
 */
export async function deleteOwnComment(commentId: string): Promise<{
  success: boolean;
  error?: string;
  diagnosticId?: string;
}> {
  const diagnosticId = 'cmtd_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAuthenticatedUser();
    if (!auth.authorized) {
      return { success: false, error: auth.error, diagnosticId };
    }

    const parsedId = UuidSchema.safeParse(commentId);
    if (!parsedId.success) {
      return { success: false, error: 'Identifiant invalide.', diagnosticId };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: comment } = await supabaseAdmin
      .from('article_comments')
      .select('id, user_id, parent_id, status, article:articles(slug)')
      .eq('id', parsedId.data)
      .maybeSingle();

    if (!comment) {
      return { success: false, error: 'Commentaire introuvable.', diagnosticId };
    }

    if (comment.user_id !== auth.profile.id && auth.profile.role !== 'admin') {
      return { success: false, error: 'Action non autorisée.', diagnosticId };
    }

    const moderatorId = auth.profile.role === 'admin' ? auth.profile.id : null;
    const { error } = await supabaseAdmin
      .from('article_comments')
      .update({
        status: 'deleted',
        moderated_by: moderatorId,
      })
      .eq('id', comment.id);

    if (error) {
      return { success: false, error: 'Impossible de supprimer le commentaire.', diagnosticId };
    }

    // Supprime aussi les réponses visibles si le commentaire parent est supprimé
    if (comment.parent_id === null) {
      await supabaseAdmin
        .from('article_comments')
        .update({
          status: 'deleted',
          moderated_by: moderatorId,
        })
        .eq('parent_id', comment.id)
        .eq('status', 'visible');
    }

    const articleObj = Array.isArray(comment.article) ? comment.article[0] : comment.article;
    if (articleObj?.slug) {
      revalidatePath(`/articles/${articleObj.slug}`);
    }
    revalidatePath('/admin/articles');
    return { success: true };
  } catch (err) {
    console.error(`[Comments] Exception deleteOwnComment [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors de la suppression.', diagnosticId };
  }
}

/**
 * Liste les commentaires pour la modération Admin (/admin/articles).
 */
export async function listAdminComments(
  params?: z.input<typeof ListAdminCommentsSchema>
): Promise<{
  success: boolean;
  data?: AdminCommentItem[];
  error?: string;
  diagnosticId?: string;
}> {
  const diagnosticId = 'admc_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAdmin();
    if (!auth.authorized) {
      return { success: false, error: auth.error, diagnosticId };
    }

    const parsed = ListAdminCommentsSchema.safeParse(params);
    if (!parsed.success) {
      return { success: false, error: 'Filtres invalides.', diagnosticId };
    }

    const supabaseAdmin = getSupabaseAdmin();
    let query = supabaseAdmin
      .from('article_comments')
      .select(
        'id, article_id, parent_id, body, status, created_at, author:profiles!article_comments_user_id_fkey(full_name, email), article:articles(title, slug)'
      )
      .order('created_at', { ascending: false })
      .limit(200);

    if (parsed.data?.status && parsed.data.status !== 'all') {
      query = query.eq('status', parsed.data.status);
    }

    if (parsed.data?.search) {
      const safe = parsed.data.search.replace(/[,()%_*\\]/g, '');
      if (safe) {
        query = query.ilike('body', `%${safe}%`);
      }
    }

    const { data, error } = await query;
    if (error) {
      console.error(`[AdminComments] Erreur listAdminComments [${diagnosticId}]:`, error);
      return { success: false, error: 'Impossible de charger les commentaires.', diagnosticId };
    }

    const mapped: AdminCommentItem[] = (data || []).map((row) => {
      const author = Array.isArray(row.author) ? row.author[0] : row.author;
      const article = Array.isArray(row.article) ? row.article[0] : row.article;
      return {
        id: String(row.id),
        articleId: String(row.article_id),
        articleTitle: article?.title || 'Article',
        articleSlug: article?.slug || '',
        authorName: author?.full_name || 'Membre',
        authorEmail: author?.email || '',
        body: String(row.body),
        status: row.status as CommentModerationStatus,
        parentId: (row.parent_id as string | null) ?? null,
        createdAt: String(row.created_at),
      };
    });

    return { success: true, data: mapped };
  } catch (err) {
    console.error(`[AdminComments] Exception listAdminComments [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors du chargement.', diagnosticId };
  }
}

/**
 * Modère un commentaire (masquer, rétablir, supprimer) depuis /admin/articles.
 */
export async function moderateCommentAction(
  input: z.input<typeof ModerateCommentSchema>
): Promise<{
  success: boolean;
  error?: string;
  diagnosticId?: string;
}> {
  const diagnosticId = 'modc_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAdmin();
    if (!auth.authorized) {
      return { success: false, error: auth.error, diagnosticId };
    }

    const parsed = ModerateCommentSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: 'Paramètres de modération invalides.', diagnosticId };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: comment } = await supabaseAdmin
      .from('article_comments')
      .select('id, parent_id, status, article:articles(slug)')
      .eq('id', parsed.data.commentId)
      .maybeSingle();

    if (!comment) {
      return { success: false, error: 'Commentaire introuvable.', diagnosticId };
    }

    const { error } = await supabaseAdmin
      .from('article_comments')
      .update({
        status: parsed.data.nextStatus,
        moderated_by: auth.profile.id,
      })
      .eq('id', comment.id);

    if (error) {
      console.error(`[AdminComments] Erreur modération [${diagnosticId}]:`, error);
      return { success: false, error: 'Impossible de modérer ce commentaire.', diagnosticId };
    }

    // Aligne les réponses visibles si l'administrateur supprime définitivement un commentaire parent
    if (parsed.data.nextStatus === 'deleted' && comment.parent_id === null) {
      await supabaseAdmin
        .from('article_comments')
        .update({
          status: 'deleted',
          moderated_by: auth.profile.id,
        })
        .eq('parent_id', comment.id)
        .eq('status', 'visible');
    }

    console.info('[AdminComments][AUDIT]', {
      diagnosticId,
      actorId: auth.profile.id,
      actorEmail: auth.profile.email,
      commentId: comment.id,
      previousStatus: comment.status,
      nextStatus: parsed.data.nextStatus,
      timestamp: new Date().toISOString(),
    });

    const articleObj = Array.isArray(comment.article) ? comment.article[0] : comment.article;
    if (articleObj?.slug) {
      revalidatePath(`/articles/${articleObj.slug}`);
    }
    revalidatePath('/admin/articles');
    return { success: true };
  } catch (err) {
    console.error(`[AdminComments] Exception moderateCommentAction [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors de la modération.', diagnosticId };
  }
}
