'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { z } from 'zod';
import { verifyAuthorOrAdmin } from '@/lib/auth/roles';
import { httpUrlSchema, normalizeSlug, processArticleContent } from '@/lib/articles/content';
import {
  ARTICLE_LANGUAGES,
  canTransitionStatus,
  isAuthorEditableStatus,
  validateSubmissionReadiness,
  type ArticleLanguage,
  type ArticleStatus,
} from '@/lib/articles/workflow';
import { getSupabaseAdmin } from '@/utils/supabase/admin';

export interface StudioArticleSummary {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  coverImageUrl: string | null;
  language: ArticleLanguage;
  status: ArticleStatus;
  rejectionReason: string | null;
  readingTimeMinutes: number;
  categoryName: string | null;
  categoryColor: string | null;
  publishedAt: string | null;
  updatedAt: string;
}

export interface EditableArticleDetail {
  id: string;
  authorId: string;
  title: string;
  slug: string;
  excerpt: string;
  coverImageUrl: string | null;
  coverImageAlt: string | null;
  categoryId: string | null;
  tagIds: string[];
  language: ArticleLanguage;
  contentJson: Record<string, unknown>;
  contentHtml: string;
  status: ArticleStatus;
  rejectionReason: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  publishedAt: string | null;
  updatedAt: string;
}

const SaveArticleSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1, 'Le titre est requis.').max(180),
  slug: z.string().trim().max(140).optional(),
  excerpt: z.string().trim().max(4000, 'Le résumé ne peut pas dépasser 4000 caractères.').default(''),
  coverImageUrl: httpUrlSchema.optional().nullable().or(z.literal('')),
  coverImageAlt: z.string().trim().max(180).optional().nullable(),
  categoryId: z.string().uuid().optional().nullable().or(z.literal('')),
  tagIds: z.array(z.string().uuid()).max(10).default([]),
  language: z.enum(ARTICLE_LANGUAGES).default('fr'),
  contentJson: z.unknown(),
  seoTitle: z.string().trim().max(160).optional().nullable(),
  seoDescription: z.string().trim().max(320).optional().nullable(),
  submitForReview: z.boolean().default(false),
});

const IdSchema = z.string().uuid('Identifiant d\'article invalide.');

// Génère un slug unique en ajoutant -2, -3... lors de la création (plafonné à 50 tentatives)
async function resolveUniqueArticleSlug(baseRaw: string, excludeArticleId?: string): Promise<string> {
  const base = normalizeSlug(baseRaw) || `article-${Date.now()}`;
  const supabaseAdmin = getSupabaseAdmin();

  let candidate = base;
  let suffix = 1;
  for (let attempt = 0; attempt <= 50; attempt += 1) {
    let query = supabaseAdmin.from('articles').select('id').eq('slug', candidate);
    if (excludeArticleId) {
      query = query.neq('id', excludeArticleId);
    }
    const { data, error } = await query.maybeSingle();
    if (error) {
      throw new Error(`Erreur lors de la vérification du slug : ${error.message}`);
    }
    if (!data) return candidate;
    suffix += 1;
    candidate = `${base}-${suffix}`;
  }

  return `${base}-${Date.now()}`;
}

function revalidateStudioAndEditorial(slug?: string, previousSlug?: string) {
  revalidatePath('/studio');
  revalidatePath('/admin/articles');
  revalidatePath('/articles');
  revalidatePath('/');
  if (slug) revalidatePath(`/articles/${slug}`);
  if (previousSlug && previousSlug !== slug) revalidatePath(`/articles/${previousSlug}`);
  revalidateTag('articles', 'default');
}

/**
 * Liste les articles de l'auteur connecté pour le tableau de bord /studio.
 */
export async function listMyArticles(): Promise<{
  success: boolean;
  data?: StudioArticleSummary[];
  error?: string;
  diagnosticId?: string;
}> {
  const diagnosticId = 'mya_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAuthorOrAdmin();
    if (!auth.authorized) {
      return { success: false, error: auth.error, diagnosticId };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data, error } = await supabaseAdmin
      .from('articles')
      .select(
        'id, title, slug, excerpt, cover_image_url, language, status, rejection_reason, reading_time_minutes, published_at, updated_at, category:article_categories(name, color)'
      )
      .eq('author_id', auth.profile.id)
      .order('updated_at', { ascending: false });

    if (error) {
      console.error(`[StudioArticles] Erreur listMyArticles [${diagnosticId}]:`, error);
      return { success: false, error: 'Impossible de charger vos articles.', diagnosticId };
    }

    const mapped: StudioArticleSummary[] = (data || []).map((row) => {
      const cat = Array.isArray(row.category) ? row.category[0] : row.category;
      return {
        id: row.id,
        title: row.title,
        slug: row.slug,
        excerpt: row.excerpt || '',
        coverImageUrl: row.cover_image_url,
        language: (row.language as ArticleLanguage) || 'fr',
        status: row.status as ArticleStatus,
        rejectionReason: row.rejection_reason,
        readingTimeMinutes: row.reading_time_minutes,
        categoryName: cat?.name || null,
        categoryColor: cat?.color || null,
        publishedAt: row.published_at,
        updatedAt: row.updated_at,
      };
    });

    return { success: true, data: mapped };
  } catch (err) {
    console.error(`[StudioArticles] Exception listMyArticles [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors du chargement.', diagnosticId };
  }
}

/**
 * Récupère un article pour édition dans /studio/articles/[id] (propriétaire ou admin).
 */
export async function getEditableArticle(id: string): Promise<{
  success: boolean;
  data?: EditableArticleDetail;
  error?: string;
  diagnosticId?: string;
}> {
  const diagnosticId = 'geta_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAuthorOrAdmin();
    if (!auth.authorized) {
      return { success: false, error: auth.error, diagnosticId };
    }

    const parsedId = IdSchema.safeParse(id);
    if (!parsedId.success) {
      return { success: false, error: 'Identifiant d\'article invalide.', diagnosticId };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data, error } = await supabaseAdmin
      .from('articles')
      .select(
        'id, author_id, title, slug, excerpt, cover_image_url, cover_image_alt, category_id, language, content_json, content_html, status, rejection_reason, seo_title, seo_description, published_at, updated_at, tags:article_tag_map(tag_id)'
      )
      .eq('id', parsedId.data)
      .maybeSingle();

    if (error || !data) {
      return { success: false, error: 'Article introuvable.', diagnosticId };
    }

    if (data.author_id !== auth.profile.id && auth.profile.role !== 'admin') {
      return { success: false, error: 'Accès non autorisé à cet article.', diagnosticId };
    }

    const tagIds = Array.isArray(data.tags) ? data.tags.map((t: { tag_id: string }) => t.tag_id) : [];

    return {
      success: true,
      data: {
        id: data.id,
        authorId: data.author_id,
        title: data.title,
        slug: data.slug,
        excerpt: data.excerpt || '',
        coverImageUrl: data.cover_image_url,
        coverImageAlt: data.cover_image_alt,
        categoryId: data.category_id,
        tagIds,
        language: (data.language as ArticleLanguage) || 'fr',
        contentJson: (data.content_json as Record<string, unknown>) || { type: 'doc', content: [] },
        contentHtml: data.content_html || '',
        status: data.status as ArticleStatus,
        rejectionReason: data.rejection_reason,
        seoTitle: data.seo_title,
        seoDescription: data.seo_description,
        publishedAt: data.published_at,
        updatedAt: data.updated_at,
      },
    };
  } catch (err) {
    console.error(`[StudioArticles] Exception getEditableArticle [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors du chargement.', diagnosticId };
  }
}

/**
 * Crée ou met à jour un article en brouillon, ou le soumet pour révision éditoriale.
 */
export async function saveArticleDraft(
  input: z.input<typeof SaveArticleSchema>
): Promise<{
  success: boolean;
  data?: {
    id: string;
    slug: string;
    status: ArticleStatus;
    updatedAt: string;
    contentHtml: string;
  };
  error?: string;
  diagnosticId?: string;
}> {
  const diagnosticId = 'sava_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAuthorOrAdmin();
    if (!auth.authorized) {
      return { success: false, error: auth.error, diagnosticId };
    }

    const parsed = SaveArticleSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues.map((i) => i.message).join(', '),
        diagnosticId,
      };
    }

    let processed;
    try {
      processed = processArticleContent(parsed.data.contentJson);
    } catch (err) {
      console.error(`[Studio] Erreur processArticleContent [${diagnosticId}]:`, err);
      return { success: false, error: 'Format du contenu Tiptap invalide.', diagnosticId };
    }

    const targetStatus: ArticleStatus = parsed.data.submitForReview ? 'pending_review' : 'draft';
    const categoryId = parsed.data.categoryId || null;
    const coverImageUrl = parsed.data.coverImageUrl || null;
    const uniqueTagIds = Array.from(new Set(parsed.data.tagIds));

    const supabaseAdmin = getSupabaseAdmin();

    if (parsed.data.id) {
      // Mise à jour d'un article existant
      const { data: existing, error: fetchError } = await supabaseAdmin
        .from('articles')
        .select('id, author_id, slug, status')
        .eq('id', parsed.data.id)
        .maybeSingle();

      if (fetchError || !existing) {
        return { success: false, error: 'Article introuvable.', diagnosticId };
      }

      if (existing.author_id !== auth.profile.id && auth.profile.role !== 'admin') {
        return { success: false, error: 'Vous ne pouvez pas modifier cet article.', diagnosticId };
      }

      const currentStatus = existing.status as ArticleStatus;
      if (auth.profile.role !== 'admin' && !isAuthorEditableStatus(currentStatus)) {
        return {
          success: false,
          error: 'Cet article est déjà publié, programmé ou archivé et ne peut plus être modifié ici.',
          diagnosticId,
        };
      }

      const nextStatus: ArticleStatus =
        auth.profile.role === 'admin' && !isAuthorEditableStatus(currentStatus) && !parsed.data.submitForReview
          ? currentStatus
          : targetStatus;

      const transition = canTransitionStatus({
        actorRole: auth.profile.role,
        from: currentStatus,
        to: nextStatus,
      });

      if (!transition.allowed) {
        return { success: false, error: transition.error, diagnosticId };
      }

      if (nextStatus === 'pending_review' || nextStatus === 'published' || nextStatus === 'scheduled') {
        const readiness = validateSubmissionReadiness({
          title: parsed.data.title,
          excerpt: parsed.data.excerpt,
          categoryId,
          contentText: processed.contentText,
        });
        if (!readiness.ready) {
          return { success: false, error: readiness.error, diagnosticId };
        }
      }

      // Vérifie les collisions en cas de modification manuelle du slug
      let finalSlug = existing.slug;
      if (parsed.data.slug && parsed.data.slug.trim()) {
        const normalizedManual = normalizeSlug(parsed.data.slug);
        if (!normalizedManual) {
          return { success: false, error: 'Le slug saisi est invalide.', diagnosticId };
        }
        if (normalizedManual !== existing.slug) {
          const { data: conflict } = await supabaseAdmin
            .from('articles')
            .select('id')
            .eq('slug', normalizedManual)
            .neq('id', existing.id)
            .maybeSingle();
          if (conflict) {
            return {
              success: false,
              error: 'Ce slug est déjà utilisé par un autre article.',
              diagnosticId,
            };
          }
          finalSlug = normalizedManual;
        }
      }

      const { data: updated, error: updateError } = await supabaseAdmin
        .from('articles')
        .update({
          title: parsed.data.title,
          slug: finalSlug,
          excerpt: parsed.data.excerpt,
          cover_image_url: coverImageUrl,
          cover_image_alt: parsed.data.coverImageAlt || null,
          category_id: categoryId,
          language: parsed.data.language,
          content_json: processed.contentJson,
          content_html: processed.contentHtml,
          content_text: processed.contentText,
          reading_time_minutes: processed.readingTimeMinutes,
          seo_title: parsed.data.seoTitle || null,
          seo_description: parsed.data.seoDescription || null,
          status: nextStatus,
          ...(nextStatus === 'pending_review' ? { rejection_reason: null } : {}),
        })
        .eq('id', existing.id)
        .select('id, slug, status, updated_at')
        .single();

      if (updateError) {
        if (updateError.code === '23505') {
          return {
            success: false,
            error: 'Ce slug est déjà utilisé par un autre article.',
            diagnosticId,
          };
        }
        console.error(`[StudioArticles] Erreur update [${diagnosticId}]:`, updateError);
        return { success: false, error: 'Erreur lors de l\'enregistrement.', diagnosticId };
      }

      // Synchronise les mots-clés associés
      const { error: deleteTagsError } = await supabaseAdmin
        .from('article_tag_map')
        .delete()
        .eq('article_id', existing.id);

      if (deleteTagsError) {
        console.error(`[StudioArticles] Erreur suppression tags [${diagnosticId}]:`, deleteTagsError);
        return { success: false, error: 'Erreur lors de la mise à jour des mots-clés.', diagnosticId };
      }

      if (uniqueTagIds.length > 0) {
        const tagRows = uniqueTagIds.map((tagId) => ({
          article_id: existing.id,
          tag_id: tagId,
        }));
        const { error: insertTagsError } = await supabaseAdmin.from('article_tag_map').insert(tagRows);
        if (insertTagsError) {
          console.error(`[StudioArticles] Erreur insertion tags [${diagnosticId}]:`, insertTagsError);
          return { success: false, error: 'Erreur lors de l\'association des mots-clés.', diagnosticId };
        }
      }

      revalidateStudioAndEditorial(updated.slug, existing.slug);
      return {
        success: true,
        data: {
          id: updated.id,
          slug: updated.slug,
          status: updated.status as ArticleStatus,
          updatedAt: updated.updated_at,
          contentHtml: processed.contentHtml,
        },
      };
    }

    if (targetStatus === 'pending_review') {
      const readiness = validateSubmissionReadiness({
        title: parsed.data.title,
        excerpt: parsed.data.excerpt,
        categoryId,
        contentText: processed.contentText,
      });
      if (!readiness.ready) {
        return { success: false, error: readiness.error, diagnosticId };
      }
    }

    // Création d'un nouvel article avec déduplication automatique du slug
    const initialSlug = await resolveUniqueArticleSlug(parsed.data.slug || parsed.data.title);
    const { data: created, error: createError } = await supabaseAdmin
      .from('articles')
      .insert([
        {
          author_id: auth.profile.id,
          title: parsed.data.title,
          slug: initialSlug,
          excerpt: parsed.data.excerpt,
          cover_image_url: coverImageUrl,
          cover_image_alt: parsed.data.coverImageAlt || null,
          category_id: categoryId,
          language: parsed.data.language,
          content_json: processed.contentJson,
          content_html: processed.contentHtml,
          content_text: processed.contentText,
          reading_time_minutes: processed.readingTimeMinutes,
          seo_title: parsed.data.seoTitle || null,
          seo_description: parsed.data.seoDescription || null,
          status: targetStatus,
        },
      ])
      .select('id, slug, status, updated_at')
      .single();

    if (createError) {
      if (createError.code === '23505') {
        return {
          success: false,
          error: 'Ce slug est déjà utilisé par un autre article. Veuillez réessayer.',
          diagnosticId,
        };
      }
      console.error(`[StudioArticles] Erreur insert [${diagnosticId}]:`, createError);
      return { success: false, error: 'Erreur lors de la création de l\'article.', diagnosticId };
    }

    if (uniqueTagIds.length > 0) {
      const tagRows = uniqueTagIds.map((tagId) => ({
        article_id: created.id,
        tag_id: tagId,
      }));
      const { error: insertTagsError } = await supabaseAdmin.from('article_tag_map').insert(tagRows);
      if (insertTagsError) {
        console.error(`[StudioArticles] Erreur insertion tags création [${diagnosticId}]:`, insertTagsError);
        return { success: false, error: 'Erreur lors de l\'association des mots-clés.', diagnosticId };
      }
    }

    revalidateStudioAndEditorial(created.slug);
    return {
      success: true,
      data: {
        id: created.id,
        slug: created.slug,
        status: created.status as ArticleStatus,
        updatedAt: created.updated_at,
        contentHtml: processed.contentHtml,
      },
    };
  } catch (err) {
    console.error(`[StudioArticles] Exception saveArticleDraft [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors de l\'enregistrement.', diagnosticId };
  }
}

/**
 * Retire un article de la file d'attente de révision pour le repasser en brouillon.
 */
export async function withdrawArticleSubmission(id: string): Promise<{
  success: boolean;
  error?: string;
  diagnosticId?: string;
}> {
  const diagnosticId = 'wth_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAuthorOrAdmin();
    if (!auth.authorized) {
      return { success: false, error: auth.error, diagnosticId };
    }

    const parsedId = IdSchema.safeParse(id);
    if (!parsedId.success) {
      return { success: false, error: 'Identifiant invalide.', diagnosticId };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: article } = await supabaseAdmin
      .from('articles')
      .select('id, author_id, status, slug')
      .eq('id', parsedId.data)
      .maybeSingle();

    if (!article || article.author_id !== auth.profile.id) {
      return { success: false, error: 'Article introuvable ou non autorisé.', diagnosticId };
    }

    if (article.status !== 'pending_review') {
      return { success: false, error: 'Seuls les articles en révision peuvent être retirés.', diagnosticId };
    }

    const { data: withdrawn, error } = await supabaseAdmin
      .from('articles')
      .update({ status: 'draft' })
      .eq('id', article.id)
      .eq('status', 'pending_review')
      .select('id')
      .maybeSingle();

    if (error) {
      return { success: false, error: 'Impossible de retirer la soumission.', diagnosticId };
    }
    if (!withdrawn) {
      return {
        success: false,
        error: 'Le statut de cet article a changé entre-temps. Veuillez actualiser.',
        diagnosticId,
      };
    }

    revalidateStudioAndEditorial(article.slug);
    return { success: true };
  } catch (err) {
    console.error(`[StudioArticles] Exception withdraw [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors du retrait.', diagnosticId };
  }
}

/**
 * Supprime définitivement un brouillon appartenant à l'auteur connecté.
 */
export async function deleteOwnDraft(id: string): Promise<{
  success: boolean;
  error?: string;
  diagnosticId?: string;
}> {
  const diagnosticId = 'del_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAuthorOrAdmin();
    if (!auth.authorized) {
      return { success: false, error: auth.error, diagnosticId };
    }

    const parsedId = IdSchema.safeParse(id);
    if (!parsedId.success) {
      return { success: false, error: 'Identifiant invalide.', diagnosticId };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: article } = await supabaseAdmin
      .from('articles')
      .select('id, author_id, status')
      .eq('id', parsedId.data)
      .maybeSingle();

    if (!article || article.author_id !== auth.profile.id) {
      return { success: false, error: 'Article introuvable ou non autorisé.', diagnosticId };
    }

    if (article.status !== 'draft') {
      return { success: false, error: 'Seuls les brouillons peuvent être supprimés.', diagnosticId };
    }

    const { data: deleted, error } = await supabaseAdmin
      .from('articles')
      .delete()
      .eq('id', article.id)
      .eq('status', 'draft')
      .select('id')
      .maybeSingle();

    if (error) {
      return { success: false, error: 'Impossible de supprimer ce brouillon.', diagnosticId };
    }
    if (!deleted) {
      return {
        success: false,
        error: 'Ce brouillon n\'est plus supprimable. Veuillez actualiser.',
        diagnosticId,
      };
    }

    revalidateStudioAndEditorial();
    return { success: true };
  } catch (err) {
    console.error(`[StudioArticles] Exception deleteOwnDraft [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors de la suppression.', diagnosticId };
  }
}
