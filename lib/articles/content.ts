import { z } from 'zod';
import sanitizeHtml from 'sanitize-html';
import { isSafeHttpUrl, httpUrlSchema, normalizeSlug } from './utils.ts';

export { isSafeHttpUrl, httpUrlSchema, normalizeSlug };

// Schéma Zod validant la structure racine d'un document ProseMirror Tiptap
export const TiptapDocSchema = z
  .object({
    type: z.literal('doc'),
    content: z
      .array(z.record(z.string(), z.unknown()))
      .nullish()
      .transform((value) => value ?? []),
  })
  .passthrough();

export type TiptapDoc = z.infer<typeof TiptapDocSchema>;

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

// Hôtes YouTube acceptés lors de la normalisation d'une URL vidéo Tiptap
const YOUTUBE_INPUT_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

const VALID_TEXT_ALIGNS = new Set(['left', 'center', 'right', 'justify']);
const MAX_TIPTAP_DEPTH = 32;

// Échappe les caractères spéciaux HTML pour éviter toute interprétation malveillante
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Extrait et normalise une URL d'intégration YouTube sûre (sans cookies)
function resolveYoutubeEmbedUrl(rawSrc: string): string | null {
  try {
    const parsed = new URL(rawSrc.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (!YOUTUBE_INPUT_HOSTS.has(hostname)) {
      return null;
    }

    let videoId = '';
    if (hostname === 'youtu.be') {
      videoId = parsed.pathname.split('/').filter(Boolean)[0] || '';
    } else if (parsed.pathname === '/watch') {
      videoId = parsed.searchParams.get('v') || '';
    } else {
      const segments = parsed.pathname.split('/').filter(Boolean);
      if (
        segments.length >= 2 &&
        (segments[0] === 'embed' || segments[0] === 'shorts' || segments[0] === 'live')
      ) {
        videoId = segments[1] || '';
      }
    }

    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return null;
    }
    return `https://www.youtube-nocookie.com/embed/${videoId}`;
  } catch {
    return null;
  }
}

// Construit l'attribut style d'alignement s'il correspond à une valeur autorisée
function buildTextAlignAttr(attrs: Record<string, unknown> | undefined): string {
  const align = typeof attrs?.textAlign === 'string' ? attrs.textAlign : '';
  return VALID_TEXT_ALIGNS.has(align) ? ` style="text-align:${align}"` : '';
}

// Extrait le texte brut des enfants d'un bloc de code sans balisage imbriqué
function extractNodeRawText(node: Record<string, unknown>, depth: number): string {
  if (depth > MAX_TIPTAP_DEPTH) return '';
  if (node.type === 'text' && typeof node.text === 'string') {
    return node.text;
  }
  if (node.type === 'hardBreak') {
    return '\n';
  }
  const children = Array.isArray(node.content) ? node.content : [];
  return children
    .filter((child): child is Record<string, unknown> => Boolean(child && typeof child === 'object'))
    .map((child) => extractNodeRawText(child, depth + 1))
    .join('');
}

// Applique les marques ProseMirror (gras, italique, lien, etc.) autour d'un nœud texte échappé
function renderTextWithMarks(text: string, marks: unknown): string {
  let rendered = escapeHtml(text);
  if (!Array.isArray(marks)) {
    return rendered;
  }

  for (const rawMark of marks) {
    if (!rawMark || typeof rawMark !== 'object') continue;
    const mark = rawMark as Record<string, unknown>;
    const markType = typeof mark.type === 'string' ? mark.type : '';
    const attrs =
      mark.attrs && typeof mark.attrs === 'object'
        ? (mark.attrs as Record<string, unknown>)
        : undefined;

    switch (markType) {
      case 'bold':
        rendered = `<strong>${rendered}</strong>`;
        break;
      case 'italic':
        rendered = `<em>${rendered}</em>`;
        break;
      case 'underline':
        rendered = `<u>${rendered}</u>`;
        break;
      case 'strike':
        rendered = `<s>${rendered}</s>`;
        break;
      case 'code':
        rendered = `<code>${rendered}</code>`;
        break;
      case 'link': {
        const href = typeof attrs?.href === 'string' ? attrs.href.trim() : '';
        if (href && isSafeHttpUrl(href)) {
          rendered = `<a href="${escapeHtml(href)}">${rendered}</a>`;
        }
        break;
      }
      default:
        break;
    }
  }

  return rendered;
}

// Sérialise récursivement un nœud JSON Tiptap en HTML déterministe (sans émulateur DOM)
function renderTiptapNode(node: Record<string, unknown>, depth = 0): string {
  if (depth > MAX_TIPTAP_DEPTH) {
    return '';
  }

  const nodeType = typeof node.type === 'string' ? node.type : '';
  const attrs =
    node.attrs && typeof node.attrs === 'object'
      ? (node.attrs as Record<string, unknown>)
      : undefined;
  const children = Array.isArray(node.content)
    ? node.content
        .filter(
          (child): child is Record<string, unknown> => Boolean(child && typeof child === 'object')
        )
        .map((child) => renderTiptapNode(child, depth + 1))
        .join('')
    : '';

  switch (nodeType) {
    case 'text':
      return typeof node.text === 'string' ? renderTextWithMarks(node.text, node.marks) : '';
    case 'doc':
      return children;
    case 'paragraph':
      return `<p${buildTextAlignAttr(attrs)}>${children}</p>`;
    case 'heading': {
      const rawLevel = typeof attrs?.level === 'number' ? attrs.level : Number(attrs?.level);
      const level = Number.isFinite(rawLevel)
        ? Math.min(4, Math.max(2, Math.trunc(rawLevel === 1 ? 2 : rawLevel)))
        : 2;
      return `<h${level}${buildTextAlignAttr(attrs)}>${children}</h${level}>`;
    }
    case 'bulletList':
      return `<ul>${children}</ul>`;
    case 'orderedList':
      return `<ol>${children}</ol>`;
    case 'listItem':
      return `<li>${children}</li>`;
    case 'blockquote':
      return `<blockquote>${children}</blockquote>`;
    case 'codeBlock': {
      const rawCode = Array.isArray(node.content)
        ? node.content
            .filter(
              (child): child is Record<string, unknown> => Boolean(child && typeof child === 'object')
            )
            .map((child) => extractNodeRawText(child, depth + 1))
            .join('')
        : '';
      return `<pre><code>${escapeHtml(rawCode)}</code></pre>`;
    }
    case 'hardBreak':
      return '<br />';
    case 'horizontalRule':
      return '<hr />';
    case 'image': {
      const src = typeof attrs?.src === 'string' ? attrs.src.trim() : '';
      if (!src || !isSafeHttpUrl(src)) {
        return '';
      }
      const alt = typeof attrs?.alt === 'string' ? attrs.alt : '';
      const width =
        typeof attrs?.width === 'number' && Number.isFinite(attrs.width) && attrs.width > 0
          ? ` width="${Math.trunc(attrs.width)}"`
          : '';
      const height =
        typeof attrs?.height === 'number' && Number.isFinite(attrs.height) && attrs.height > 0
          ? ` height="${Math.trunc(attrs.height)}"`
          : '';
      return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"${width}${height} />`;
    }
    case 'youtube': {
      const rawSrc = typeof attrs?.src === 'string' ? attrs.src : '';
      const embedUrl = resolveYoutubeEmbedUrl(rawSrc);
      if (!embedUrl) {
        return '';
      }
      const rawWidth = Number(attrs?.width);
      const rawHeight = Number(attrs?.height);
      const width = Number.isFinite(rawWidth) && rawWidth > 0 ? Math.trunc(rawWidth) : 640;
      const height = Number.isFinite(rawHeight) && rawHeight > 0 ? Math.trunc(rawHeight) : 360;
      return `<div data-youtube-video><iframe src="${escapeHtml(embedUrl)}" width="${width}" height="${height}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen="true" frameborder="0"></iframe></div>`;
    }
    default:
      return children;
  }
}

/**
 * Convertit un document ProseMirror Tiptap validé en fragment HTML pur sans dépendance DOM.
 */
export function renderTiptapDocToHtml(doc: TiptapDoc): string {
  return renderTiptapNode(doc as Record<string, unknown>, 0);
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
  const rawHtml = renderTiptapDocToHtml(parsedDoc);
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
