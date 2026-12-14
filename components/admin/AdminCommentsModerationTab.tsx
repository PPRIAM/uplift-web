'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { EyeOff, RotateCcw, Trash2, Search, RefreshCw, ExternalLink } from 'lucide-react';
import {
  listAdminComments,
  moderateCommentAction,
  type AdminCommentItem,
} from '@/app/actions/article-comment-actions';
import type { CommentModerationStatus } from '@/lib/articles/comments';

interface AdminCommentsModerationTabProps {
  onFeedback: (fb: { type: 'success' | 'error'; message: string } | null) => void;
}

const COMMENT_STATUS_BADGE: Record<CommentModerationStatus, { label: string; className: string }> = {
  visible: { label: 'Visible', className: 'bg-emerald-200 text-emerald-950' },
  hidden: { label: 'Masqué', className: 'bg-amber-200 text-amber-950' },
  deleted: { label: 'Supprimé', className: 'bg-slate-300 text-slate-700' },
};

/**
 * Onglet de modération des commentaires lecteurs dans /admin/articles.
 */
export default function AdminCommentsModerationTab({
  onFeedback,
}: AdminCommentsModerationTabProps) {
  const [comments, setComments] = useState<AdminCommentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | CommentModerationStatus>('all');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const reloadComments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listAdminComments();
      if (!res.success) {
        onFeedback({ type: 'error', message: res.error || 'Erreur chargement commentaires.' });
      } else {
        setComments(res.data || []);
      }
    } catch {
      onFeedback({ type: 'error', message: 'Erreur technique lors du chargement.' });
    } finally {
      setLoading(false);
    }
  }, [onFeedback]);

  useEffect(() => {
    let active = true;
    listAdminComments()
      .then((res) => {
        if (!active) return;
        if (!res.success) {
          onFeedback({ type: 'error', message: res.error || 'Erreur chargement commentaires.' });
        } else {
          setComments(res.data || []);
        }
      })
      .catch(() => {
        if (active) {
          onFeedback({ type: 'error', message: 'Erreur technique lors du chargement.' });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [onFeedback]);

  const handleModerate = async (
    commentId: string,
    nextStatus: CommentModerationStatus
  ) => {
    if (busyId) return;
    setBusyId(commentId);
    onFeedback(null);
    try {
      const res = await moderateCommentAction({ commentId, nextStatus });
      if (!res.success) {
        onFeedback({ type: 'error', message: res.error || 'Action impossible.' });
        return;
      }
      setComments((prev) =>
        prev.map((c) => (c.id === commentId ? { ...c, status: nextStatus } : c))
      );
      onFeedback({ type: 'success', message: 'Statut du commentaire mis à jour.' });
    } catch {
      onFeedback({ type: 'error', message: 'Erreur technique lors de la modération.' });
    } finally {
      setBusyId(null);
    }
  };

  const filtered = comments.filter((c) => {
    const matchStatus = statusFilter === 'all' || c.status === statusFilter;
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q ||
      c.body.toLowerCase().includes(q) ||
      c.authorName.toLowerCase().includes(q) ||
      c.articleTitle.toLowerCase().includes(q);
    return matchStatus && matchSearch;
  });

  return (
    <div className="bg-white border-4 border-black rounded-[18px] p-5 shadow-[6px_6px_0px_0px_#000000] flex flex-col gap-4">
      <div className="flex flex-col md:flex-row justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-black" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par contenu, auteur ou article..."
            className="w-full pl-10 pr-4 py-2 border-2 border-black rounded-lg bg-[#F8FAFC] text-sm font-semibold"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { value: 'all', label: 'Tous' },
              { value: 'visible', label: 'Visibles' },
              { value: 'hidden', label: 'Masqués' },
              { value: 'deleted', label: 'Supprimés' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setStatusFilter(tab.value)}
              className={`px-3 py-1.5 border-2 border-black rounded-lg text-xs font-bold cursor-pointer ${
                statusFilter === tab.value ? 'bg-[#0E1AD4] text-white' : 'bg-white text-black'
              }`}
            >
              {tab.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void reloadComments()}
            className="p-2 border-2 border-black rounded-lg bg-white cursor-pointer"
            title="Actualiser"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      <div className="overflow-x-auto border-2 border-black rounded-xl">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#0F172A] text-white text-[11px] font-mono uppercase">
              <th className="py-3 px-4">Commentaire</th>
              <th className="py-3 px-4">Auteur</th>
              <th className="py-3 px-4">Article</th>
              <th className="py-3 px-4">Statut</th>
              <th className="py-3 px-4 text-right">Modération</th>
            </tr>
          </thead>
          <tbody className="divide-y-2 divide-slate-200 text-sm">
            {loading ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-slate-500 font-semibold">
                  Chargement des commentaires...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-slate-500 font-semibold">
                  Aucun commentaire trouvé.
                </td>
              </tr>
            ) : (
              filtered.map((item) => {
                const badge = COMMENT_STATUS_BADGE[item.status];
                return (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 max-w-sm">
                      <p className="text-xs md:text-sm font-medium text-black line-clamp-2">
                        {item.body}
                      </p>
                      <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                        {new Date(item.createdAt).toLocaleString('fr-FR')}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-bold text-black text-xs">{item.authorName}</p>
                      <p className="text-[11px] font-mono text-slate-500">{item.authorEmail}</p>
                    </td>
                    <td className="py-3 px-4 max-w-[200px]">
                      {item.articleSlug ? (
                        <Link
                          href={`/articles/${item.articleSlug}`}
                          className="inline-flex items-center gap-1 text-xs font-bold text-[#0E1AD4] hover:underline no-underline truncate"
                        >
                          <span className="truncate">{item.articleTitle}</span>
                          <ExternalLink size={12} className="flex-shrink-0" />
                        </Link>
                      ) : (
                        <span className="text-xs text-slate-600">{item.articleTitle}</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2.5 py-0.5 border-2 border-black rounded-full text-[10px] font-extrabold uppercase font-mono ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex justify-end gap-1.5">
                        {item.status === 'visible' && (
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => void handleModerate(item.id, 'hidden')}
                            className="p-1.5 border-2 border-black rounded-lg bg-amber-100 text-amber-950 cursor-pointer"
                            title="Masquer"
                          >
                            <EyeOff size={14} />
                          </button>
                        )}
                        {item.status !== 'visible' && (
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => void handleModerate(item.id, 'visible')}
                            className="p-1.5 border-2 border-black rounded-lg bg-emerald-100 text-emerald-950 cursor-pointer"
                            title="Rétablir"
                          >
                            <RotateCcw size={14} />
                          </button>
                        )}
                        {item.status !== 'deleted' && (
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => void handleModerate(item.id, 'deleted')}
                            className="p-1.5 border-2 border-black rounded-lg bg-red-100 text-red-800 cursor-pointer"
                            title="Supprimer"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
