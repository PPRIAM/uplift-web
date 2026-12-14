'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { z } from 'zod';
import { verifyAdmin } from '@/lib/auth/roles';
import {
  ARTICLE_STATUSES,
  canTransitionStatus,
  validateSubmissionReadiness,
  type ArticleLanguage,
  type ArticleStatus,
} from '@/lib/articles/workflow';
import { getSupabaseAdmin } from '@/utils/supabase/admin';

export interface AdminArticleItem {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  language: ArticleLanguage;
  status: ArticleStatus;
  isFeatured: boolean;
  readingTimeMinutes: number;
  publishedAt: string | null;
  updatedAt: string;
  createdAt: string;
  authorName: string;
  authorEmail: string;
  categoryName: string | null;
  categoryColor: string | null;
  rejectionReason: string | null;
}

export interface AdminArticlePreview extends AdminArticleItem {
  coverImageUrl: string | null;
  contentHtml: string;
}

const ListAdminArticlesSchema = z
  .object({
    status: z.enum(['all', ...ARTICLE_STATUSES]).optional(),
    search: z.string().trim().max(120).optional(),
  })
  .optional();

const ReviewArticleSchema = z.object({
  articleId: z.string().uuid('Identifiant d\'article invalide.'),
  action: z.enum(['publish', 'schedule', 'reject', 'archive', 'restore_draft']),
  rejectionReason: z.string().trim().max(500).optional(),
  publishedAt: z.string().datetime({ offset: true }).optional().nullable(),
});

const ToggleFeaturedSchema = z.object({
  articleId: z.string().uuid('Identifiant d\'article invalide.'),
  nextFeatured: z.boolean(),
});

const IdSchema = z.string().uuid('Identifiant invalide.');

function revalidateAllEditorialPaths(slug?: string) {
  revalidatePath('/admin/articles');
  revalidatePath('/studio');
  revalidatePath('/articles');
  revalidatePath('/');
  if (slug) revalidatePath(`/articles/${slug}`);
  revalidateTag('articles', 'default');
}

/**
 * Liste tous les articles pour le bureau éditorial Admin (/admin/articles).
 */
export async function listAdminArticles(
  params?: z.input<typeof ListAdminArticlesSchema>
): Promise<{
  success: boolean;
  data?: AdminArticleItem[];
  error?: string;
  diagnosticId?: string;
}> {
  const diagnosticId = 'adma_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAdmin();
    if (!auth.authorized) {
      return { success: false, error: auth.error, diagnosticId };
    }

    const parsed = ListAdminArticlesSchema.safeParse(params);
    if (!parsed.success) {
      return { success: false, error: 'Paramètres de filtrage invalides.', diagnosticId };
    }

    const supabaseAdmin = getSupabaseAdmin();
    let query = supabaseAdmin
      .from('articles')
      .select(
        'id, title, slug, excerpt, language, status, is_featured, reading_time_minutes, published_at, updated_at, created_at, rejection_reason, author:profiles!articles_author_id_fkey(full_name, email), category:article_categories(name, color)'
      )
      .order('updated_at', { ascending: false })
      .limit(200);

    if (parsed.data?.status && parsed.data.status !== 'all') {
      query = query.eq('status', parsed.data.status);
    }

    if (parsed.data?.search) {
      const safeSearch = parsed.data.search.replace(/[,()%_*\\]/g, '');
      if (safeSearch) {
        query = query.or(`title.ilike.%${safeSearch}%,slug.ilike.%${safeSearch}%`);
      }
    }

    const { data, error } = await query;
    if (error) {
      console.error(`[AdminArticles] Erreur chargement [${diagnosticId}]:`, error);
      return { success: false, error: 'Impossible de charger les articles.', diagnosticId };
    }

    const mapped: AdminArticleItem[] = (data || []).map((row) => {
      const author = Array.isArray(row.author) ? row.author[0] : row.author;
      const cat = Array.isArray(row.category) ? row.category[0] : row.category;
      return {
        id: row.id,
        title: row.title,
        slug: row.slug,
        excerpt: row.excerpt || '',
        language: (row.language as ArticleLanguage) || 'fr',
        status: row.status as ArticleStatus,
        isFeatured: Boolean(row.is_featured),
        readingTimeMinutes: row.reading_time_minutes,
        publishedAt: row.published_at,
        updatedAt: row.updated_at,
        createdAt: row.created_at,
        authorName: author?.full_name || 'Auteur Ayibuzz',
        authorEmail: author?.email || '',
        categoryName: cat?.name || null,
        categoryColor: cat?.color || null,
        rejectionReason: row.rejection_reason,
      };
    });

    return { success: true, data: mapped };
  } catch (err) {
    console.error(`[AdminArticles] Exception listAdminArticles [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors du chargement.', diagnosticId };
  }
}

/**
 * Charge l'aperçu complet assaini d'un article pour la modale de révision Admin.
 */
export async function getAdminArticlePreview(articleId: string): Promise<{
  success: boolean;
  data?: AdminArticlePreview;
  error?: string;
  diagnosticId?: string;
}> {
  const diagnosticId = 'admp_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAdmin();
    if (!auth.authorized) {
      return { success: false, error: auth.error, diagnosticId };
    }

    const parsedId = IdSchema.safeParse(articleId);
    if (!parsedId.success) {
      return { success: false, error: 'Identifiant invalide.', diagnosticId };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data, error } = await supabaseAdmin
      .from('articles')
      .select(
        'id, title, slug, excerpt, cover_image_url, content_html, language, status, is_featured, reading_time_minutes, published_at, updated_at, created_at, rejection_reason, author:profiles!articles_author_id_fkey(full_name, email), category:article_categories(name, color)'
      )
      .eq('id', parsedId.data)
      .maybeSingle();

    if (error || !data) {
      return { success: false, error: 'Article introuvable.', diagnosticId };
    }

    const author = Array.isArray(data.author) ? data.author[0] : data.author;
    const cat = Array.isArray(data.category) ? data.category[0] : data.category;

    return {
      success: true,
      data: {
        id: data.id,
        title: data.title,
        slug: data.slug,
        excerpt: data.excerpt || '',
        coverImageUrl: data.cover_image_url,
        contentHtml: data.content_html || '',
        language: (data.language as ArticleLanguage) || 'fr',
        status: data.status as ArticleStatus,
        isFeatured: Boolean(data.is_featured),
        readingTimeMinutes: data.reading_time_minutes,
        publishedAt: data.published_at,
        updatedAt: data.updated_at,
        createdAt: data.created_at,
        authorName: author?.full_name || 'Auteur Ayibuzz',
        authorEmail: author?.email || '',
        categoryName: cat?.name || null,
        categoryColor: cat?.color || null,
        rejectionReason: data.rejection_reason,
      },
    };
  } catch (err) {
    console.error(`[AdminArticles] Exception getAdminArticlePreview [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors de l\'aperçu.', diagnosticId };
  }
}

/**
 * Exécute une décision éditoriale Admin (publier, programmer, rejeter, archiver, restaurer).
 */
export async function reviewArticleAction(
  input: z.input<typeof ReviewArticleSchema>
): Promise<{
  success: boolean;
  data?: { id: string; status: ArticleStatus; publishedAt: string | null };
  error?: string;
  diagnosticId?: string;
}> {
  const diagnosticId = 'rev_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAdmin();
    if (!auth.authorized) {
      return { success: false, error: auth.error, diagnosticId };
    }

    const parsed = ReviewArticleSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues.map((i) => i.message).join(', '),
        diagnosticId,
      };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: article, error: fetchError } = await supabaseAdmin
      .from('articles')
      .select('id, slug, title, excerpt, category_id, content_text, status, published_at')
      .eq('id', parsed.data.articleId)
      .maybeSingle();

    if (fetchError || !article) {
      return { success: false, error: 'Article introuvable.', diagnosticId };
    }

    const statusMap: Record<z.infer<typeof ReviewArticleSchema>['action'], ArticleStatus> = {
      publish: 'published',
      schedule: 'scheduled',
      reject: 'rejected',
      archive: 'archived',
      restore_draft: 'draft',
    };

    const currentStatus = article.status as ArticleStatus;
    const nextStatus = statusMap[parsed.data.action];

    const transition = canTransitionStatus({
      actorRole: 'admin',
      from: currentStatus,
      to: nextStatus,
      rejectionReason: parsed.data.rejectionReason,
      publishedAt: parsed.data.publishedAt,
    });

    if (!transition.allowed) {
      return { success: false, error: transition.error, diagnosticId };
    }

    if (nextStatus === 'published' || nextStatus === 'scheduled') {
      const readiness = validateSubmissionReadiness({
        title: article.title,
        excerpt: article.excerpt || '',
        categoryId: article.category_id,
        contentText: article.content_text || '',
      });
      if (!readiness.ready) {
        return { success: false, error: readiness.error, diagnosticId };
      }
    }

    const nowIso = new Date().toISOString();
    const updatePayload: Record<string, unknown> = {
      status: nextStatus,
      reviewed_by: auth.profile.id,
      reviewed_at: nowIso,
    };

    if (nextStatus === 'published') {
      updatePayload.published_at = article.published_at && currentStatus === 'published' ? article.published_at : nowIso;
      updatePayload.rejection_reason = null;
    } else if (nextStatus === 'scheduled') {
      updatePayload.published_at = parsed.data.publishedAt;
      updatePayload.rejection_reason = null;
    } else if (nextStatus === 'rejected') {
      updatePayload.rejection_reason = parsed.data.rejectionReason?.trim() || null;
      updatePayload.is_featured = false;
    } else if (nextStatus === 'archived' || nextStatus === 'draft') {
      updatePayload.is_featured = false;
    }

    const { data: updated, error: updateError } = await supabaseAdmin
      .from('articles')
      .update(updatePayload)
      .eq('id', article.id)
      .eq('status', currentStatus)
      .select('id, status, published_at')
      .single();

    if (updateError || !updated) {
      if (updateError?.code === 'PGRST116') {
        return {
          success: false,
          error: 'Le statut de cet article a été modifié entre-temps. Veuillez actualiser.',
          diagnosticId,
        };
      }
      console.error(`[AdminArticles] Erreur transition [${diagnosticId}]:`, updateError);
      return { success: false, error: 'Impossible de mettre à jour le statut.', diagnosticId };
    }

    console.info('[AdminArticles][AUDIT]', {
      diagnosticId,
      actorId: auth.profile.id,
      actorEmail: auth.profile.email,
      articleId: article.id,
      previousStatus: currentStatus,
      nextStatus: updated.status,
      timestamp: nowIso,
    });

    revalidateAllEditorialPaths(article.slug);
    return {
      success: true,
      data: {
        id: updated.id,
        status: updated.status as ArticleStatus,
        publishedAt: updated.published_at,
      },
    };
  } catch (err) {
    console.error(`[AdminArticles] Exception reviewArticleAction [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors de l\'action éditoriale.', diagnosticId };
  }
}

/**
 * Active ou désactive la mise en avant "À la une" d'un article publié ou programmé.
 */
export async function toggleArticleFeatured(input: {
  articleId: string;
  nextFeatured: boolean;
}): Promise<{ success: boolean; error?: string; diagnosticId?: string }> {
  const diagnosticId = 'feat_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAdmin();
    if (!auth.authorized) {
      return { success: false, error: auth.error, diagnosticId };
    }

    const parsed = ToggleFeaturedSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: 'Paramètres invalides.', diagnosticId };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: article } = await supabaseAdmin
      .from('articles')
      .select('id, slug, status')
      .eq('id', parsed.data.articleId)
      .maybeSingle();

    if (!article) {
      return { success: false, error: 'Article introuvable.', diagnosticId };
    }

    if (parsed.data.nextFeatured && article.status !== 'published' && article.status !== 'scheduled') {
      return {
        success: false,
        error: 'Seuls les articles publiés ou programmés peuvent être mis à la une.',
        diagnosticId,
      };
    }

    const { error } = await supabaseAdmin
      .from('articles')
      .update({ is_featured: parsed.data.nextFeatured })
      .eq('id', article.id);

    if (error) {
      return { success: false, error: 'Impossible de modifier la mise en avant.', diagnosticId };
    }

    revalidateAllEditorialPaths(article.slug);
    return { success: true };
  } catch (err) {
    console.error(`[AdminArticles] Exception toggleArticleFeatured [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors de la mise en avant.', diagnosticId };
  }
}
