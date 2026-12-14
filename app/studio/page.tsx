'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  PenSquare,
  RefreshCw,
  Trash2,
  RotateCcw,
  Edit3,
  AlertTriangle,
  Clock,
  FileText,
} from 'lucide-react';
import {
  deleteOwnDraft,
  listMyArticles,
  withdrawArticleSubmission,
  type StudioArticleSummary,
} from '@/app/actions/studio-article-actions';
import type { ArticleStatus } from '@/lib/articles/workflow';

const STATUS_BADGES: Record<ArticleStatus, { label: string; className: string }> = {
  draft: { label: 'Brouillon', className: 'bg-slate-200 text-slate-900' },
  pending_review: { label: 'En révision', className: 'bg-amber-200 text-amber-950' },
  rejected: { label: 'À corriger', className: 'bg-red-200 text-red-950' },
  scheduled: { label: 'Programmé', className: 'bg-[#E0E7FF] text-[#0E1AD4]' },
  published: { label: 'Publié', className: 'bg-emerald-200 text-emerald-950' },
  archived: { label: 'Archivé', className: 'bg-slate-300 text-slate-700' },
};

const FILTER_TABS: Array<{ value: 'all' | ArticleStatus; label: string }> = [
  { value: 'all', label: 'Tous' },
  { value: 'draft', label: 'Brouillons' },
  { value: 'pending_review', label: 'En révision' },
  { value: 'rejected', label: 'À corriger' },
  { value: 'scheduled', label: 'Programmés' },
  { value: 'published', label: 'Publiés' },
];

/**
 * Tableau de bord principal du Studio permettant à l'auteur de gérer ses articles.
 */
export default function StudioDashboardPage() {
  const [articles, setArticles] = useState<StudioArticleSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | ArticleStatus>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadArticles = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await listMyArticles();
      if (!res.success) {
        setErrorMsg(res.error || 'Impossible de charger vos articles.');
      } else {
        setArticles(res.data || []);
      }
    } catch {
      setErrorMsg('Erreur technique lors du chargement de vos articles.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Chargement initial protégé contre le démontage
  useEffect(() => {
    let active = true;
    listMyArticles()
      .then((res) => {
        if (!active) return;
        if (!res.success) {
          setErrorMsg(res.error || 'Impossible de charger vos articles.');
        } else {
          setArticles(res.data || []);
        }
      })
      .catch(() => {
        if (!active) return;
        setErrorMsg('Erreur technique lors du chargement de vos articles.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleWithdraw = async (id: string) => {
    setBusyId(id);
    setErrorMsg(null);
    try {
      const res = await withdrawArticleSubmission(id);
      if (!res.success) {
        setErrorMsg(res.error || 'Impossible de retirer cet article.');
      } else {
        await loadArticles();
      }
    } catch {
      setErrorMsg('Erreur technique lors du retrait de l\'article.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Supprimer définitivement ce brouillon ?')) return;
    setBusyId(id);
    setErrorMsg(null);
    try {
      const res = await deleteOwnDraft(id);
      if (!res.success) {
        setErrorMsg(res.error || 'Impossible de supprimer ce brouillon.');
      } else {
        setArticles((prev) => prev.filter((a) => a.id !== id));
      }
    } catch {
      setErrorMsg('Erreur technique lors de la suppression du brouillon.');
    } finally {
      setBusyId(null);
    }
  };

  const kpiStats = [
    { label: 'Total', value: articles.length, accent: 'bg-white text-black' },
    {
      label: 'Brouillons',
      value: articles.filter((a) => a.status === 'draft').length,
      accent: 'bg-slate-100 text-slate-900',
    },
    {
      label: 'En révision',
      value: articles.filter((a) => a.status === 'pending_review').length,
      accent: 'bg-amber-100 text-amber-950',
    },
    {
      label: 'À corriger',
      value: articles.filter((a) => a.status === 'rejected').length,
      accent: 'bg-red-100 text-red-950',
    },
    {
      label: 'Publiés / Programmés',
      value: articles.filter((a) => a.status === 'published' || a.status === 'scheduled').length,
      accent: 'bg-emerald-100 text-emerald-950',
    },
  ];

  const visible = articles.filter((a) => filter === 'all' || a.status === filter);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="font-display font-extrabold text-3xl text-black">Mon Studio Éditorial</h1>
          <p className="text-sm text-slate-600 font-medium mt-1">
            Rédigez vos articles, suivez les validations et répondez aux retours de l&apos;équipe.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void loadArticles()}
            disabled={loading}
            className="px-3.5 py-2.5 border-2 border-black rounded-lg bg-white font-bold text-xs flex items-center gap-1.5 shadow-[3px_3px_0px_0px_#000000] cursor-pointer"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Actualiser
          </button>
          <Link
            href="/studio/new"
            className="px-4 py-2.5 border-2 border-black rounded-lg bg-[#0E1AD4] text-white font-bold text-xs flex items-center gap-1.5 shadow-[3px_3px_0px_0px_#000000] no-underline"
          >
            <PenSquare size={14} /> Nouvel article
          </Link>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 border-2 border-black rounded-xl bg-red-100 text-red-900 font-bold text-sm">
          {errorMsg}
        </div>
      )}

      {/* Cartes KPI néo-brutalistes de suivi éditorial */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {kpiStats.map((kpi) => (
          <div
            key={kpi.label}
            className={`border-4 border-black rounded-2xl p-4 shadow-[4px_4px_0px_0px_#000000] ${kpi.accent}`}
          >
            <p className="text-[11px] font-mono font-extrabold uppercase tracking-wider text-slate-600">
              {kpi.label}
            </p>
            <p className="font-display font-extrabold text-2xl mt-1">{kpi.value}</p>
          </div>
        ))}
      </div>

      {/* Onglets de statut */}
      <div className="flex flex-wrap gap-2">
        {FILTER_TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            onClick={() => setFilter(tab.value)}
            className={`px-3.5 py-1.5 border-2 border-black rounded-lg font-bold text-xs cursor-pointer ${
              filter === tab.value
                ? 'bg-[#0E1AD4] text-white shadow-[1px_1px_0px_0px_#000000]'
                : 'bg-white text-black shadow-[3px_3px_0px_0px_#000000]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Liste des articles de l'auteur */}
      {loading ? (
        <div className="bg-white border-4 border-black rounded-2xl p-10 text-center font-semibold text-slate-500">
          Chargement de vos articles...
        </div>
      ) : visible.length === 0 ? (
        <div className="bg-white border-4 border-black rounded-2xl p-10 text-center shadow-[6px_6px_0px_0px_#000000]">
          <FileText size={32} className="mx-auto text-slate-400 mb-3" />
          <p className="font-bold text-black">Aucun article dans cette catégorie.</p>
          <Link
            href="/studio/new"
            className="inline-flex items-center gap-1.5 mt-4 px-4 py-2 border-2 border-black rounded-lg bg-[#E0E7FF] text-[#0E1AD4] font-bold text-xs no-underline"
          >
            <PenSquare size={14} /> Écrire votre premier article
          </Link>
        </div>
      ) : (
        <div className="grid gap-4">
          {visible.map((article) => {
            const badge = STATUS_BADGES[article.status];
            return (
              <div
                key={article.id}
                className="bg-white border-4 border-black rounded-2xl p-5 shadow-[5px_5px_0px_0px_#000000] flex flex-col gap-3"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      <span
                        className={`px-2.5 py-0.5 border-2 border-black rounded-full text-[11px] font-extrabold uppercase font-mono ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      {article.categoryName && (
                        <span className="px-2.5 py-0.5 border border-black rounded-full text-[11px] font-bold bg-slate-100">
                          {article.categoryName}
                        </span>
                      )}
                      <span className="text-xs font-mono text-slate-500 flex items-center gap-1">
                        <Clock size={12} /> {article.readingTimeMinutes} min · {article.language.toUpperCase()}
                      </span>
                    </div>

                    <h2 className="font-display font-extrabold text-xl text-black truncate">
                      {article.title}
                    </h2>
                    {article.excerpt && (
                      <p className="text-sm text-slate-600 line-clamp-2 mt-1">{article.excerpt}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                    <Link
                      href={`/studio/articles/${article.id}`}
                      className="px-3.5 py-2 border-2 border-black rounded-lg bg-[#E0E7FF] text-[#0E1AD4] font-bold text-xs flex items-center gap-1.5 no-underline shadow-[2px_2px_0px_0px_#000000]"
                    >
                      <Edit3 size={14} /> Ouvrir
                    </Link>

                    {article.status === 'pending_review' && (
                      <button
                        type="button"
                        disabled={busyId === article.id}
                        onClick={() => void handleWithdraw(article.id)}
                        className="px-3.5 py-2 border-2 border-black rounded-lg bg-amber-100 text-amber-900 font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-[2px_2px_0px_0px_#000000]"
                      >
                        <RotateCcw size={14} /> Retirer
                      </button>
                    )}

                    {article.status === 'draft' && (
                      <button
                        type="button"
                        disabled={busyId === article.id}
                        onClick={() => void handleDelete(article.id)}
                        className="px-3 py-2 border-2 border-black rounded-lg bg-red-50 text-red-700 font-bold text-xs flex items-center gap-1 cursor-pointer shadow-[2px_2px_0px_0px_#000000]"
                        title="Supprimer ce brouillon"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>

                {article.status === 'rejected' && article.rejectionReason && (
                  <div className="p-3 border-2 border-black rounded-xl bg-red-50 flex items-start gap-2 text-xs text-red-900 font-semibold">
                    <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" />
                    <span>Motif du rejet : {article.rejectionReason}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
