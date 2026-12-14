import Link from 'next/link';
import type { Metadata } from 'next';
import { Search, Newspaper, ChevronLeft, ChevronRight, X } from 'lucide-react';
import ArticleCard from '@/components/articles/ArticleCard';
import { listPublicArticles, listPublicCategoriesAndTags } from '@/lib/articles/queries';
import {
  buildArticlesQueryString,
  parseArticleListParams,
} from '@/lib/articles/public-filters';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Articles & Récits',
  description:
    'Explorez les analyses, portraits et actualités culturelles publiés par les créateurs et journalistes d’Ayibuzz Media.',
  openGraph: {
    title: 'Articles & Récits | Ayibuzz Media',
    description:
      'Analyses, portraits et histoires qui façonnent la nouvelle génération haïtienne.',
    images: [{ url: '/images/og-image.jpg', width: 1200, height: 630 }],
    type: 'website',
  },
  alternates: {
    canonical: '/articles',
  },
};

const LANGUAGE_FILTERS = [
  { value: 'all', label: 'Toutes langues' },
  { value: 'fr', label: 'FR' },
  { value: 'ht', label: 'HT (Kreyòl)' },
  { value: 'en', label: 'EN' },
] as const;

/**
 * Page publique du hub éditorial /articles avec recherche, filtres et pagination par URL.
 */
export default async function ArticlesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const rawParams = await searchParams;
  const filters = parseArticleListParams(rawParams);

  const [taxonomy, result] = await Promise.all([
    listPublicCategoriesAndTags(),
    listPublicArticles(filters, 9),
  ]);

  const hasActiveFilters = Boolean(
    filters.q || filters.category || filters.tag || filters.lang !== 'all'
  );
  const showHero = filters.page === 1 && !hasActiveFilters && result.articles.length > 0;
  const heroArticle = showHero ? result.articles[0] : null;
  const gridArticles = showHero ? result.articles.slice(1) : result.articles;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] py-12 px-6">
      <div className="max-w-[1200px] mx-auto flex flex-col gap-10">
        {/* Entête éditoriale */}
        <header className="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-6 pb-8 border-b-[1.5px] border-[#0F172A]">
          <div>
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#E0E7FF] text-[#0E1AD4] border border-[#0F172A] text-xs font-mono font-bold uppercase tracking-wider mb-4">
              <Newspaper size={14} /> Rédaction Ayibuzz
            </span>
            <h1 className="font-heading text-4xl md:text-5xl font-bold tracking-tight text-[#0F172A]">
              Voix, Idées &amp; Récits d&apos;Haïti
            </h1>
            <p className="text-slate-600 text-base md:text-lg mt-3 max-w-2xl font-body">
              Articles de fond, portraits de créateurs et chroniques culturelles par la nouvelle
              génération haïtienne.
            </p>
          </div>

          {/* Barre de recherche plein texte synchronisée par URL */}
          <form action="/articles" method="GET" className="w-full lg:w-[380px] flex gap-2">
            {filters.category && <input type="hidden" name="category" value={filters.category} />}
            {filters.tag && <input type="hidden" name="tag" value={filters.tag} />}
            {filters.lang !== 'all' && <input type="hidden" name="lang" value={filters.lang} />}
            <div className="relative flex-1">
              <Search
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500"
              />
              <input
                type="search"
                name="q"
                defaultValue={filters.q}
                placeholder="Rechercher un article..."
                className="w-full pl-10 pr-4 py-2.5 rounded-[12px] border-[1.5px] border-[#0F172A] bg-white text-sm font-medium focus:outline-none shadow-[3px_3px_0px_#0F172A]"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2.5 rounded-[12px] border-[1.5px] border-[#0F172A] bg-[#0E1AD4] text-white text-xs font-bold cursor-pointer shadow-[3px_3px_0px_#0F172A]"
            >
              Chercher
            </button>
          </form>
        </header>

        {/* Filtres catégories, langues et tags */}
        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Catégories */}
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/articles${buildArticlesQueryString({ ...filters, category: '', page: 1 })}`}
                className={`px-3.5 py-1.5 rounded-full border-[1.5px] border-[#0F172A] text-xs font-bold no-underline transition-all ${
                  !filters.category
                    ? 'bg-[#0E1AD4] text-white shadow-[2px_2px_0px_#0F172A]'
                    : 'bg-white text-[#0F172A] hover:bg-slate-100'
                }`}
              >
                Tout voir
              </Link>
              {taxonomy.categories.map((cat) => {
                const isSelected = filters.category === cat.slug;
                return (
                  <Link
                    key={cat.id}
                    href={`/articles${buildArticlesQueryString({
                      ...filters,
                      category: isSelected ? '' : cat.slug,
                      page: 1,
                    })}`}
                    className={`px-3.5 py-1.5 rounded-full border-[1.5px] border-[#0F172A] text-xs font-bold no-underline transition-all ${
                      isSelected
                        ? 'text-white shadow-[2px_2px_0px_#0F172A]'
                        : 'bg-white text-[#0F172A] hover:bg-slate-100'
                    }`}
                    style={isSelected ? { backgroundColor: cat.color || '#0E1AD4' } : undefined}
                  >
                    {cat.name}
                  </Link>
                );
              })}
            </div>

            {/* Langues */}
            <div className="flex flex-wrap items-center gap-1.5">
              {LANGUAGE_FILTERS.map((langOption) => {
                const active = filters.lang === langOption.value;
                return (
                  <Link
                    key={langOption.value}
                    href={`/articles${buildArticlesQueryString({
                      ...filters,
                      lang: langOption.value,
                      page: 1,
                    })}`}
                    className={`px-3 py-1 rounded-[8px] border border-[#0F172A] text-xs font-mono font-bold no-underline ${
                      active ? 'bg-[#0F172A] text-white' : 'bg-white text-[#0F172A]'
                    }`}
                  >
                    {langOption.label}
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Mots-clés */}
          {(taxonomy.tags.length > 0 || hasActiveFilters) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {taxonomy.tags.slice(0, 14).map((tag) => {
                const isSelected = filters.tag === tag.slug;
                return (
                  <Link
                    key={tag.id}
                    href={`/articles${buildArticlesQueryString({
                      ...filters,
                      tag: isSelected ? '' : tag.slug,
                      page: 1,
                    })}`}
                    className={`px-2.5 py-1 rounded-full border border-[#0F172A] text-[11px] font-mono font-semibold no-underline ${
                      isSelected
                        ? 'bg-[#E0E7FF] text-[#0E1AD4] font-bold'
                        : 'bg-white/80 text-slate-600 hover:text-[#0F172A]'
                    }`}
                  >
                    #{tag.name}
                  </Link>
                );
              })}

              {hasActiveFilters && (
                <Link
                  href="/articles"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-red-400 bg-red-50 text-red-700 text-[11px] font-bold no-underline ml-2"
                >
                  <X size={12} /> Réinitialiser
                </Link>
              )}
            </div>
          )}
        </section>

        {/* Article principal (Unfiltered Page 1) */}
        {heroArticle && <ArticleCard article={heroArticle} featuredHero />}

        {/* Grille d'articles */}
        {result.articles.length === 0 ? (
          <div className="bg-white border-[1.5px] border-[#0F172A] rounded-[20px] p-12 text-center shadow-[4px_4px_0px_#0F172A]">
            <Newspaper size={36} className="mx-auto text-slate-400 mb-3" />
            <h2 className="font-heading font-bold text-xl text-[#0F172A]">
              Aucun article trouvé
            </h2>
            <p className="text-sm text-slate-600 mt-2">
              {hasActiveFilters
                ? 'Essayez de modifier vos filtres ou votre recherche.'
                : 'Les premiers articles publiés par la rédaction apparaîtront très bientôt ici.'}
            </p>
            {hasActiveFilters && (
              <Link
                href="/articles"
                className="inline-block mt-4 px-5 py-2.5 rounded-[10px] border-[1.5px] border-[#0F172A] bg-[#0E1AD4] text-white text-xs font-bold no-underline"
              >
                Voir tous les articles
              </Link>
            )}
          </div>
        ) : (
          gridArticles.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {gridArticles.map((article) => (
                <ArticleCard key={article.id} article={article} />
              ))}
            </div>
          )
        )}

        {/* Pagination */}
        {result.totalPages > 1 && (
          <nav
            aria-label="Pagination des articles"
            className="flex items-center justify-center gap-3 pt-4"
          >
            {result.currentPage > 1 && (
              <Link
                href={`/articles${buildArticlesQueryString({
                  ...filters,
                  page: result.currentPage - 1,
                })}`}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-[10px] border-[1.5px] border-[#0F172A] bg-white text-xs font-bold text-[#0F172A] no-underline shadow-[2px_2px_0px_#0F172A]"
              >
                <ChevronLeft size={14} /> Précédent
              </Link>
            )}
            <span className="text-xs font-mono font-bold text-slate-600 px-3">
              Page {result.currentPage} sur {result.totalPages}
            </span>
            {result.currentPage < result.totalPages && (
              <Link
                href={`/articles${buildArticlesQueryString({
                  ...filters,
                  page: result.currentPage + 1,
                })}`}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-[10px] border-[1.5px] border-[#0F172A] bg-white text-xs font-bold text-[#0F172A] no-underline shadow-[2px_2px_0px_#0F172A]"
              >
                Suivant <ChevronRight size={14} />
              </Link>
            )}
          </nav>
        )}
      </div>
    </div>
  );
}
