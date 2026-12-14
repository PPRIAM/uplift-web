import type { UserRole } from '../auth/role-policy.ts';

// Statuts possibles du cycle de vie éditorial d'un article
export const ARTICLE_STATUSES = [
  'draft',
  'pending_review',
  'rejected',
  'scheduled',
  'published',
  'archived',
] as const;

export type ArticleStatus = (typeof ARTICLE_STATUSES)[number];

// Langues éditoriales supportées par article
export const ARTICLE_LANGUAGES = ['fr', 'ht', 'en'] as const;

export type ArticleLanguage = (typeof ARTICLE_LANGUAGES)[number];

// Statuts sur lesquels l'auteur conserve un droit de modification
const AUTHOR_EDITABLE_STATUSES = new Set<ArticleStatus>(['draft', 'rejected', 'pending_review']);

// Matrice des transitions autorisées par statut source pour un auteur
const AUTHOR_TRANSITIONS: Record<ArticleStatus, ArticleStatus[]> = {
  draft: ['draft', 'pending_review'],
  pending_review: ['draft', 'pending_review'],
  rejected: ['draft', 'pending_review'],
  scheduled: [],
  published: [],
  archived: [],
};

// Matrice des transitions autorisées par statut source pour un administrateur
const ADMIN_TRANSITIONS: Record<ArticleStatus, ArticleStatus[]> = {
  draft: ['draft', 'pending_review', 'published', 'scheduled', 'archived'],
  pending_review: ['draft', 'pending_review', 'rejected', 'published', 'scheduled', 'archived'],
  rejected: ['draft', 'pending_review', 'rejected', 'published', 'scheduled', 'archived'],
  scheduled: ['published', 'scheduled', 'archived', 'draft'],
  published: ['published', 'archived', 'draft'],
  archived: ['draft', 'published'],
};

/**
 * Indique si un auteur peut encore modifier ou retirer un article dans ce statut.
 */
export function isAuthorEditableStatus(status: ArticleStatus): boolean {
  return AUTHOR_EDITABLE_STATUSES.has(status);
}

/**
 * Vérifie si la transition d'état demandée est autorisée pour le rôle de l'acteur.
 */
export function canTransitionStatus(input: {
  actorRole: UserRole;
  from: ArticleStatus | null;
  to: ArticleStatus;
  rejectionReason?: string | null;
  publishedAt?: string | null;
}): { allowed: true } | { allowed: false; error: string } {
  if (input.actorRole !== 'author' && input.actorRole !== 'admin') {
    return { allowed: false, error: 'Action réservée aux auteurs et administrateurs.' };
  }

  // Création initiale : vérifie les cibles autorisées pour l'auteur puis applique les invariants communs
  if (input.from === null) {
    if (input.actorRole === 'author' && input.to !== 'draft' && input.to !== 'pending_review') {
      return {
        allowed: false,
        error: 'Un auteur peut uniquement créer un brouillon ou soumettre pour révision.',
      };
    }
  } else {
    const allowedTargets =
      input.actorRole === 'admin' ? ADMIN_TRANSITIONS[input.from] : AUTHOR_TRANSITIONS[input.from];

    if (!allowedTargets.includes(input.to)) {
      return {
        allowed: false,
        error: `Transition de statut non autorisée (${input.from} → ${input.to}).`,
      };
    }
  }

  if (input.to === 'rejected' && !input.rejectionReason?.trim()) {
    return {
      allowed: false,
      error: 'Un motif de rejet éditorial est obligatoire.',
    };
  }

  if (input.to === 'scheduled') {
    if (!input.publishedAt) {
      return {
        allowed: false,
        error: 'Une date de publication future est obligatoire pour programmer un article.',
      };
    }
    const scheduledMs = Date.parse(input.publishedAt);
    if (Number.isNaN(scheduledMs) || scheduledMs <= Date.now()) {
      return {
        allowed: false,
        error: 'La date de publication programmée doit être dans le futur.',
      };
    }
  }

  return { allowed: true };
}

/**
 * Vérifie qu'un article possède les champs minimums requis avant soumission en révision.
 */
export function validateSubmissionReadiness(input: {
  title: string;
  excerpt: string;
  categoryId: string | null | undefined;
  contentText: string;
}): { ready: true } | { ready: false; error: string } {
  if (input.title.trim().length < 5) {
    return { ready: false, error: 'Le titre doit contenir au moins 5 caractères.' };
  }
  if (input.excerpt.trim().length < 20) {
    return { ready: false, error: 'Le résumé (chapô) doit contenir au moins 20 caractères.' };
  }
  if (!input.categoryId) {
    return { ready: false, error: 'Veuillez sélectionner une catégorie avant de soumettre.' };
  }
  if (input.contentText.trim().length < 30) {
    return { ready: false, error: 'Le corps de l\'article est trop court pour être soumis.' };
  }
  return { ready: true };
}
