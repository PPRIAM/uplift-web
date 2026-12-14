import { createPublicClient } from '@/utils/supabase/public';
import type { ArticleLanguage } from '@/lib/articles/workflow';
import {
  isArticlePubliclyLive,
  type PublicArticleFilterParams,
} from '@/lib/articles/public-filters';

export interface PublicAuthor {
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
  role: string;
}

export interface PublicCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  color: string;
}

export interface PublicTag {
  id: string;
  name: string;
  slug: string;
}

export interface PublicArticleCard {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  coverImageUrl: string | null;
  coverImageAlt: string | null;
  language: ArticleLanguage;
  readingTimeMinutes: number;
  isFeatured: boolean;
  publishedAt: string | null;
  updatedAt: string;
  likesCount: number;
  commentsCount: number;
  category: PublicCategory | null;
  author: PublicAuthor;
  tags: PublicTag[];
}

export interface PublicArticleDetail extends PublicArticleCard {
  contentHtml: string;
  seoTitle: string | null;
  seoDescription: string | null;
}

const DEFAULT_PAGE_SIZE = 9;

function buildLiveFilter(nowIso: string): string {
  return `status.eq.published,and(status.eq.scheduled,published_at.lte.${nowIso})`;
}

// Hydrate les auteurs depuis la vue publique sécurisée (sans jamais exposer d'email)
async function hydratePublicAuthors(authorIds: string[]): Promise<Map<string, PublicAuthor>> {
  const map = new Map<string, PublicAuthor>();
  const uniqueIds = Array.from(new Set(authorIds.filter(Boolean)));
  if (uniqueIds.length === 0) return map;

  const supabase = createPublicClient();
  const { data, error } = await supabase
    .from('public_author_profiles')
    .select('id, full_name, slug, bio, avatar_url, social_links, role')
    .in('id', uniqueIds);

  if (error) {
    console.error('[PublicArticles] Erreur hydratation public_author_profiles:', error);
    return map;
  }

  for (const row of data || []) {
    map.set(row.id, {
      id: row.id,
      fullName: row.full_name,
      slug: row.slug,
      bio: row.bio || '',
      avatarUrl: row.avatar_url,
      socialLinks: (row.social_links || {}) as PublicAuthor['socialLinks'],
      role: row.role,
    });
  }

  return map;
}

function mapRawArticleRow(
  row: Record<string, unknown>,
  authorsMap: Map<string, PublicAuthor>
): PublicArticleCard {
  const rawCategory = Array.isArray(row.category) ? row.category[0] : row.category;
  const category = rawCategory
    ? ({
        id: (rawCategory as Record<string, unknown>).id as string,
        name: (rawCategory as Record<string, unknown>).name as string,
        slug: (rawCategory as Record<string, unknown>).slug as string,
        description: ((rawCategory as Record<string, unknown>).description as string | null) ?? null,
        color: ((rawCategory as Record<string, unknown>).color as string) || '#0E1AD4',
      } satisfies PublicCategory)
    : null;

  const rawTagMaps = Array.isArray(row.tags) ? row.tags : [];
  const tags: PublicTag[] = rawTagMaps
    .map((entry) => {
      const tagObj = Array.isArray((entry as Record<string, unknown>).tag)
        ? ((entry as Record<string, unknown>).tag as unknown[])[0]
        : (entry as Record<string, unknown>).tag;
      if (!tagObj) return null;
      const t = tagObj as Record<string, unknown>;
      return {
        id: t.id as string,
        name: t.name as string,
        slug: t.slug as string,
      };
    })
    .filter((t): t is PublicTag => t !== null);

  const authorId = String(row.author_id || '');
  const author: PublicAuthor = authorsMap.get(authorId) || {
    id: authorId,
    fullName: 'Rédaction Ayibuzz',
    slug: 'ayibuzz-media',
    bio: '',
    avatarUrl: null,
    socialLinks: {},
    role: 'author',
  };

  return {
    id: String(row.id),
    title: String(row.title),
    slug: String(row.slug),
    excerpt: String(row.excerpt || ''),
    coverImageUrl: (row.cover_image_url as string | null) ?? null,
    coverImageAlt: (row.cover_image_alt as string | null) ?? null,
    language: ((row.language as ArticleLanguage) || 'fr'),
    readingTimeMinutes: Number(row.reading_time_minutes || 1),
    isFeatured: Boolean(row.is_featured),
    publishedAt: (row.published_at as string | null) ?? null,
    updatedAt: String(row.updated_at || row.created_at || new Date().toISOString()),
    likesCount: Number(row.likes_count || 0),
    commentsCount: Number(row.comments_count || 0),
    category,
    author,
    tags,
  };
}

/**
 * Liste les catégories et mots-clés disponibles pour le filtrage public.
 */
export async function listPublicCategoriesAndTags(): Promise<{
  categories: PublicCategory[];
  tags: PublicTag[];
}> {
  const supabase = createPublicClient();
  const [catRes, tagRes] = await Promise.all([
    supabase
      .from('article_categories')
      .select('id, name, slug, description, color')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true }),
    supabase.from('article_tags').select('id, name, slug').order('name', { ascending: true }),
  ]);

  if (catRes.error) {
    console.error('[PublicArticles] Erreur lecture catégories:', catRes.error);
  }
  if (tagRes.error) {
    console.error('[PublicArticles] Erreur lecture tags:', tagRes.error);
  }

  return {
    categories: (catRes.data || []) as PublicCategory[],
    tags: (tagRes.data || []) as PublicTag[],
  };
}

/**
 * Liste paginée des articles publics avec recherche plein texte, catégorie, mot-clé et langue.
 */
export async function listPublicArticles(
  params: PublicArticleFilterParams,
  pageSize: number = DEFAULT_PAGE_SIZE
): Promise<{
  articles: PublicArticleCard[];
  totalCount: number;
  totalPages: number;
  currentPage: number;
}> {
  const supabase = createPublicClient();
  const nowIso = new Date().toISOString();

  // Résout l'ID de catégorie si un slug de catégorie est filtré
  let categoryIdFilter: string | null = null;
  if (params.category) {
    const { data: cat } = await supabase
      .from('article_categories')
      .select('id')
      .eq('slug', params.category)
      .maybeSingle();
    if (!cat) {
      return { articles: [], totalCount: 0, totalPages: 1, currentPage: 1 };
    }
    categoryIdFilter = cat.id;
  }

  // Résout les IDs d'articles associés si un mot-clé est filtré
  let tagArticleIdsFilter: string[] | null = null;
  if (params.tag) {
    const { data: tag } = await supabase
      .from('article_tags')
      .select('id')
      .eq('slug', params.tag)
      .maybeSingle();

    if (!tag) {
      return { articles: [], totalCount: 0, totalPages: 1, currentPage: 1 };
    }

    const { data: tagLinks } = await supabase
      .from('article_tag_map')
      .select('article_id')
      .eq('tag_id', tag.id);

    tagArticleIdsFilter = (tagLinks || []).map((row) => row.article_id);
    if (tagArticleIdsFilter.length === 0) {
      return { articles: [], totalCount: 0, totalPages: 1, currentPage: 1 };
    }
  }

  const from = (params.page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from('articles')
    .select(
      'id, author_id, title, slug, excerpt, cover_image_url, cover_image_alt, language, reading_time_minutes, is_featured, status, published_at, updated_at, created_at, likes_count, comments_count, category:article_categories(id, name, slug, description, color), tags:article_tag_map(tag:article_tags(id, name, slug))',
      { count: 'exact' }
    )
    .or(buildLiveFilter(nowIso));

  if (categoryIdFilter) {
    query = query.eq('category_id', categoryIdFilter);
  }
  if (tagArticleIdsFilter) {
    query = query.in('id', tagArticleIdsFilter);
  }
  if (params.lang !== 'all') {
    query = query.eq('language', params.lang);
  }
  if (params.q) {
    query = query.textSearch('search_vector', params.q, {
      type: 'websearch',
      config: 'simple',
    });
  }

  const { data, count, error } = await query
    .order('is_featured', { ascending: false })
    .order('published_at', { ascending: false })
    .range(from, to);

  if (error) {
    console.error('[PublicArticles] Erreur listPublicArticles:', error);
    return { articles: [], totalCount: 0, totalPages: 1, currentPage: 1 };
  }

  const rows = (data || []).filter((r) =>
    isArticlePubliclyLive(String(r.status), r.published_at as string | null)
  );
  const authorsMap = await hydratePublicAuthors(rows.map((r) => String(r.author_id)));
  const totalCount = count || 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  return {
    articles: rows.map((r) => mapRawArticleRow(r as Record<string, unknown>, authorsMap)),
    totalCount,
    totalPages,
    currentPage: Math.min(params.page, totalPages),
  };
}

/**
 * Retourne jusqu'à `limit` articles mis à la une (avec repli sur les plus récents publiés).
 */
export async function getFeaturedArticlesForHome(limit: number = 3): Promise<PublicArticleCard[]> {
  const supabase = createPublicClient();
  const nowIso = new Date().toISOString();

  const { data, error } = await supabase
    .from('articles')
    .select(
      'id, author_id, title, slug, excerpt, cover_image_url, cover_image_alt, language, reading_time_minutes, is_featured, status, published_at, updated_at, created_at, likes_count, comments_count, category:article_categories(id, name, slug, description, color), tags:article_tag_map(tag:article_tags(id, name, slug))'
    )
    .or(buildLiveFilter(nowIso))
    .order('is_featured', { ascending: false })
    .order('published_at', { ascending: false })
    .limit(limit);

  if (error) {
    console.error('[PublicArticles] Erreur getFeaturedArticlesForHome:', error);
    return [];
  }

  const rows = (data || []).filter((r) =>
    isArticlePubliclyLive(String(r.status), r.published_at as string | null)
  );
  const authorsMap = await hydratePublicAuthors(rows.map((r) => String(r.author_id)));
  return rows.map((r) => mapRawArticleRow(r as Record<string, unknown>, authorsMap));
}

/**
 * Récupère un article public complet par son slug (retourne null si absent ou programmé dans le futur).
 */
export async function getPublicArticleBySlug(slug: string): Promise<PublicArticleDetail | null> {
  const supabase = createPublicClient();
  const nowIso = new Date().toISOString();

  const { data, error } = await supabase
    .from('articles')
    .select(
      'id, author_id, title, slug, excerpt, cover_image_url, cover_image_alt, content_html, language, reading_time_minutes, is_featured, status, published_at, updated_at, created_at, seo_title, seo_description, likes_count, comments_count, category:article_categories(id, name, slug, description, color), tags:article_tag_map(tag:article_tags(id, name, slug))'
    )
    .eq('slug', slug)
    .or(buildLiveFilter(nowIso))
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  if (!isArticlePubliclyLive(String(data.status), data.published_at as string | null)) {
    return null;
  }

  const authorsMap = await hydratePublicAuthors([String(data.author_id)]);
  const card = mapRawArticleRow(data as Record<string, unknown>, authorsMap);

  return {
    ...card,
    contentHtml: String(data.content_html || ''),
    seoTitle: (data.seo_title as string | null) ?? null,
    seoDescription: (data.seo_description as string | null) ?? null,
  };
}

/**
 * Retourne jusqu'à `limit` articles publiés similaires (même catégorie en priorité).
 */
export async function getRelatedArticles(
  articleId: string,
  categoryId: string | null,
  limit: number = 3
): Promise<PublicArticleCard[]> {
  const supabase = createPublicClient();
  const nowIso = new Date().toISOString();

  let query = supabase
    .from('articles')
    .select(
      'id, author_id, title, slug, excerpt, cover_image_url, cover_image_alt, language, reading_time_minutes, is_featured, status, published_at, updated_at, created_at, likes_count, comments_count, category:article_categories(id, name, slug, description, color), tags:article_tag_map(tag:article_tags(id, name, slug))'
    )
    .or(buildLiveFilter(nowIso))
    .neq('id', articleId);

  if (categoryId) {
    query = query.eq('category_id', categoryId);
  }

  const { data } = await query.order('published_at', { ascending: false }).limit(limit);
  const rows = (data || []).filter((r) =>
    isArticlePubliclyLive(String(r.status), r.published_at as string | null)
  );

  const authorsMap = await hydratePublicAuthors(rows.map((r) => String(r.author_id)));
  return rows.map((r) => mapRawArticleRow(r as Record<string, unknown>, authorsMap));
}

/**
 * Charge le profil public d'un auteur et ses articles publiés paginés pour /authors/[slug].
 */
export async function getPublicAuthorWithArticles(
  authorSlug: string,
  page: number = 1,
  pageSize: number = DEFAULT_PAGE_SIZE
): Promise<{
  author: PublicAuthor;
  articles: PublicArticleCard[];
  totalCount: number;
  totalPages: number;
  currentPage: number;
} | null> {
  const supabase = createPublicClient();

  const { data: authorRow, error: authorError } = await supabase
    .from('public_author_profiles')
    .select('id, full_name, slug, bio, avatar_url, social_links, role')
    .eq('slug', authorSlug)
    .maybeSingle();

  if (authorError || !authorRow) {
    return null;
  }

  const author: PublicAuthor = {
    id: authorRow.id,
    fullName: authorRow.full_name,
    slug: authorRow.slug,
    bio: authorRow.bio || '',
    avatarUrl: authorRow.avatar_url,
    socialLinks: (authorRow.social_links || {}) as PublicAuthor['socialLinks'],
    role: authorRow.role,
  };

  const nowIso = new Date().toISOString();
  const safePage = Math.max(1, page);
  const from = (safePage - 1) * pageSize;
  const to = from + pageSize - 1;

  const { data, count } = await supabase
    .from('articles')
    .select(
      'id, author_id, title, slug, excerpt, cover_image_url, cover_image_alt, language, reading_time_minutes, is_featured, status, published_at, updated_at, created_at, likes_count, comments_count, category:article_categories(id, name, slug, description, color), tags:article_tag_map(tag:article_tags(id, name, slug))',
      { count: 'exact' }
    )
    .eq('author_id', author.id)
    .or(buildLiveFilter(nowIso))
    .order('published_at', { ascending: false })
    .range(from, to);

  const rows = (data || []).filter((r) =>
    isArticlePubliclyLive(String(r.status), r.published_at as string | null)
  );
  const authorsMap = new Map<string, PublicAuthor>([[author.id, author]]);
  const totalCount = count || 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  return {
    author,
    articles: rows.map((r) => mapRawArticleRow(r as Record<string, unknown>, authorsMap)),
    totalCount,
    totalPages,
    currentPage: Math.min(safePage, totalPages),
  };
}

/**
 * Liste les slugs et dates de mise à jour des articles publiés et auteurs actifs pour sitemap.ts.
 */
export async function listSitemapArticlesAndAuthors(): Promise<{
  articles: Array<{ slug: string; lastModified: Date }>;
  authors: Array<{ slug: string; lastModified: Date }>;
}> {
  const supabase = createPublicClient();
  const nowIso = new Date().toISOString();

  const { data: articleRows } = await supabase
    .from('articles')
    .select('slug, author_id, status, published_at, updated_at')
    .or(buildLiveFilter(nowIso))
    .order('published_at', { ascending: false })
    .limit(500);

  const liveRows = (articleRows || []).filter((r) =>
    isArticlePubliclyLive(String(r.status), r.published_at as string | null)
  );

  const authorLatestMap = new Map<string, Date>();
  const articles = liveRows.map((row) => {
    const modDate = new Date(String(row.updated_at || row.published_at || nowIso));
    const prev = authorLatestMap.get(String(row.author_id));
    if (!prev || modDate > prev) {
      authorLatestMap.set(String(row.author_id), modDate);
    }
    return {
      slug: String(row.slug),
      lastModified: modDate,
    };
  });

  const authorsMap = await hydratePublicAuthors(Array.from(authorLatestMap.keys()));
  const authors = Array.from(authorsMap.values()).map((author) => ({
    slug: author.slug,
    lastModified: authorLatestMap.get(author.id) || new Date(),
  }));

  return { articles, authors };
}
