import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { Bookmark } from 'lucide-react';
import { getCurrentUserProfile } from '@/lib/auth/roles';
import { listMyBookmarkedArticles } from '@/app/actions/article-engagement-actions';
import SavedArticlesClient from '@/components/articles/SavedArticlesClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Mes Favoris',
  description: 'Vos articles enregistrés sur Ayibuzz Media.',
};

/**
 * Page protégée listant les articles favoris du lecteur connecté (/saved).
 */
export default async function SavedArticlesPage() {
  const profile = await getCurrentUserProfile();
  if (!profile) {
    redirect('/auth/login?redirect=/saved');
  }

  const res = await listMyBookmarkedArticles();

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] py-12 px-6">
      <div className="max-w-[1200px] mx-auto flex flex-col gap-8">
        <header className="pb-6 border-b-[1.5px] border-[#0F172A]">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#0F172A] bg-[#E0E7FF] text-[#0E1AD4] text-xs font-mono font-bold uppercase tracking-wider mb-3">
            <Bookmark size={13} /> Bibliothèque personnelle
          </span>
          <h1 className="font-heading text-3xl md:text-4xl font-bold text-[#0F172A]">
            Mes Articles Favoris
          </h1>
        </header>

        {!res.success ? (
          <div className="p-5 rounded-2xl border border-red-400 bg-red-50 text-sm font-bold text-red-800">
            {res.error || 'Impossible de charger vos favoris.'}
          </div>
        ) : (
          <SavedArticlesClient initialArticles={res.data || []} />
        )}
      </div>
    </div>
  );
}
