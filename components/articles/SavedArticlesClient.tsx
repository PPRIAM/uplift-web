'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Bookmark, Trash2 } from 'lucide-react';
import ArticleCard from '@/components/articles/ArticleCard';
import { toggleArticleBookmark } from '@/app/actions/article-engagement-actions';
import type { PublicArticleCard } from '@/lib/articles/queries';

interface SavedArticlesClientProps {
  initialArticles: PublicArticleCard[];
}

/**
 * Grille interactive des articles favoris avec retrait optimiste.
 */
export default function SavedArticlesClient({ initialArticles }: SavedArticlesClientProps) {
  const [articles, setArticles] = useState<PublicArticleCard[]>(initialArticles);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRemoveBookmark = async (articleId: string) => {
    if (busyId) return;
    const prev = articles;
    setErrorMsg(null);
    setBusyId(articleId);
    setArticles((list) => list.filter((a) => a.id !== articleId));

    try {
      const res = await toggleArticleBookmark(articleId);
      if (!res.success) {
        setArticles(prev);
        setErrorMsg(res.error || 'Impossible de retirer ce favori.');
      }
    } catch {
      setArticles(prev);
      setErrorMsg('Erreur réseau.');
    } finally {
      setBusyId(null);
    }
  };

  if (articles.length === 0) {
    return (
      <div className="bg-white border-[1.5px] border-[#0F172A] rounded-[20px] p-12 text-center shadow-[4px_4px_0px_#0F172A]">
        <Bookmark size={36} className="mx-auto text-slate-400 mb-3" />
        <h2 className="font-heading font-bold text-xl text-[#0F172A]">
          Aucun article sauvegardé
        </h2>
        <p className="text-sm text-slate-600 mt-2">
          Cliquez sur « Sauvegarder » sur un article pour le retrouver ici à tout moment.
        </p>
        <Link
          href="/articles"
          className="inline-block mt-4 px-5 py-2.5 rounded-[10px] border-[1.5px] border-[#0F172A] bg-[#0E1AD4] text-white text-xs font-bold no-underline"
        >
          Explorer les articles
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {errorMsg && (
        <div className="p-3 rounded-xl border border-red-400 bg-red-50 text-xs font-bold text-red-800">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {articles.map((article) => (
          <div key={article.id} className="flex flex-col gap-2">
            <ArticleCard article={article} />
            <button
              type="button"
              disabled={busyId === article.id}
              onClick={() => void handleRemoveBookmark(article.id)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[10px] border border-[#0F172A] bg-white hover:bg-red-50 text-xs font-bold text-red-700 cursor-pointer"
            >
              <Trash2 size={13} /> Retirer des favoris
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
