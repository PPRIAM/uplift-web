import { ARTICLE_LANGUAGES, type ArticleLanguage, type ArticleStatus } from './workflow.ts';
import { isSafeHttpUrl, normalizeSlug } from './content.ts';

export interface PublicArticleFilterParams {
  q: string;
  category: string;
  tag: string;
  lang: 'all' | ArticleLanguage;
  page: number;
}

const VALID_LANG_SET = new Set<string>(ARTICLE_LANGUAGES);

function pickFirst(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] || '';
  return value || '';
}

/**
 * Parse et normalise les paramètres de recherche/filtrage de /articles.
 */
export function parseArticleListParams(
  raw: Record<string, string | string[] | undefined>
): PublicArticleFilterParams {
  const q = pickFirst(raw.q).trim().slice(0, 120);
  const category = normalizeSlug(pickFirst(raw.category));
  const tag = normalizeSlug(pickFirst(raw.tag));
  const langCandidate = pickFirst(raw.lang).trim().toLowerCase();
  const lang: 'all' | ArticleLanguage = VALID_LANG_SET.has(langCandidate)
    ? (langCandidate as ArticleLanguage)
    : 'all';

  const parsedPage = Number.parseInt(pickFirst(raw.page), 10);
  const page = Number.isFinite(parsedPage) && parsedPage > 0 ? Math.min(parsedPage, 1000) : 1;

  return { q, category, tag, lang, page };
}

/**
 * Construit une query-string propre pour la pagination et les liens de filtres.
 */
export function buildArticlesQueryString(params: Partial<PublicArticleFilterParams>): string {
  const search = new URLSearchParams();

  if (params.q && params.q.trim()) search.set('q', params.q.trim());
  if (params.category && params.category.trim()) search.set('category', params.category.trim());
  if (params.tag && params.tag.trim()) search.set('tag', params.tag.trim());
  if (params.lang && params.lang !== 'all') search.set('lang', params.lang);
  if (params.page && params.page > 1) search.set('page', String(params.page));

  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

/**
 * Vérifie côté applicatif si un article est publiquement visible à l'instant donné.
 */
export function isArticlePubliclyLive(
  status: ArticleStatus | string,
  publishedAt: string | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (status === 'published') return true;
  if (status === 'scheduled' && publishedAt) {
    const ts = Date.parse(publishedAt);
    return !Number.isNaN(ts) && ts <= nowMs;
  }
  return false;
}

/**
 * Formate une date ISO en français lisible pour les cartes et entêtes d'articles.
 */
export function formatArticleDateFr(isoDate: string | null | undefined): string {
  if (!isoDate) return '';
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return '';

  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'America/Port-au-Prince',
  }).format(new Date(ts));
}

/**
 * Construit les données structurées schema.org/Article pour le SEO.
 */
export function buildArticleJsonLd(input: {
  title: string;
  excerpt: string;
  slug: string;
  coverImageUrl: string | null;
  publishedAt: string | null;
  updatedAt: string;
  language: ArticleLanguage;
  authorName: string;
  authorSlug: string;
}) {
  const baseUrl = 'https://ayibuzz-media.com';
  const articleUrl = `${baseUrl}/articles/${input.slug}`;
  const imageUrl =
    input.coverImageUrl && isSafeHttpUrl(input.coverImageUrl)
      ? input.coverImageUrl
      : `${baseUrl}/images/og-image.jpg`;

  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: input.title,
    description: input.excerpt || input.title,
    image: [imageUrl],
    inLanguage: input.language,
    datePublished: input.publishedAt || input.updatedAt,
    dateModified: input.updatedAt,
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': articleUrl,
    },
    author: {
      '@type': 'Person',
      name: input.authorName,
      url: `${baseUrl}/authors/${input.authorSlug}`,
    },
    publisher: {
      '@type': 'Organization',
      name: 'Ayibuzz Media',
      logo: {
        '@type': 'ImageObject',
        url: `${baseUrl}/logo-ayibuzz.png`,
      },
    },
  };
}

/**
 * Sérialise un objet JSON-LD en neutralisant '<' pour empêcher toute sortie de balise <script>.
 */
export function safeJsonLdStringify(payload: unknown): string {
  return JSON.stringify(payload).replace(/</g, '\\u003c');
}
