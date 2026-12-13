'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { verifyAdmin } from '@/lib/auth/roles';
import { canManageTargetRole, isValidRole, type UserRole } from '@/lib/auth/role-policy';
import { getSupabaseAdmin } from '@/utils/supabase/admin';

export interface ManagedUser {
  id: string;
  email: string;
  fullName: string;
  slug: string;
  role: UserRole;
  avatarUrl: string | null;
  createdAt: string;
  articlesCount: number;
}

const ListUsersParamsSchema = z
  .object({
    search: z.string().trim().max(120, 'La recherche ne peut pas dépasser 120 caractères.').optional(),
    role: z.enum(['all', 'attendee', 'author', 'admin']).optional(),
  })
  .optional();

const UpdateRoleSchema = z.object({
  targetUserId: z.string().uuid('Identifiant utilisateur invalide.'),
  nextRole: z.enum(['attendee', 'author']),
});

/**
 * Liste les utilisateurs enregistrés avec recherche et filtre par rôle (Administrateurs uniquement).
 */
export async function listManagedUsers(params?: {
  search?: string;
  role?: 'all' | UserRole;
}): Promise<{ success: boolean; data?: ManagedUser[]; error?: string; diagnosticId?: string }> {
  const diagnosticId = 'usr_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAdmin();
    if (!auth.authorized) {
      return { success: false, error: auth.error, diagnosticId };
    }

    const parsedParams = ListUsersParamsSchema.safeParse(params);
    if (!parsedParams.success) {
      return {
        success: false,
        error: parsedParams.error.issues.map((i) => i.message).join(', ') || 'Paramètres de recherche invalides.',
        diagnosticId,
      };
    }

    const validatedParams = parsedParams.data;
    const supabaseAdmin = getSupabaseAdmin();
    let query = supabaseAdmin
      .from('profiles')
      .select('id, email, full_name, slug, role, avatar_url, created_at')
      .order('created_at', { ascending: false })
      .limit(200);

    if (validatedParams?.role && validatedParams.role !== 'all') {
      query = query.eq('role', validatedParams.role);
    }

    // Suppression stricte des opérateurs et jokers PostgREST avant interpolation dans .or() (conserve '.')
    const sanitizedSearch = validatedParams?.search?.replace(/[,()%_*\\]/g, '').trim();
    if (sanitizedSearch) {
      query = query.or(`full_name.ilike.%${sanitizedSearch}%,email.ilike.%${sanitizedSearch}%`);
    }

    const { data: profiles, error: profilesError } = await query;

    if (profilesError) {
      console.error(`[AdminUsers] Erreur chargement profils [${diagnosticId}]:`, profilesError);
      return { success: false, error: 'Impossible de charger la liste des utilisateurs.', diagnosticId };
    }

    const userIds = (profiles || []).map((p) => p.id);
    const articleCounts = new Map<string, number>();

    if (userIds.length > 0) {
      const { data: articlesData, error: articlesCountError } = await supabaseAdmin
        .from('articles')
        .select('author_id')
        .in('author_id', userIds);

      if (articlesCountError) {
        console.error(`[AdminUsers] Erreur comptage articles [${diagnosticId}]:`, articlesCountError);
      }

      for (const row of articlesData || []) {
        articleCounts.set(row.author_id, (articleCounts.get(row.author_id) || 0) + 1);
      }
    }

    const mapped: ManagedUser[] = (profiles || []).map((p) => ({
      id: p.id,
      email: p.email || '',
      fullName: p.full_name || p.email || 'Utilisateur',
      slug: p.slug || '',
      role: isValidRole(p.role) ? p.role : 'attendee',
      avatarUrl: p.avatar_url ?? null,
      createdAt: p.created_at,
      articlesCount: articleCounts.get(p.id) || 0,
    }));

    return { success: true, data: mapped };
  } catch (err) {
    console.error(`[AdminUsers] Exception listManagedUsers [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors du chargement des utilisateurs.', diagnosticId };
  }
}

/**
 * Attribue ou révoque le rôle 'author' pour un utilisateur et synchronise auth.users.app_metadata.
 */
export async function updateUserRole(input: {
  targetUserId: string;
  nextRole: 'attendee' | 'author';
}): Promise<{ success: boolean; data?: { id: string; role: UserRole }; error?: string; diagnosticId?: string }> {
  const diagnosticId = 'rol_' + Math.random().toString(36).substring(2, 10);

  try {
    const auth = await verifyAdmin();
    if (!auth.authorized) {
      return { success: false, error: auth.error, diagnosticId };
    }

    const parsed = UpdateRoleSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues.map((i) => i.message).join(', '),
        diagnosticId,
      };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: targetProfile, error: fetchError } = await supabaseAdmin
      .from('profiles')
      .select('id, role')
      .eq('id', parsed.data.targetUserId)
      .maybeSingle();

    if (fetchError || !targetProfile) {
      return { success: false, error: 'Utilisateur introuvable.', diagnosticId };
    }

    const targetCurrentRole: UserRole = isValidRole(targetProfile.role)
      ? targetProfile.role
      : 'attendee';

    const guard = canManageTargetRole({
      actorId: auth.profile.id,
      actorRole: auth.profile.role,
      targetId: targetProfile.id,
      targetCurrentRole,
      nextRole: parsed.data.nextRole,
    });

    if (!guard.allowed) {
      return { success: false, error: guard.error, diagnosticId };
    }

    // 1. Vérification préalable de l'utilisateur dans auth.users avant toute mutation
    const { data: authUserResult, error: getAuthError } = await supabaseAdmin.auth.admin.getUserById(
      targetProfile.id
    );

    if (getAuthError || !authUserResult?.user) {
      console.error(`[AdminUsers] Utilisateur introuvable dans Auth [${diagnosticId}]:`, getAuthError);
      return { success: false, error: 'Utilisateur introuvable dans Auth.', diagnosticId };
    }

    // 2. Mise à jour de la table public.profiles
    const { error: updateProfileError } = await supabaseAdmin
      .from('profiles')
      .update({ role: parsed.data.nextRole })
      .eq('id', targetProfile.id);

    if (updateProfileError) {
      console.error(`[AdminUsers] Erreur update profile [${diagnosticId}]:`, updateProfileError);
      return { success: false, error: 'Erreur lors de la mise à jour du profil.', diagnosticId };
    }

    // 3. Synchronisation avec app_metadata dans auth.users et rollback en cas d'échec
    const currentAppMeta = authUserResult.user.app_metadata || {};
    const { error: updateAuthError } = await supabaseAdmin.auth.admin.updateUserById(targetProfile.id, {
      app_metadata: { ...currentAppMeta, role: parsed.data.nextRole },
    });

    if (updateAuthError) {
      console.error(`[AdminUsers] Erreur sync app_metadata [${diagnosticId}]:`, updateAuthError);
      const { error: rollbackError } = await supabaseAdmin
        .from('profiles')
        .update({ role: targetProfile.role })
        .eq('id', targetProfile.id);

      if (rollbackError) {
        console.error(`[AdminUsers] Échec du rollback profile [${diagnosticId}]:`, rollbackError);
      }

      return {
        success: false,
        error: 'Échec de synchronisation du jeton de session ; modification du profil annulée.',
        diagnosticId,
      };
    }

    // Journal d'audit structuré côté serveur pour tracer les changements de rôle
    console.info('[AdminUsers][AUDIT]', {
      diagnosticId,
      actorId: auth.profile.id,
      actorEmail: auth.profile.email,
      targetUserId: targetProfile.id,
      previousRole: targetProfile.role,
      nextRole: parsed.data.nextRole,
      timestamp: new Date().toISOString(),
    });

    revalidatePath('/admin/users');
    return {
      success: true,
      data: { id: targetProfile.id, role: parsed.data.nextRole },
    };
  } catch (err) {
    console.error(`[AdminUsers] Exception updateUserRole [${diagnosticId}]:`, err);
    return { success: false, error: 'Erreur technique lors de la modification du rôle.', diagnosticId };
  }
}
