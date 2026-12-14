import { z } from 'zod';
import { generateHTML } from '@tiptap/html/server';
import sanitizeHtml from 'sanitize-html';
import { buildBaseArticleExtensions } from './tiptap-extensions.ts';

// Schéma Zod validant la structure racine d'un document ProseMirror Tiptap
export const TiptapDocSchema = z
  .object({
    type: z.literal('doc'),
    content: z.array(z.record(z.string(), z.unknown())).optional().default([]),
  })
  .passthrough();

export type TiptapDoc = z.infer<typeof TiptapDocSchema>;

/**
 * Vérifie qu'une URL est bien formée et utilise exclusivement le protocole HTTP ou HTTPS.
 */
export function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

// Schéma Zod réutilisable validant une URL HTTP ou HTTPS sûre
export const httpUrlSchema = z.string().trim().refine(isSafeHttpUrl, 'URL HTTP ou HTTPS invalide.');

// Liste stricte des balises HTML autorisées dans le contenu rendu d'un article
const ALLOWED_TAGS = [
  'p',
  'h2',
  'h3',
  'h4',
  'strong',
  'em',
  'u',
  's',
  'blockquote',
  'ul',
  'ol',
  'li',
  'code',
  'pre',
  'a',
  'img',
  'figure',
  'figcaption',
  'iframe',
  'div',
  'br',
  'hr',
];

// Liste stricte des hôtes autorisés pour les vidéos YouTube intégrées
const ALLOWED_IFRAME_HOSTNAMES = [
  'www.youtube.com',
  'youtube.com',
  'www.youtube-nocookie.com',
  'youtube-nocookie.com',
];

/**
 * Normalise une chaîne en slug URL propre (minuscules, sans accents, tirets uniquement).
 */
export function normalizeSlug(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120)
    .replace(/-+$/, '');
}

/**
 * Assainit le HTML généré pour bloquer toute injection XSS, schéma javascript: ou iframe tiers.
 */
export function sanitizeArticleHtml(dirtyHtml: string): string {
  return sanitizeHtml(dirtyHtml, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ['href', 'target', 'rel'],
      img: ['src', 'alt', 'width', 'height'],
      iframe: ['src', 'width', 'height', 'allow', 'allowfullscreen', 'frameborder'],
      div: ['data-youtube-video'],
      p: ['style'],
      h2: ['style'],
      h3: ['style'],
      h4: ['style'],
    },
    allowedStyles: {
      '*': {
        'text-align': [/^(left|center|right|justify)$/],
      },
    },
    allowedSchemes: ['http', 'https'],
    allowedSchemesByTag: {
      img: ['http', 'https'],
      iframe: ['https'],
    },
    allowedIframeHostnames: ALLOWED_IFRAME_HOSTNAMES,
    transformTags: {
      a: sanitizeHtml.simpleTransform('a', {
        target: '_blank',
        rel: 'noopener noreferrer nofollow',
      }),
    },
  });
}

/**
 * Extrait le texte brut lisible depuis un fragment HTML pour l'indexation FTS et le comptage de mots.
 */
export function extractPlainText(html: string): string {
  // Préserve les séparations entre blocs HTML adjacents et sauts de ligne avant suppression des balises
  const spaced = html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|h[1-6]|li|blockquote|div|figcaption|pre|figure)>\s*/gi, '</$1> ');

  return sanitizeHtml(spaced, { allowedTags: [], allowedAttributes: {} })
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Calcule le temps de lecture estimé (200 mots/minute, minimum 1 minute).
 */
export function computeReadingTimeMinutes(plainText: string): number {
  const trimmed = plainText.trim();
  if (!trimmed) return 1;
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(wordCount / 200));
}

/**
 * Pipeline serveur complet : valide le JSON Tiptap, génère le HTML, l'assainit et calcule les métriques.
 */
export function processArticleContent(rawDoc: unknown): {
  contentJson: TiptapDoc;
  contentHtml: string;
  contentText: string;
  readingTimeMinutes: number;
} {
  const parsedDoc = TiptapDocSchema.parse(rawDoc);
  const rawHtml = generateHTML(parsedDoc, buildBaseArticleExtensions());
  const contentHtml = sanitizeArticleHtml(rawHtml);
  const contentText = extractPlainText(contentHtml);
  const readingTimeMinutes = computeReadingTimeMinutes(contentText);

  return {
    contentJson: parsedDoc,
    contentHtml,
    contentText,
    readingTimeMinutes,
  };
}
