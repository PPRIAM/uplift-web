// Utilitaires purs pour la validation et le regroupement des commentaires à 1 niveau

export type CommentModerationStatus = 'visible' | 'hidden' | 'deleted';

export interface PublicCommentAuthor {
  id: string;
  fullName: string;
  avatarUrl: string | null;
}

export interface ArticleCommentItem {
  id: string;
  articleId: string;
  parentId: string | null;
  body: string;
  createdAt: string;
  author: PublicCommentAuthor;
  canDelete: boolean;
}

export interface ThreadedArticleComment extends ArticleCommentItem {
  replies: ArticleCommentItem[];
}

const MIN_COMMENT_LENGTH = 2;
const MAX_COMMENT_LENGTH = 2000;

/**
 * Valide et nettoie le texte d'un commentaire avant enregistrement.
 */
export function validateCommentBody(
  rawBody: string
): { valid: true; body: string } | { valid: false; error: string } {
  const cleaned = rawBody.trim();
  if (cleaned.length < MIN_COMMENT_LENGTH) {
    return {
      valid: false,
      error: 'Le commentaire doit contenir au moins 2 caractères.',
    };
  }
  if (cleaned.length > MAX_COMMENT_LENGTH) {
    return {
      valid: false,
      error: 'Le commentaire ne peut pas dépasser 2000 caractères.',
    };
  }
  return { valid: true, body: cleaned };
}

/**
 * Organise une liste plate de commentaires visibles en fils de discussion à 1 niveau.
 * Les réponses orphelines (dont le parent a été masqué ou supprimé) sont ignorées.
 */
export function groupCommentsIntoThreads(
  items: ArticleCommentItem[]
): ThreadedArticleComment[] {
  const sorted = [...items].sort(
    (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
  );

  const threadMap = new Map<string, ThreadedArticleComment>();
  const roots: ThreadedArticleComment[] = [];

  for (const item of sorted) {
    if (!item.parentId) {
      const rootNode: ThreadedArticleComment = { ...item, replies: [] };
      threadMap.set(item.id, rootNode);
      roots.push(rootNode);
    }
  }

  for (const item of sorted) {
    if (item.parentId) {
      const parent = threadMap.get(item.parentId);
      if (parent) {
        parent.replies.push(item);
      }
    }
  }

  return roots;
}
