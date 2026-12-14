'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getCurrentUserProfile, verifyAuthenticatedUser } from '@/lib/auth/roles';
import { checkRateLimit } from '@/lib/rateLimit';
import { isArticlePubliclyLive } from '@/lib/articles/public-filters';
import type { PublicArticleCard, PublicAuthor, PublicCategory } from '@/lib/articles/queries';
import type { ArticleLanguage } from '@/lib/articles/workflow';
import { getSupabaseAdmin } from '@/utils/supabase/admin';

const ArticleIdSchema = z.string().uuid('Identifiant d\'article invalide.');

// Vérifie que l'article existe et est publiquement visible avant tout engagement
async function verifyLiveArticle(articleId: string) {
  const supabaseAdmin = getSupabaseAdmin();
  const { data } = await supabaseAdmin
    .from('articles')
    .select('id, slug, status, published_at, likes_count')
    .eq('id', articleId)
    .maybeSingle();

  if (!data || !isArticlePubliclyLive(String(data.status), data.published_at as string | null)) {
    return null;
  }
  return data;
}

/**
 * Retourne l'état J'aime / Favori de l'utilisateur courant sur un article.
 */
export async function getReaderArticleEngagementState(articleId: string): Promise<{
  liked: boolean;
  bookmarked: boolean;
}> {
  const parsedId = ArticleIdSchema.safeParse(articleId);
  if (!parsedId.success) {
    return { liked: false, bookmarked: false };
  }

  const profile = await getCurrentUserProfile();
  if (!profile) {
    return { liked: false, bookmarked: false };
  }

  const supabaseAdmin = getSupabaseAdmin();
  const [likeRes, bookmarkRes] = await Promise.all([
    supabaseAdmin
      .from('article_likes')
      .select('article_id')
      .eq('article_id', parsedId.data)
      .eq('user_id', profile.id)
      .maybeSingle(),
    supabaseAdmin
      .from('article_bookmarks')
      .select('article_id')
      .eq('article_id', parsedId.data)
      .eq('user_id', profile.id)
      .maybeSingle(),
  ]);

  return {
    liked: Boolean(likeRes.data),
    bookmarked: Boolean(bookmarkRes.data),
  };
}

/**
 * Ajoute ou retire un J'aime pour l'utilisateur connecté (limité en débit).
 */
export async function toggleArticleLike(articleId: string): Promise<{
  success: boolean;
  data?: { liked: boolean; likesCount: number };
  error?: string;
  diagnosticId?: string;
}> {
  const diagnosticId = 'lik_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAuthenticatedUser();
    if (!auth.authorized) {
      return { success: false, error: 'Connectez-vous pour aimer cet article.', diagnosticId };
    }

    const rate = checkRateLimit(`like:${auth.profile.id}`);
    if (!rate.allowed) {
      return {
        success: false,
        error: `Trop de requêtes. Réessayez dans ${rate.retryAfterSeconds}s.`,
        diagnosticId,
      };
    }

    const parsedId = ArticleIdSchema.safeParse(articleId);
    if (!parsedId.success) {
      return { success: false, error: 'Identifiant d\'article invalide.', diagnosticId };
    }

    const article = await verifyLiveArticle(parsedId.data);
    if (!article) {
      return { success: false, error: 'Article introuvable ou non publié.', diagnosticId };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: existing } = await supabaseAdmin
      .from('article_likes')
      .select('article_id')
      .eq('article_id', article.id)
      .eq('user_id', auth.profile.id)
      .maybeSingle();

    let nextLiked = false;
    if (existing) {
      const { error } = await supabaseAdmin
        .from('article_likes')
        .delete()
        .eq('article_id', article.id)
        .eq('user_id', auth.profile.id);
      if (error) {
        return { success: false, error: 'Impossible de retirer votre mention.', diagnosticId };
      }
      nextLiked = false;
    } else {
      const { error } = await supabaseAdmin
        .from('article_likes')
        .insert([{ article_id: article.id, user_id: auth.profile.id }]);
      if (error && error.code !== '23505') {
        return { success: false, error: 'Impossible d\'enregistrer votre mention.', diagnosticId };
      }
      nextLiked = true;
    }

    const { data: refreshed } = await supabaseAdmin
      .from('articles')
      .select('likes_count')
      .eq('id', article.id)
      .single();

    revalidatePath(`/articles/${article.slug}`);
    return {
      success: true,
      data: {
        liked: nextLiked,
        likesCount: Number(refreshed?.likes_count ?? article.likes_count ?? 0),
      },
    };
  } catch (err) {
    console.error(`[Engagement] Exception toggleArticleLike [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors de l\'action.', diagnosticId };
  }
}

/**
 * Ajoute ou retire un article des favoris de l'utilisateur connecté.
 */
export async function toggleArticleBookmark(articleId: string): Promise<{
  success: boolean;
  data?: { bookmarked: boolean };
  error?: string;
  diagnosticId?: string;
}> {
  const diagnosticId = 'bkm_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAuthenticatedUser();
    if (!auth.authorized) {
      return {
        success: false,
        error: 'Connectez-vous pour enregistrer cet article.',
        diagnosticId,
      };
    }

    const rate = checkRateLimit(`bookmark:${auth.profile.id}`);
    if (!rate.allowed) {
      return {
        success: false,
        error: `Trop de requêtes. Réessayez dans ${rate.retryAfterSeconds}s.`,
        diagnosticId,
      };
    }

    const parsedId = ArticleIdSchema.safeParse(articleId);
    if (!parsedId.success) {
      return { success: false, error: 'Identifiant d\'article invalide.', diagnosticId };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: existing } = await supabaseAdmin
      .from('article_bookmarks')
      .select('article_id')
      .eq('article_id', parsedId.data)
      .eq('user_id', auth.profile.id)
      .maybeSingle();

    if (existing) {
      const { error } = await supabaseAdmin
        .from('article_bookmarks')
        .delete()
        .eq('article_id', parsedId.data)
        .eq('user_id', auth.profile.id);
      if (error) {
        return { success: false, error: 'Impossible de retirer ce favori.', diagnosticId };
      }
      revalidatePath('/saved');
      return { success: true, data: { bookmarked: false } };
    }

    const article = await verifyLiveArticle(parsedId.data);
    if (!article) {
      return { success: false, error: 'Article introuvable ou non publié.', diagnosticId };
    }

    const { error } = await supabaseAdmin
      .from('article_bookmarks')
      .insert([{ article_id: article.id, user_id: auth.profile.id }]);
    if (error && error.code !== '23505') {
      return { success: false, error: 'Impossible d\'enregistrer ce favori.', diagnosticId };
    }

    revalidatePath('/saved');
    revalidatePath(`/articles/${article.slug}`);
    return { success: true, data: { bookmarked: true } };
  } catch (err) {
    console.error(`[Engagement] Exception toggleArticleBookmark [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors de l\'action.', diagnosticId };
  }
}

/**
 * Liste les articles live sauvegardés en favoris par l'utilisateur connecté (/saved).
 */
export async function listMyBookmarkedArticles(): Promise<{
  success: boolean;
  data?: PublicArticleCard[];
  error?: string;
  diagnosticId?: string;
}> {
  const diagnosticId = 'svd_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAuthenticatedUser();
    if (!auth.authorized) {
      return { success: false, error: auth.error, diagnosticId };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: bookmarkRows, error: bkmError } = await supabaseAdmin
      .from('article_bookmarks')
      .select('article_id, created_at')
      .eq('user_id', auth.profile.id)
      .order('created_at', { ascending: false });

    if (bkmError) {
      return { success: false, error: 'Impossible de charger vos favoris.', diagnosticId };
    }

    const orderedIds = (bookmarkRows || []).map((r) => String(r.article_id));
    if (orderedIds.length === 0) {
      return { success: true, data: [] };
    }

    const { data: articlesData, error: artError } = await supabaseAdmin
      .from('articles')
      .select(
        'id, author_id, title, slug, excerpt, cover_image_url, cover_image_alt, language, reading_time_minutes, is_featured, status, published_at, updated_at, created_at, likes_count, comments_count, category:article_categories(id, name, slug, description, color)'
      )
      .in('id', orderedIds);

    if (artError) {
      return { success: false, error: 'Impossible de charger les articles favoris.', diagnosticId };
    }

    const liveRows = (articlesData || []).filter((r) =>
      isArticlePubliclyLive(String(r.status), r.published_at as string | null)
    );
    const authorIds = Array.from(new Set(liveRows.map((r) => String(r.author_id))));

    const authorsMap = new Map<string, PublicAuthor>();
    if (authorIds.length > 0) {
      const { data: authorRows } = await supabaseAdmin
        .from('public_author_profiles')
        .select('id, full_name, slug, bio, avatar_url, social_links, role')
        .in('id', authorIds);

      for (const a of authorRows || []) {
        authorsMap.set(a.id, {
          id: a.id,
          fullName: a.full_name,
          slug: a.slug,
          bio: a.bio || '',
          avatarUrl: a.avatar_url,
          socialLinks: (a.social_links || {}) as PublicAuthor['socialLinks'],
          role: a.role,
        });
      }
    }

    const byId = new Map<string, PublicArticleCard>();
    for (const row of liveRows) {
      const rawCat = Array.isArray(row.category) ? row.category[0] : row.category;
      const category: PublicCategory | null = rawCat
        ? {
            id: String(rawCat.id),
            name: String(rawCat.name),
            slug: String(rawCat.slug),
            description: rawCat.description ?? null,
            color: String(rawCat.color || '#0E1AD4'),
          }
        : null;

      const author: PublicAuthor = authorsMap.get(String(row.author_id)) || {
        id: String(row.author_id),
        fullName: 'Rédaction Ayibuzz',
        slug: 'ayibuzz-media',
        bio: '',
        avatarUrl: null,
        socialLinks: {},
        role: 'author',
      };

      byId.set(String(row.id), {
        id: String(row.id),
        title: String(row.title),
        slug: String(row.slug),
        excerpt: String(row.excerpt || ''),
        coverImageUrl: (row.cover_image_url as string | null) ?? null,
        coverImageAlt: (row.cover_image_alt as string | null) ?? null,
        language: (row.language as ArticleLanguage) || 'fr',
        readingTimeMinutes: Number(row.reading_time_minutes || 1),
        isFeatured: Boolean(row.is_featured),
        publishedAt: (row.published_at as string | null) ?? null,
        updatedAt: String(row.updated_at || row.created_at),
        likesCount: Number(row.likes_count || 0),
        commentsCount: Number(row.comments_count || 0),
        category,
        author,
        tags: [],
      });
    }

    const orderedCards = orderedIds
      .map((id) => byId.get(id))
      .filter((item): item is PublicArticleCard => Boolean(item));

    return { success: true, data: orderedCards };
  } catch (err) {
    console.error(`[Engagement] Exception listMyBookmarkedArticles [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors du chargement.', diagnosticId };
  }
}
