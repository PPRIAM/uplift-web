'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { z } from 'zod';
import { verifyAuthorOrAdmin } from '@/lib/auth/roles';
import { httpUrlSchema, normalizeSlug } from '@/lib/articles/content';
import { getSupabaseAdmin } from '@/utils/supabase/admin';

export interface AuthorProfileFormData {
  id: string;
  fullName: string;
  slug: string;
  bio: string;
  avatarUrl: string | null;
  socialLinks: {
    twitter?: string;
    instagram?: string;
    linkedin?: string;
    website?: string;
  };
}

const optionalUrl = httpUrlSchema.optional().nullable().or(z.literal(''));

const UpdateAuthorProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'Le nom doit contenir au moins 2 caractères.').max(100),
  slug: z.string().trim().min(2, 'Le slug doit contenir au moins 2 caractères.').max(80),
  bio: z.string().trim().max(600).default(''),
  avatarUrl: optionalUrl,
  socialLinks: z
    .object({
      twitter: optionalUrl,
      instagram: optionalUrl,
      linkedin: optionalUrl,
      website: optionalUrl,
    })
    .default({}),
});

/**
 * Charge le profil public éditable de l'auteur connecté.
 */
export async function getMyAuthorProfile(): Promise<{
  success: boolean;
  data?: AuthorProfileFormData;
  error?: string;
  diagnosticId?: string;
}> {
  const diagnosticId = 'apf_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAuthorOrAdmin();
    if (!auth.authorized) {
      return { success: false, error: auth.error, diagnosticId };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select('id, full_name, slug, bio, avatar_url, social_links')
      .eq('id', auth.profile.id)
      .single();

    if (error || !data) {
      return { success: false, error: 'Profil auteur introuvable.', diagnosticId };
    }

    const links = (data.social_links || {}) as AuthorProfileFormData['socialLinks'];

    return {
      success: true,
      data: {
        id: data.id,
        fullName: data.full_name,
        slug: data.slug,
        bio: data.bio || '',
        avatarUrl: data.avatar_url,
        socialLinks: {
          twitter: links.twitter || '',
          instagram: links.instagram || '',
          linkedin: links.linkedin || '',
          website: links.website || '',
        },
      },
    };
  } catch (err) {
    console.error(`[StudioProfile] Exception getMyAuthorProfile [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors du chargement.', diagnosticId };
  }
}

/**
 * Met à jour la bio, l'avatar, le slug et les réseaux sociaux de l'auteur connecté.
 */
export async function updateMyAuthorProfile(
  input: z.input<typeof UpdateAuthorProfileSchema>
): Promise<{
  success: boolean;
  data?: AuthorProfileFormData;
  error?: string;
  diagnosticId?: string;
}> {
  const diagnosticId = 'apfu_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAuthorOrAdmin();
    if (!auth.authorized) {
      return { success: false, error: auth.error, diagnosticId };
    }

    const parsed = UpdateAuthorProfileSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues.map((i) => i.message).join(', '),
        diagnosticId,
      };
    }

    const normalizedSlug = normalizeSlug(parsed.data.slug);
    if (normalizedSlug.length < 2) {
      return {
        success: false,
        error: 'Le slug doit contenir au moins 2 caractères valides.',
        diagnosticId,
      };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: previousProfile } = await supabaseAdmin
      .from('profiles')
      .select('slug')
      .eq('id', auth.profile.id)
      .maybeSingle();

    const { data: conflict } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('slug', normalizedSlug)
      .neq('id', auth.profile.id)
      .maybeSingle();

    if (conflict) {
      return { success: false, error: 'Ce slug d\'auteur est déjà utilisé.', diagnosticId };
    }

    const cleanLinks = {
      ...(parsed.data.socialLinks.twitter ? { twitter: parsed.data.socialLinks.twitter } : {}),
      ...(parsed.data.socialLinks.instagram ? { instagram: parsed.data.socialLinks.instagram } : {}),
      ...(parsed.data.socialLinks.linkedin ? { linkedin: parsed.data.socialLinks.linkedin } : {}),
      ...(parsed.data.socialLinks.website ? { website: parsed.data.socialLinks.website } : {}),
    };

    const { data, error } = await supabaseAdmin
      .from('profiles')
      .update({
        full_name: parsed.data.fullName,
        slug: normalizedSlug,
        bio: parsed.data.bio,
        avatar_url: parsed.data.avatarUrl || null,
        social_links: cleanLinks,
      })
      .eq('id', auth.profile.id)
      .select('id, full_name, slug, bio, avatar_url, social_links')
      .single();

    if (error || !data) {
      if (error?.code === '23505') {
        return { success: false, error: 'Ce slug d\'auteur est déjà utilisé.', diagnosticId };
      }
      console.error(`[StudioProfile] Erreur update [${diagnosticId}]:`, error);
      return { success: false, error: 'Impossible de mettre à jour le profil.', diagnosticId };
    }

    const oldSlug = previousProfile?.slug;
    revalidatePath('/studio/profile');
    if (oldSlug && oldSlug !== data.slug) {
      revalidatePath(`/authors/${oldSlug}`);
    }
    revalidatePath(`/authors/${data.slug}`);
    revalidatePath('/articles');
    revalidatePath('/');
    revalidateTag('articles', 'default');

    return {
      success: true,
      data: {
        id: data.id,
        fullName: data.full_name,
        slug: data.slug,
        bio: data.bio || '',
        avatarUrl: data.avatar_url,
        socialLinks: (data.social_links || {}) as AuthorProfileFormData['socialLinks'],
      },
    };
  } catch (err) {
    console.error(`[StudioProfile] Exception updateMyAuthorProfile [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors de la mise à jour.', diagnosticId };
  }
}
