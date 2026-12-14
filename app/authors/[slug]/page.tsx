import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowLeft, ChevronLeft, ChevronRight, FileText, Globe } from 'lucide-react';
import ArticleCard from '@/components/articles/ArticleCard';
import { getPublicAuthorWithArticles } from '@/lib/articles/queries';
import { isSafeHttpUrl } from '@/lib/articles/content';

export const dynamic = 'force-dynamic';

/**
 * Génère les métadonnées SEO publiques de la page auteur (/authors/[slug]).
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const result = await getPublicAuthorWithArticles(slug, 1, 9);

  if (!result) {
    return { title: 'Auteur introuvable' };
  }

  const description =
    result.author.bio ||
    `Découvrez les articles publiés par ${result.author.fullName} sur Ayibuzz Media.`;
  const ogAvatar =
    result.author.avatarUrl && isSafeHttpUrl(result.author.avatarUrl)
      ? result.author.avatarUrl
      : '/images/og-image.jpg';

  return {
    title: result.author.fullName,
    description,
    alternates: { canonical: `/authors/${result.author.slug}` },
    openGraph: {
      title: `${result.author.fullName} | Ayibuzz Media`,
      description,
      type: 'profile',
      images: [
        {
          url: ogAvatar,
          width: 800,
          height: 800,
          alt: result.author.fullName,
        },
      ],
    },
  };
}

/**
 * Page publique d'un auteur (/authors/[slug]) affichant sa bio et ses articles publiés.
 */
export default async function AuthorProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { slug } = await params;
  const rawSearch = await searchParams;
  const parsedPage = Number.parseInt(rawSearch.page || '1', 10);
  const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  const data = await getPublicAuthorWithArticles(slug, page, 9);
  if (!data) {
    notFound();
  }

  const { author, articles, totalCount, totalPages, currentPage } = data;
  const safeAvatarUrl =
    author.avatarUrl && isSafeHttpUrl(author.avatarUrl) ? author.avatarUrl : null;
  const safeSocialEntries = Object.entries(author.socialLinks || {}).filter(
    ([, url]) => typeof url === 'string' && isSafeHttpUrl(url)
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] py-12 px-6">
      <div className="max-w-[1200px] mx-auto flex flex-col gap-10">
        <Link
          href="/articles"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-[#0E1AD4] no-underline w-fit"
        >
          <ArrowLeft size={14} /> Retour aux articles
        </Link>

        {/* Carte de profil auteur (aucun email exposé) */}
        <header className="bg-white border-[1.5px] border-[#0F172A] rounded-[20px] p-6 md:p-8 shadow-[6px_6px_0px_#0F172A] flex flex-col md:flex-row items-start md:items-center gap-6">
          <div className="w-24 h-24 rounded-2xl border-[1.5px] border-[#0F172A] bg-[#E0E7FF] overflow-hidden flex items-center justify-center font-display font-bold text-4xl text-[#0E1AD4] flex-shrink-0">
            {safeAvatarUrl ? (
              <img
                src={safeAvatarUrl}
                alt={author.fullName}
                className="w-full h-full object-cover"
              />
            ) : (
              author.fullName[0]?.toUpperCase() || 'A'
            )}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-3 mb-2">
              <h1 className="font-heading text-3xl font-bold text-[#0F172A]">{author.fullName}</h1>
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full border border-[#0F172A] bg-[#E0E7FF] text-[#0E1AD4] text-xs font-mono font-bold">
                <FileText size={13} /> {totalCount} article{totalCount > 1 ? 's' : ''}
              </span>
            </div>

            {author.bio && (
              <p className="text-slate-600 text-sm md:text-base leading-relaxed max-w-2xl">
                {author.bio}
              </p>
            )}

            {safeSocialEntries.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-4">
                {safeSocialEntries.map(([network, url]) => (
                  <a
                    key={network}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[8px] border border-[#0F172A] bg-[#F8FAFC] hover:bg-[#E0E7FF] text-xs font-mono font-bold text-[#0F172A] capitalize no-underline"
                  >
                    <Globe size={12} /> {network}
                  </a>
                ))}
              </div>
            )}
          </div>
        </header>

        {/* Grille des articles publiés par l'auteur */}
        {articles.length === 0 ? (
          <div className="bg-white border-[1.5px] border-[#0F172A] rounded-[16px] p-10 text-center text-sm text-slate-600">
            Cet auteur n&apos;a pas encore publié d&apos;article.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {articles.map((article) => (
              <ArticleCard key={article.id} article={article} />
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <nav className="flex items-center justify-center gap-3">
            {currentPage > 1 && (
              <Link
                href={`/authors/${author.slug}?page=${currentPage - 1}`}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-[10px] border-[1.5px] border-[#0F172A] bg-white text-xs font-bold text-[#0F172A] no-underline shadow-[2px_2px_0px_#0F172A]"
              >
                <ChevronLeft size={14} /> Précédent
              </Link>
            )}
            <span className="text-xs font-mono font-bold text-slate-600">
              Page {currentPage} sur {totalPages}
            </span>
            {currentPage < totalPages && (
              <Link
                href={`/authors/${author.slug}?page=${currentPage + 1}`}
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
