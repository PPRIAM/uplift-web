import Link from 'next/link';
import { ArrowRight, Newspaper } from 'lucide-react';
import ArticleCard from '@/components/articles/ArticleCard';
import type { PublicArticleCard } from '@/lib/articles/queries';

interface FeaturedArticlesSectionProps {
  articles: PublicArticleCard[];
}

/**
 * Section "À la une — Articles" affichée sur la page d'accueil.
 * S'efface proprement lorsqu'aucun article n'est encore publié.
 */
export default function FeaturedArticlesSection({ articles }: FeaturedArticlesSectionProps) {
  if (!articles || articles.length === 0) {
    return null;
  }

  return (
    <section className="py-20 px-6 bg-[#F8FAFC] border-t-[1.5px] border-[#0F172A]">
      <div className="max-w-[1200px] mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#0F172A] bg-[#E0E7FF] text-[#0E1AD4] text-xs font-mono font-bold uppercase tracking-wider mb-3">
              <Newspaper size={13} /> Rédaction Ayibuzz
            </span>
            <h2 className="font-heading text-3xl md:text-4xl font-bold tracking-tight text-[#0F172A]">
              À la une — Articles
            </h2>
          </div>

          <Link
            href="/articles"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[12px] border-[1.5px] border-[#0F172A] bg-white hover:bg-[#E0E7FF] text-sm font-bold text-[#0F172A] no-underline shadow-[3px_3px_0px_#0F172A] w-fit"
          >
            Tous les articles <ArrowRight size={16} />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {articles.map((article) => (
            <ArticleCard key={article.id} article={article} />
          ))}
        </div>
      </div>
    </section>
  );
}
