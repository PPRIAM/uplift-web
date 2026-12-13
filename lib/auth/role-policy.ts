// Politique pure de contrôle d'accès (RBAC) et de garde des routes

export type UserRole = 'attendee' | 'author' | 'admin';

export type RouteGuardDecision =
  | { allowed: true }
  | { allowed: false; redirectTo: '/auth/login' | '/unauthorized'; reason?: 'studio' | 'admin' };

const VALID_ROLES = new Set<UserRole>(['attendee', 'author', 'admin']);
const AUTHENTICATED_ROUTES = ['/live', '/replay', '/saved'];

/**
 * Vérifie qu'une valeur inconnue correspond à un rôle système valide.
 */
export function isValidRole(value: unknown): value is UserRole {
  return typeof value === 'string' && VALID_ROLES.has(value as UserRole);
}

/**
 * Résout le rôle effectif d'un utilisateur à partir de sources fiables uniquement
 * (table public.profiles, compte système admin@uplift.io, ou app_metadata).
 * N'utilise jamais user_metadata (modifiable par l'utilisateur côté Supabase).
 */
export function resolveEffectiveRole(input: {
  email?: string | null;
  appMetadataRole?: unknown;
  profileRole?: unknown;
}): UserRole {
  if (input.email?.trim().toLowerCase() === 'admin@uplift.io') {
    return 'admin';
  }
  if (isValidRole(input.profileRole)) {
    return input.profileRole;
  }
  if (isValidRole(input.appMetadataRole)) {
    return input.appMetadataRole;
  }
  return 'attendee';
}

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(prefix + '/');
}

/**
 * Évalue si un utilisateur (ou anonyme si role === null) peut accéder au chemin demandé.
 */
export function evaluateRouteAccess(pathname: string, role: UserRole | null): RouteGuardDecision {
  if (matchesPrefix(pathname, '/admin')) {
    if (!role) return { allowed: false, redirectTo: '/auth/login' };
    if (role !== 'admin') return { allowed: false, redirectTo: '/unauthorized', reason: 'admin' };
    return { allowed: true };
  }

  if (matchesPrefix(pathname, '/studio')) {
    if (!role) return { allowed: false, redirectTo: '/auth/login' };
    if (role !== 'author' && role !== 'admin') {
      return { allowed: false, redirectTo: '/unauthorized', reason: 'studio' };
    }
    return { allowed: true };
  }

  if (AUTHENTICATED_ROUTES.some((route) => matchesPrefix(pathname, route))) {
    if (!role) return { allowed: false, redirectTo: '/auth/login' };
    return { allowed: true };
  }

  return { allowed: true };
}

/**
 * Valide qu'un administrateur est autorisé à basculer le rôle d'un utilisateur cible entre 'attendee' et 'author'.
 */
export function canManageTargetRole(input: {
  actorId: string;
  actorRole: UserRole;
  targetId: string;
  targetCurrentRole: UserRole;
  nextRole: UserRole;
}): { allowed: true } | { allowed: false; error: string } {
  if (input.actorRole !== 'admin') {
    return { allowed: false, error: 'Action réservée aux administrateurs.' };
  }
  if (input.actorId === input.targetId) {
    return { allowed: false, error: 'Vous ne pouvez pas modifier votre propre rôle.' };
  }
  if (input.targetCurrentRole === 'admin') {
    return { allowed: false, error: 'Le rôle d\'un administrateur ne peut pas être modifié ici.' };
  }
  if (input.nextRole !== 'attendee' && input.nextRole !== 'author') {
    return { allowed: false, error: 'Seule l\'attribution ou la révocation du rôle auteur est autorisée.' };
  }
  return { allowed: true };
}
