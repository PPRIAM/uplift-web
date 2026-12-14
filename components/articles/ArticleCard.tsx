import Link from 'next/link';
import { Clock, ArrowUpRight, Sparkles } from 'lucide-react';
import type { PublicArticleCard } from '@/lib/articles/queries';
import { formatArticleDateFr } from '@/lib/articles/public-filters';
import { isSafeHttpUrl } from '@/lib/articles/content';

interface ArticleCardProps {
  article: PublicArticleCard;
  featuredHero?: boolean;
}

const LANG_LABEL: Record<string, string> = {
  fr: 'FR',
  ht: 'HT',
  en: 'EN',
};

/**
 * Carte éditoriale Ayibuzz Media (mode grille standard ou mode "À la une" pleine largeur).
 */
export default function ArticleCard({ article, featuredHero = false }: ArticleCardProps) {
  const dateText = formatArticleDateFr(article.publishedAt || article.updatedAt);
  const safeCoverUrl =
    article.coverImageUrl && isSafeHttpUrl(article.coverImageUrl) ? article.coverImageUrl : null;
  const safeAvatarUrl =
    article.author.avatarUrl && isSafeHttpUrl(article.author.avatarUrl)
      ? article.author.avatarUrl
      : null;

  if (featuredHero) {
    return (
      <article className="group bg-white border-[1.5px] border-[#0F172A] rounded-[20px] overflow-hidden shadow-[6px_6px_0px_#0F172A] grid lg:grid-cols-[1.15fr_1fr] transition-transform duration-200 hover:-translate-x-0.5 hover:-translate-y-0.5">
        <Link
          href={`/articles/${article.slug}`}
          className="block relative min-h-[260px] lg:min-h-[380px] bg-[#0F172A] overflow-hidden"
        >
          {safeCoverUrl ? (
            <img
              src={safeCoverUrl}
              alt={article.coverImageAlt || article.title}
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#0E1AD4] to-[#0F172A] p-8 text-white font-display font-extrabold text-3xl text-center">
              Ayibuzz Média
            </div>
          )}
          <span className="absolute top-4 left-4 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-300 text-[#0F172A] border-[1.5px] border-[#0F172A] text-xs font-extrabold uppercase tracking-wider shadow-[2px_2px_0px_#0F172A]">
            <Sparkles size={13} /> À la une
          </span>
        </Link>

        <div className="p-6 md:p-8 flex flex-col justify-between gap-6">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-4">
              {article.category && (
                <Link
                  href={`/articles?category=${article.category.slug}`}
                  className="px-3 py-1 rounded-full border border-[#0F172A] text-xs font-bold no-underline text-white"
                  style={{ backgroundColor: article.category.color || '#0E1AD4' }}
                >
                  {article.category.name}
                </Link>
              )}
              <span className="px-2.5 py-0.5 rounded-full border border-[#0F172A] bg-[#F8FAFC] text-[11px] font-mono font-bold text-[#0F172A]">
                {LANG_LABEL[article.language] || 'FR'}
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-slate-500">
                <Clock size={13} /> {article.readingTimeMinutes} min de lecture
              </span>
            </div>

            <Link href={`/articles/${article.slug}`} className="no-underline text-[#0F172A]">
              <h2 className="font-heading font-bold text-2xl md:text-3xl leading-tight mb-3 group-hover:text-[#0E1AD4] transition-colors">
                {article.title}
              </h2>
            </Link>

            {article.excerpt && (
              <p className="text-slate-600 text-sm md:text-base leading-relaxed line-clamp-3 font-body">
                {article.excerpt}
              </p>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-4">
            <Link
              href={`/authors/${article.author.slug}`}
              className="flex items-center gap-3 no-underline text-[#0F172A] hover:text-[#0E1AD4]"
            >
              <div className="w-10 h-10 rounded-full border-[1.5px] border-[#0F172A] bg-[#E0E7FF] overflow-hidden flex items-center justify-center font-bold text-sm text-[#0E1AD4]">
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
                <p className="text-sm font-bold leading-tight">{article.author.fullName}</p>
                {dateText && <p className="text-xs text-slate-500 font-mono">{dateText}</p>}
              </div>
            </Link>

            <Link
              href={`/articles/${article.slug}`}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[10px] border-[1.5px] border-[#0F172A] bg-[#0E1AD4] text-white text-xs font-bold no-underline shadow-[2px_2px_0px_#0F172A]"
            >
              Lire <ArrowUpRight size={14} />
            </Link>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="group bg-white border-[1.5px] border-[#0F172A] rounded-[16px] overflow-hidden shadow-[4px_4px_0px_#0F172A] flex flex-col justify-between transition-all duration-200 hover:-translate-x-0.5 hover:-translate-y-0.5">
      <div>
        <Link
          href={`/articles/${article.slug}`}
          className="block h-48 bg-[#0F172A] overflow-hidden border-b-[1.5px] border-[#0F172A]"
        >
          {safeCoverUrl ? (
            <img
              src={safeCoverUrl}
              alt={article.coverImageAlt || article.title}
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#0E1AD4] to-[#0F172A] text-white font-display font-bold text-lg px-4 text-center">
              Ayibuzz Média
            </div>
          )}
        </Link>

        <div className="p-5">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            {article.category && (
              <Link
                href={`/articles?category=${article.category.slug}`}
                className="px-2.5 py-0.5 rounded-full border border-[#0F172A] text-[11px] font-bold no-underline text-white"
                style={{ backgroundColor: article.category.color || '#0E1AD4' }}
              >
                {article.category.name}
              </Link>
            )}
            <span className="px-2 py-0.5 rounded-full border border-[#0F172A] bg-[#F8FAFC] text-[10px] font-mono font-bold text-[#0F172A]">
              {LANG_LABEL[article.language] || 'FR'}
            </span>
            <span className="text-[11px] font-mono text-slate-500 flex items-center gap-1 ml-auto">
              <Clock size={12} /> {article.readingTimeMinutes} min
            </span>
          </div>

          <Link href={`/articles/${article.slug}`} className="no-underline text-[#0F172A]">
            <h3 className="font-heading font-bold text-lg leading-snug mb-2 group-hover:text-[#0E1AD4] transition-colors line-clamp-2">
              {article.title}
            </h3>
          </Link>

          {article.excerpt && (
            <p className="text-slate-600 text-sm leading-relaxed line-clamp-3 font-body">
              {article.excerpt}
            </p>
          )}
        </div>
      </div>

      <div className="px-5 py-3.5 border-t border-slate-200 bg-[#F8FAFC]/70 flex items-center justify-between gap-3">
        <Link
          href={`/authors/${article.author.slug}`}
          className="flex items-center gap-2.5 min-w-0 no-underline text-[#0F172A] hover:text-[#0E1AD4]"
        >
          <div className="w-8 h-8 rounded-full border border-[#0F172A] bg-[#E0E7FF] overflow-hidden flex items-center justify-center font-bold text-xs text-[#0E1AD4] flex-shrink-0">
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
          <div className="min-w-0">
            <p className="text-xs font-bold truncate">{article.author.fullName}</p>
            {dateText && <p className="text-[11px] text-slate-500 font-mono truncate">{dateText}</p>}
          </div>
        </Link>

        <Link
          href={`/articles/${article.slug}`}
          className="text-xs font-bold text-[#0E1AD4] hover:underline no-underline flex items-center gap-1 flex-shrink-0"
        >
          Lire <ArrowUpRight size={13} />
        </Link>
      </div>
    </article>
  );
}
