import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { getSupabaseAdmin } from '@/utils/supabase/admin';
import { resolveEffectiveRole, type UserRole } from '@/lib/auth/role-policy';

export interface AuthenticatedProfile {
  id: string;
  email: string;
  fullName: string;
  slug: string;
  role: UserRole;
  avatarUrl: string | null;
}

/**
 * Récupère l'utilisateur authentifié et son profil RBAC depuis Supabase.
 * Retourne null si la session est absente ou invalide.
 */
export async function getCurrentUserProfile(): Promise<AuthenticatedProfile | null> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return null;
  }

  const adminClient = getSupabaseAdmin();
  const { data: profile, error: profileError } = await adminClient
    .from('profiles')
    .select('id, email, full_name, slug, role, avatar_url')
    .eq('id', user.id)
    .maybeSingle();

  if (profileError) {
    console.error('[AuthRoles] Erreur lors de la lecture du profil:', profileError);
  }

  const effectiveRole = resolveEffectiveRole({
    email: user.email,
    appMetadataRole: user.app_metadata?.role,
    profileRole: profile?.role,
  });

  const fallbackName =
    user.user_metadata?.name ||
    user.user_metadata?.full_name ||
    user.email?.split('@')[0] ||
    'Utilisateur';

  return {
    id: user.id,
    email: profile?.email || user.email || '',
    fullName: profile?.full_name || fallbackName,
    slug: profile?.slug || user.id,
    role: effectiveRole,
    avatarUrl: profile?.avatar_url || null,
  };
}

/**
 * Vérifie que l'appelant est connecté (tout rôle valide).
 */
export async function verifyAuthenticatedUser(): Promise<
  { authorized: true; profile: AuthenticatedProfile } | { authorized: false; error: string }
> {
  const profile = await getCurrentUserProfile();
  if (!profile) {
    return { authorized: false, error: 'Authentification requise.' };
  }
  return { authorized: true, profile };
}

/**
 * Vérifie que l'appelant possède le rôle 'author' ou 'admin'.
 */
export async function verifyAuthorOrAdmin(): Promise<
  { authorized: true; profile: AuthenticatedProfile } | { authorized: false; error: string }
> {
  const profile = await getCurrentUserProfile();
  if (!profile) {
    return { authorized: false, error: 'Authentification requise.' };
  }
  if (profile.role !== 'author' && profile.role !== 'admin') {
    return { authorized: false, error: 'Accès réservé aux auteurs et administrateurs.' };
  }
  return { authorized: true, profile };
}

/**
 * Vérifie que l'appelant possède strictement le rôle 'admin'.
 */
export async function verifyAdmin(): Promise<
  { authorized: true; profile: AuthenticatedProfile } | { authorized: false; error: string }
> {
  const profile = await getCurrentUserProfile();
  if (!profile) {
    return { authorized: false, error: 'Authentification requise.' };
  }
  if (profile.role !== 'admin') {
    return { authorized: false, error: 'Accès réservé aux administrateurs.' };
  }
  return { authorized: true, profile };
}
