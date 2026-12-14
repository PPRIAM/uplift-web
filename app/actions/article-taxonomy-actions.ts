'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { z } from 'zod';
import { verifyAdmin, verifyAuthorOrAdmin } from '@/lib/auth/roles';
import { normalizeSlug } from '@/lib/articles/content';
import { getSupabaseAdmin } from '@/utils/supabase/admin';

export interface ArticleCategoryItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  color: string;
  sortOrder: number;
}

export interface ArticleTagItem {
  id: string;
  name: string;
  slug: string;
}

const CategoryPayloadSchema = z.object({
  name: z.string().trim().min(2, 'Le nom doit contenir au moins 2 caractères.').max(60),
  slug: z.string().trim().max(80).optional(),
  description: z.string().trim().max(240).optional().nullable(),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Couleur hexadécimale invalide (ex: #0E1AD4).')
    .default('#0E1AD4'),
  sortOrder: z.number().int().min(0).max(999).default(0),
});

const TagCreateSchema = z.object({
  name: z.string().trim().min(2, 'Le mot-clé doit contenir au moins 2 caractères.').max(40),
});

const IdSchema = z.string().uuid('Identifiant invalide.');

interface CategoryRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  color: string;
  sort_order: number;
}

// Convertit une ligne SQL de catégorie en objet métier typé
function mapCategoryRow(row: CategoryRow): ArticleCategoryItem {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    color: row.color,
    sortOrder: row.sort_order,
  };
}

function revalidateEditorialCaches() {
  revalidatePath('/admin/articles');
  revalidatePath('/studio');
  revalidatePath('/articles');
  revalidatePath('/');
  revalidateTag('articles', 'default');
}

/**
 * Retourne l'ensemble des catégories et tags disponibles pour le Studio et l'Admin.
 */
export async function listCategoriesAndTags(): Promise<{
  success: boolean;
  data?: { categories: ArticleCategoryItem[]; tags: ArticleTagItem[] };
  error?: string;
  diagnosticId?: string;
}> {
  const diagnosticId = 'tax_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAuthorOrAdmin();
    if (!auth.authorized) {
      return { success: false, error: auth.error, diagnosticId };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const [catRes, tagRes] = await Promise.all([
      supabaseAdmin
        .from('article_categories')
        .select('id, name, slug, description, color, sort_order')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabaseAdmin.from('article_tags').select('id, name, slug').order('name', { ascending: true }),
    ]);

    if (catRes.error || tagRes.error) {
      console.error(`[Taxonomy] Erreur chargement [${diagnosticId}]:`, catRes.error || tagRes.error);
      return { success: false, error: 'Impossible de charger les catégories et mots-clés.', diagnosticId };
    }

    return {
      success: true,
      data: {
        categories: (catRes.data || []).map(mapCategoryRow),
        tags: tagRes.data || [],
      },
    };
  } catch (err) {
    console.error(`[Taxonomy] Exception listCategoriesAndTags [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors du chargement.', diagnosticId };
  }
}

/**
 * Crée une catégorie éditoriale (Administrateurs uniquement).
 */
export async function createCategory(input: {
  name: string;
  slug?: string;
  description?: string | null;
  color?: string;
  sortOrder?: number;
}): Promise<{ success: boolean; data?: ArticleCategoryItem; error?: string; diagnosticId?: string }> {
  const diagnosticId = 'cat_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAdmin();
    if (!auth.authorized) {
      return { success: false, error: auth.error, diagnosticId };
    }

    const parsed = CategoryPayloadSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues.map((i) => i.message).join(', '),
        diagnosticId,
      };
    }

    const slug = normalizeSlug(parsed.data.slug || parsed.data.name);
    if (!slug) {
      return { success: false, error: 'Le slug de la catégorie est invalide.', diagnosticId };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data, error } = await supabaseAdmin
      .from('article_categories')
      .insert([
        {
          name: parsed.data.name,
          slug,
          description: parsed.data.description || null,
          color: parsed.data.color,
          sort_order: parsed.data.sortOrder,
        },
      ])
      .select('id, name, slug, description, color, sort_order')
      .single();

    if (error) {
      const isUnique = error.code === '23505';
      if (!isUnique) {
        console.error(`[Taxonomy] Erreur createCategory [${diagnosticId}]:`, error);
      }
      return {
        success: false,
        error: isUnique ? 'Une catégorie avec ce slug existe déjà.' : 'Erreur lors de la création.',
        diagnosticId,
      };
    }

    revalidateEditorialCaches();
    return {
      success: true,
      data: mapCategoryRow(data),
    };
  } catch (err) {
    console.error(`[Taxonomy] Exception createCategory [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors de la création.', diagnosticId };
  }
}

/**
 * Met à jour une catégorie éditoriale existante (Administrateurs uniquement).
 */
export async function updateCategory(input: {
  id: string;
  name: string;
  slug?: string;
  description?: string | null;
  color?: string;
  sortOrder?: number;
}): Promise<{ success: boolean; data?: ArticleCategoryItem; error?: string; diagnosticId?: string }> {
  const diagnosticId = 'catu_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAdmin();
    if (!auth.authorized) {
      return { success: false, error: auth.error, diagnosticId };
    }

    const parsed = CategoryPayloadSchema.extend({ id: IdSchema }).safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues.map((i) => i.message).join(', '),
        diagnosticId,
      };
    }

    const slug = normalizeSlug(parsed.data.slug || parsed.data.name);
    if (!slug) {
      return { success: false, error: 'Le slug de la catégorie est invalide.', diagnosticId };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data, error } = await supabaseAdmin
      .from('article_categories')
      .update({
        name: parsed.data.name,
        slug,
        description: parsed.data.description || null,
        color: parsed.data.color,
        sort_order: parsed.data.sortOrder,
      })
      .eq('id', parsed.data.id)
      .select('id, name, slug, description, color, sort_order')
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return { success: false, error: 'Catégorie introuvable.', diagnosticId };
      }
      const isUnique = error.code === '23505';
      if (!isUnique) {
        console.error(`[Taxonomy] Erreur updateCategory [${diagnosticId}]:`, error);
      }
      return {
        success: false,
        error: isUnique ? 'Ce slug de catégorie est déjà utilisé.' : 'Erreur lors de la mise à jour.',
        diagnosticId,
      };
    }

    revalidateEditorialCaches();
    return {
      success: true,
      data: mapCategoryRow(data),
    };
  } catch (err) {
    console.error(`[Taxonomy] Exception updateCategory [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors de la mise à jour.', diagnosticId };
  }
}

/**
 * Supprime une catégorie éditoriale (Administrateurs uniquement).
 */
export async function deleteCategory(id: string): Promise<{
  success: boolean;
  error?: string;
  diagnosticId?: string;
}> {
  const diagnosticId = 'catd_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAdmin();
    if (!auth.authorized) {
      return { success: false, error: auth.error, diagnosticId };
    }

    const parsedId = IdSchema.safeParse(id);
    if (!parsedId.success) {
      return { success: false, error: 'Identifiant de catégorie invalide.', diagnosticId };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { error } = await supabaseAdmin.from('article_categories').delete().eq('id', parsedId.data);

    if (error) {
      console.error(`[Taxonomy] Erreur deleteCategory [${diagnosticId}]:`, error);
      return { success: false, error: 'Impossible de supprimer la catégorie.', diagnosticId };
    }

    revalidateEditorialCaches();
    return { success: true };
  } catch (err) {
    console.error(`[Taxonomy] Exception deleteCategory [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors de la suppression.', diagnosticId };
  }
}

/**
 * Crée un mot-clé réutilisable (Auteurs et Administrateurs) ou le retourne s'il existe déjà.
 */
export async function createTag(name: string): Promise<{
  success: boolean;
  data?: ArticleTagItem;
  error?: string;
  diagnosticId?: string;
}> {
  const diagnosticId = 'tag_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAuthorOrAdmin();
    if (!auth.authorized) {
      return { success: false, error: auth.error, diagnosticId };
    }

    const parsed = TagCreateSchema.safeParse({ name });
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues.map((i) => i.message).join(', '),
        diagnosticId,
      };
    }

    const slug = normalizeSlug(parsed.data.name);
    if (!slug) {
      return { success: false, error: 'Nom de mot-clé invalide.', diagnosticId };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: existing } = await supabaseAdmin
      .from('article_tags')
      .select('id, name, slug')
      .eq('slug', slug)
      .maybeSingle();

    if (existing) {
      return { success: true, data: existing };
    }

    const { data, error } = await supabaseAdmin
      .from('article_tags')
      .insert([{ name: parsed.data.name, slug }])
      .select('id, name, slug')
      .single();

    if (error) {
      // En cas de course critique sur le slug unique, on recharge le mot-clé déjà inséré
      if (error.code === '23505') {
        const { data: conflicted } = await supabaseAdmin
          .from('article_tags')
          .select('id, name, slug')
          .eq('slug', slug)
          .maybeSingle();

        if (conflicted) {
          return { success: true, data: conflicted };
        }
      }
      console.error(`[Taxonomy] Erreur createTag [${diagnosticId}]:`, error);
      return { success: false, error: 'Erreur lors de la création du mot-clé.', diagnosticId };
    }

    revalidateEditorialCaches();
    return { success: true, data };
  } catch (err) {
    console.error(`[Taxonomy] Exception createTag [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors de la création du mot-clé.', diagnosticId };
  }
}

/**
 * Supprime un mot-clé (Administrateurs uniquement).
 */
export async function deleteTag(id: string): Promise<{
  success: boolean;
  error?: string;
  diagnosticId?: string;
}> {
  const diagnosticId = 'tagd_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAdmin();
    if (!auth.authorized) {
      return { success: false, error: auth.error, diagnosticId };
    }

    const parsedId = IdSchema.safeParse(id);
    if (!parsedId.success) {
      return { success: false, error: 'Identifiant de mot-clé invalide.', diagnosticId };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { error } = await supabaseAdmin.from('article_tags').delete().eq('id', parsedId.data);

    if (error) {
      console.error(`[Taxonomy] Erreur deleteTag [${diagnosticId}]:`, error);
      return { success: false, error: 'Impossible de supprimer ce mot-clé.', diagnosticId };
    }

    revalidateEditorialCaches();
    return { success: true };
  } catch (err) {
    console.error(`[Taxonomy] Exception deleteTag [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors de la suppression.', diagnosticId };
  }
}
