import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowLeft, Clock, Calendar } from 'lucide-react';
import ArticleCard from '@/components/articles/ArticleCard';
import ArticleShareBar from '@/components/articles/ArticleShareBar';
import ArticleEngagementBar from '@/components/articles/ArticleEngagementBar';
import ArticleCommentsSection from '@/components/articles/ArticleCommentsSection';
import { getPublicArticleBySlug, getRelatedArticles } from '@/lib/articles/queries';
import { getReaderArticleEngagementState } from '@/app/actions/article-engagement-actions';
import { listPublicArticleComments } from '@/app/actions/article-comment-actions';
import { getCurrentUserProfile } from '@/lib/auth/roles';
import {
  buildArticleJsonLd,
  formatArticleDateFr,
  safeJsonLdStringify,
} from '@/lib/articles/public-filters';
import { isSafeHttpUrl } from '@/lib/articles/content';

export const dynamic = 'force-dynamic';

/**
 * Génère les métadonnées OpenGraph, Twitter et canoniques pour chaque article public.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const article = await getPublicArticleBySlug(slug);

  if (!article) {
    return {
      title: 'Article introuvable',
    };
  }

  const title = article.seoTitle || article.title;
  const description = article.seoDescription || article.excerpt || article.title;
  const ogImage =
    article.coverImageUrl && isSafeHttpUrl(article.coverImageUrl)
      ? article.coverImageUrl
      : '/images/og-image.jpg';

  return {
    title,
    description,
    authors: [{ name: article.author.fullName }],
    alternates: {
      canonical: `/articles/${article.slug}`,
    },
    openGraph: {
      title,
      description,
      type: 'article',
      publishedTime: article.publishedAt || article.updatedAt,
      modifiedTime: article.updatedAt,
      authors: [article.author.fullName],
      url: `https://ayibuzz-media.com/articles/${article.slug}`,
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          alt: article.coverImageAlt || article.title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImage],
    },
  };
}

/**
 * Page de lecture publique d'un article (/articles/[slug]).
 * Retourne 404 si l'article est inexistant ou programmé dans le futur.
 */
export default async function ArticleDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const article = await getPublicArticleBySlug(slug);

  if (!article) {
    notFound();
  }

  const [related, engagement, initialComments, currentUser] = await Promise.all([
    getRelatedArticles(article.id, article.category?.id || null, 3),
    getReaderArticleEngagementState(article.id),
    listPublicArticleComments(article.id),
    getCurrentUserProfile(),
  ]);
  const isAuthenticated = Boolean(currentUser);
  const dateText = formatArticleDateFr(article.publishedAt || article.updatedAt);
  const jsonLd = buildArticleJsonLd({
    title: article.title,
    excerpt: article.excerpt,
    slug: article.slug,
    coverImageUrl: article.coverImageUrl,
    publishedAt: article.publishedAt,
    updatedAt: article.updatedAt,
    language: article.language,
    authorName: article.author.fullName,
    authorSlug: article.author.slug,
  });

  const safeCoverUrl =
    article.coverImageUrl && isSafeHttpUrl(article.coverImageUrl) ? article.coverImageUrl : null;
  const safeAvatarUrl =
    article.author.avatarUrl && isSafeHttpUrl(article.author.avatarUrl)
      ? article.author.avatarUrl
      : null;

  const safeSocialEntries = Object.entries(article.author.socialLinks || {}).filter(
    ([, url]) => typeof url === 'string' && isSafeHttpUrl(url)
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] py-10 px-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLdStringify(jsonLd) }}
      />

      <article className="max-w-[760px] mx-auto">
        <Link
          href="/articles"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-[#0E1AD4] no-underline mb-6"
        >
          <ArrowLeft size={14} /> Tous les articles
        </Link>

        {/* Badges & Titre */}
        <header className="mb-8">
          <div className="flex flex-wrap items-center gap-2 mb-4">
            {article.category && (
              <Link
                href={`/articles?category=${article.category.slug}`}
                className="px-3 py-1 rounded-full border border-[#0F172A] text-xs font-bold text-white no-underline"
                style={{ backgroundColor: article.category.color || '#0E1AD4' }}
              >
                {article.category.name}
              </Link>
            )}
            <span className="px-2.5 py-0.5 rounded-full border border-[#0F172A] bg-white text-[11px] font-mono font-bold uppercase">
              {article.language}
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-mono text-slate-600">
              <Clock size={13} /> {article.readingTimeMinutes} min de lecture
            </span>
            {dateText && (
              <span className="inline-flex items-center gap-1 text-xs font-mono text-slate-600">
                <Calendar size={13} /> {dateText}
              </span>
            )}
          </div>

          <h1 className="font-heading text-3xl md:text-5xl font-bold leading-[1.15] text-[#0F172A] mb-4">
            {article.title}
          </h1>

          {article.excerpt && (
            <p className="text-lg md:text-xl text-slate-600 leading-relaxed font-body mb-6">
              {article.excerpt}
            </p>
          )}

          {/* Signature auteur & Partage */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-4 border-y border-slate-200">
            <Link
              href={`/authors/${article.author.slug}`}
              className="flex items-center gap-3 no-underline text-[#0F172A] hover:text-[#0E1AD4]"
            >
              <div className="w-11 h-11 rounded-full border-[1.5px] border-[#0F172A] bg-[#E0E7FF] overflow-hidden flex items-center justify-center font-bold text-sm text-[#0E1AD4]">
                {safeAvatarUrl ? (
                  <img
                    src={safeAvatarUrl}
                    alt={article.author.fullName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  article.author.fullName[0]?.toUpperCase() || 'A'
                )}
              </div>
              <div>
                <p className="text-sm font-bold">{article.author.fullName}</p>
                <p className="text-xs text-slate-500">Voir le profil auteur</p>
              </div>
            </Link>

            <ArticleShareBar title={article.title} slug={article.slug} />
          </div>
        </header>

        {/* Image de couverture */}
        {safeCoverUrl && (
          <figure className="mb-8">
            <img
              src={safeCoverUrl}
              alt={article.coverImageAlt || article.title}
              className="w-full max-h-[460px] object-cover rounded-[18px] border-[1.5px] border-[#0F172A] shadow-[6px_6px_0px_#0F172A]"
            />
            {article.coverImageAlt && (
              <figcaption className="text-xs text-slate-500 font-mono mt-2 text-center">
                {article.coverImageAlt}
              </figcaption>
            )}
          </figure>
        )}

        {/* Corps HTML assaini de l'article */}
        <div
          className="bg-white border-[1.5px] border-[#0F172A] rounded-[20px] p-6 md:p-10 shadow-[4px_4px_0px_#0F172A] prose prose-slate prose-lg max-w-none prose-headings:font-heading prose-headings:text-[#0F172A] prose-a:text-[#0E1AD4]"
          dangerouslySetInnerHTML={{ __html: article.contentHtml }}
        />

        {/* Barre d'interactions J'aime et Favori */}
        <ArticleEngagementBar
          articleId={article.id}
          articleSlug={article.slug}
          initialLikesCount={article.likesCount}
          initialCommentsCount={initialComments.length}
          initialLiked={engagement.liked}
          initialBookmarked={engagement.bookmarked}
          isAuthenticated={isAuthenticated}
        />

        {/* Mots-clés */}
        {article.tags.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-6">
            {article.tags.map((tag) => (
              <Link
                key={tag.id}
                href={`/articles?tag=${tag.slug}`}
                className="px-3 py-1 rounded-full border border-[#0F172A] bg-white text-xs font-mono font-semibold text-[#0F172A] no-underline hover:bg-[#E0E7FF]"
              >
                #{tag.name}
              </Link>
            ))}
          </div>
        )}

        {/* Carte de biographie de l'auteur */}
        <section className="mt-10 bg-white border-[1.5px] border-[#0F172A] rounded-[18px] p-6 shadow-[4px_4px_0px_#0F172A] flex flex-col sm:flex-row items-start gap-5">
          <Link
            href={`/authors/${article.author.slug}`}
            className="w-16 h-16 rounded-2xl border-[1.5px] border-[#0F172A] bg-[#E0E7FF] overflow-hidden flex items-center justify-center font-display font-bold text-2xl text-[#0E1AD4] flex-shrink-0 no-underline"
          >
            {safeAvatarUrl ? (
              <img
                src={safeAvatarUrl}
                alt={article.author.fullName}
                className="w-full h-full object-cover"
              />
            ) : (
              article.author.fullName[0]?.toUpperCase() || 'A'
            )}
          </Link>

          <div className="flex-1 min-w-0">
            <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 font-bold">
              À propos de l&apos;auteur
            </p>
            <Link
              href={`/authors/${article.author.slug}`}
              className="font-heading font-bold text-xl text-[#0F172A] hover:text-[#0E1AD4] no-underline"
            >
              {article.author.fullName}
            </Link>
            {article.author.bio && (
              <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{article.author.bio}</p>
            )}
            <div className="flex flex-wrap items-center gap-3 mt-3">
              <Link
                href={`/authors/${article.author.slug}`}
                className="text-xs font-bold text-[#0E1AD4] hover:underline no-underline"
              >
                Tous ses articles →
              </Link>
              {safeSocialEntries.map(([network, url]) => (
                <a
                  key={network}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-mono font-semibold text-slate-600 hover:text-[#0E1AD4] capitalize no-underline"
                >
                  {network}
                </a>
              ))}
            </div>
          </div>
        </section>

        {/* Commentaires des lecteurs */}
        <ArticleCommentsSection
          articleId={article.id}
          articleSlug={article.slug}
          initialComments={initialComments}
          isAuthenticated={isAuthenticated}
        />
      </article>

      {/* Articles similaires */}
      {related.length > 0 && (
        <section className="max-w-[1200px] mx-auto mt-16 pt-10 border-t-[1.5px] border-[#0F172A]">
          <h2 className="font-heading text-2xl md:text-3xl font-bold text-[#0F172A] mb-6">
            À lire également
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {related.map((item) => (
              <ArticleCard key={item.id} article={item} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
