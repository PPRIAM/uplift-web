import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PenSquare, FileText, UserCircle, ArrowLeft, Shield } from 'lucide-react';
import { getCurrentUserProfile } from '@/lib/auth/roles';

/**
 * Mise en page dédiée au Studio des auteurs (/studio/*).
 * Vérifie côté serveur que l'utilisateur possède le rôle 'author' ou 'admin'.
 */
export default async function StudioLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentUserProfile();

  if (!profile) {
    redirect('/auth/login?redirect=/studio');
  }

  if (profile.role !== 'author' && profile.role !== 'admin') {
    redirect('/unauthorized?reason=studio');
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <header className="bg-[#0F172A] text-white border-b-4 border-black sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 md:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link
              href="/studio"
              className="flex items-center gap-2 font-display font-extrabold text-lg text-white no-underline"
            >
              <span className="px-2.5 py-1 bg-[#0E1AD4] border-2 border-white rounded-lg text-xs font-mono uppercase">
                Studio
              </span>
              <span>Ayibuzz Rédaction</span>
            </Link>

            <nav className="hidden sm:flex items-center gap-2 ml-4">
              <Link
                href="/studio"
                className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-200 hover:bg-white/10 no-underline flex items-center gap-1.5"
              >
                <FileText size={14} /> Mes articles
              </Link>
              <Link
                href="/studio/new"
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#0E1AD4] text-white hover:bg-[#1d2bf0] no-underline flex items-center gap-1.5"
              >
                <PenSquare size={14} /> Nouvel article
              </Link>
              <Link
                href="/studio/profile"
                className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-200 hover:bg-white/10 no-underline flex items-center gap-1.5"
              >
                <UserCircle size={14} /> Profil auteur
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {profile.role === 'admin' && (
              <Link
                href="/admin/articles"
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-black hover:bg-slate-200 no-underline flex items-center gap-1.5"
              >
                <Shield size={14} /> Admin
              </Link>
            )}
            <Link
              href="/articles"
              className="text-xs font-bold text-slate-300 hover:text-white no-underline flex items-center gap-1"
            >
              <ArrowLeft size={14} /> Site public
            </Link>
          </div>
        </div>

        {/* Barre de navigation responsive pour mobile (< sm) */}
        <nav className="sm:hidden border-t border-slate-700 px-4 py-2 flex flex-wrap items-center gap-2 bg-[#0F172A]">
          <Link
            href="/studio"
            className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-200 hover:bg-white/10 no-underline flex items-center gap-1.5"
          >
            <FileText size={14} /> Mes articles
          </Link>
          <Link
            href="/studio/new"
            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#0E1AD4] text-white hover:bg-[#1d2bf0] no-underline flex items-center gap-1.5"
          >
            <PenSquare size={14} /> Nouvel article
          </Link>
          <Link
            href="/studio/profile"
            className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-200 hover:bg-white/10 no-underline flex items-center gap-1.5"
          >
            <UserCircle size={14} /> Profil auteur
          </Link>
        </nav>
      </header>

      <main className="max-w-7xl mx-auto px-4 md:px-8 py-8">{children}</main>
    </div>
  );
}
