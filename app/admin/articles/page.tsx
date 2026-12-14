'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Check,
  Clock,
  XCircle,
  Star,
  Archive,
  Eye,
  Edit3,
  Plus,
  Trash2,
  RefreshCw,
  Search,
  AlertCircle,
  CheckCircle2,
  X,
  RotateCcw,
  Loader2,
  MessageSquare,
} from 'lucide-react';
import AdminCommentsModerationTab from '@/components/admin/AdminCommentsModerationTab';
import {
  getAdminArticlePreview,
  listAdminArticles,
  reviewArticleAction,
  toggleArticleFeatured,
  type AdminArticleItem,
  type AdminArticlePreview,
} from '@/app/actions/admin-article-actions';
import {
  createCategory,
  createTag,
  deleteCategory,
  deleteTag,
  listCategoriesAndTags,
  updateCategory,
  type ArticleCategoryItem,
  type ArticleTagItem,
} from '@/app/actions/article-taxonomy-actions';
import type { ArticleStatus } from '@/lib/articles/workflow';

// Styles et libellés français des badges de statut éditorial
const STATUS_STYLE: Record<ArticleStatus, { label: string; className: string }> = {
  draft: { label: 'Brouillon', className: 'bg-slate-200 text-slate-900' },
  pending_review: { label: 'En révision', className: 'bg-amber-200 text-amber-950' },
  rejected: { label: 'Rejeté', className: 'bg-red-200 text-red-950' },
  scheduled: { label: 'Programmé', className: 'bg-[#E0E7FF] text-[#0E1AD4]' },
  published: { label: 'Publié', className: 'bg-emerald-200 text-emerald-950' },
  archived: { label: 'Archivé', className: 'bg-slate-300 text-slate-700' },
};

/**
 * Charge en parallèle la liste des articles Admin et la taxonomie éditoriale.
 */
async function fetchEditorialData() {
  const [artRes, taxRes] = await Promise.all([listAdminArticles(), listCategoriesAndTags()]);
  return { artRes, taxRes };
}

/**
 * Bureau éditorial Admin permettant de réviser, publier, programmer,
 * mettre à la une les articles et gérer les catégories et mots-clés.
 */
export default function AdminArticlesPage() {
  const [activeTab, setActiveTab] = useState<'articles' | 'taxonomy' | 'comments'>('articles');
  const [articles, setArticles] = useState<AdminArticleItem[]>([]);
  const [categories, setCategories] = useState<ArticleCategoryItem[]>([]);
  const [tags, setTags] = useState<ArticleTagItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | ArticleStatus>('all');
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  // États des modales éditoriales (aperçu, programmation, rejet)
  const [previewArticle, setPreviewArticle] = useState<AdminArticlePreview | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);
  const [scheduleTarget, setScheduleTarget] = useState<AdminArticleItem | null>(null);
  const [scheduleDateTime, setScheduleDateTime] = useState('');
  const [rejectTarget, setRejectTarget] = useState<AdminArticleItem | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Formulaire de création / édition catégorie & tag
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [catName, setCatName] = useState('');
  const [catColor, setCatColor] = useState('#0E1AD4');
  const [catDesc, setCatDesc] = useState('');
  const [catSortOrder, setCatSortOrder] = useState(0);
  const [tagName, setTagName] = useState('');
  const [taxonomyBusy, setTaxonomyBusy] = useState(false);

  // Applique les données éditoriales reçues sans modifier le filtre actif
  const applyEditorialBundle = useCallback(
    (bundle: Awaited<ReturnType<typeof fetchEditorialData>>) => {
      const { artRes, taxRes } = bundle;
      if (!artRes.success) {
        setFeedback({ type: 'error', message: artRes.error || 'Erreur chargement articles.' });
      } else {
        setArticles(artRes.data || []);
      }
      if (!taxRes.success) {
        setFeedback((prev) =>
          prev ?? { type: 'error', message: taxRes.error || 'Erreur chargement taxonomie.' }
        );
      } else if (taxRes.data) {
        setCategories(taxRes.data.categories);
        setTags(taxRes.data.tags);
      }
    },
    []
  );

  // Rechargement manuel des articles et de la taxonomie après une action
  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const bundle = await fetchEditorialData();
      applyEditorialBundle(bundle);
    } catch {
      setFeedback({ type: 'error', message: 'Erreur technique lors du rechargement.' });
    } finally {
      setLoading(false);
    }
  }, [applyEditorialBundle]);

  // Chargement initial protégé contre le démontage et conforme à react-hooks/set-state-in-effect
  useEffect(() => {
    let active = true;
    fetchEditorialData()
      .then((bundle) => {
        if (!active) return;
        applyEditorialBundle(bundle);
        if (bundle.artRes.success && (bundle.artRes.data || []).some((a) => a.status === 'pending_review')) {
          setStatusFilter((prev) => (prev === 'all' ? 'pending_review' : prev));
        }
      })
      .catch(() => {
        if (!active) return;
        setFeedback({ type: 'error', message: 'Erreur technique lors du chargement initial.' });
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [applyEditorialBundle]);

  // Ferme les modales actives avec la touche Échap
  useEffect(() => {
    if (!previewArticle && !scheduleTarget && !rejectTarget) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPreviewArticle(null);
        setScheduleTarget(null);
        setRejectTarget(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewArticle, scheduleTarget, rejectTarget]);

  const pendingCount = articles.filter((a) => a.status === 'pending_review').length;

  // Ouvre la modale d'aperçu avec le HTML assaini de l'article
  const handleOpenPreview = async (id: string) => {
    if (previewLoadingId) return;
    setPreviewLoadingId(id);
    try {
      const res = await getAdminArticlePreview(id);
      if (!res.success || !res.data) {
        setFeedback({ type: 'error', message: res.error || "Impossible de charger l'aperçu." });
        return;
      }
      setPreviewArticle(res.data);
    } catch {
      setFeedback({ type: 'error', message: "Erreur technique lors du chargement de l'aperçu." });
    } finally {
      setPreviewLoadingId(null);
    }
  };

  // Exécute une transition éditoriale Admin (publier, programmer, rejeter, archiver, restaurer)
  const runEditorialAction = async (
    articleId: string,
    action: 'publish' | 'schedule' | 'reject' | 'archive' | 'restore_draft',
    extra?: { rejectionReason?: string; publishedAt?: string }
  ) => {
    setBusyId(articleId);
    setFeedback(null);
    try {
      const res = await reviewArticleAction({
        articleId,
        action,
        rejectionReason: extra?.rejectionReason,
        publishedAt: extra?.publishedAt,
      });
      if (!res.success) {
        setFeedback({ type: 'error', message: res.error || 'Action refusée.' });
        return;
      }
      setFeedback({ type: 'success', message: 'Décision éditoriale enregistrée.' });
      setPreviewArticle(null);
      setScheduleTarget(null);
      setRejectTarget(null);
      setRejectionReason('');
      await loadAll();
    } catch {
      setFeedback({ type: 'error', message: 'Erreur technique lors de l\'action éditoriale.' });
    } finally {
      setBusyId(null);
    }
  };

  // Bascule l'état "À la une" d'un article publié ou programmé
  const handleToggleFeatured = async (item: AdminArticleItem) => {
    setBusyId(item.id);
    try {
      const res = await toggleArticleFeatured({
        articleId: item.id,
        nextFeatured: !item.isFeatured,
      });
      if (!res.success) {
        setFeedback({ type: 'error', message: res.error || 'Erreur mise en avant.' });
      } else {
        setArticles((prev) =>
          prev.map((a) => (a.id === item.id ? { ...a, isFeatured: !a.isFeatured } : a))
        );
      }
    } catch {
      setFeedback({ type: 'error', message: 'Erreur technique lors de la mise en avant.' });
    } finally {
      setBusyId(null);
    }
  };

  const resetCategoryForm = () => {
    setEditingCategoryId(null);
    setCatName('');
    setCatColor('#0E1AD4');
    setCatDesc('');
    setCatSortOrder(0);
  };

  const startEditCategory = (cat: ArticleCategoryItem) => {
    setEditingCategoryId(cat.id);
    setCatName(cat.name);
    setCatColor(cat.color);
    setCatDesc(cat.description || '');
    setCatSortOrder(cat.sortOrder);
  };

  // Crée ou met à jour une catégorie éditoriale puis recharge les articles
  const handleSubmitCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (taxonomyBusy) return;
    setTaxonomyBusy(true);
    setFeedback(null);
    try {
      const safeOrder = Number.isFinite(catSortOrder) ? Math.max(0, Math.min(999, catSortOrder)) : 0;
      if (editingCategoryId) {
        const res = await updateCategory({
          id: editingCategoryId,
          name: catName,
          color: catColor,
          description: catDesc || null,
          sortOrder: safeOrder,
        });
        if (!res.success || !res.data) {
          setFeedback({ type: 'error', message: res.error || 'Erreur mise à jour catégorie.' });
          return;
        }
        resetCategoryForm();
        setFeedback({ type: 'success', message: 'Catégorie mise à jour.' });
        await loadAll();
      } else {
        const res = await createCategory({
          name: catName,
          color: catColor,
          description: catDesc || null,
          sortOrder: safeOrder,
        });
        if (!res.success || !res.data) {
          setFeedback({ type: 'error', message: res.error || 'Erreur création catégorie.' });
          return;
        }
        resetCategoryForm();
        setFeedback({ type: 'success', message: 'Catégorie ajoutée.' });
        await loadAll();
      }
    } catch {
      setFeedback({ type: 'error', message: 'Erreur technique sur la catégorie.' });
    } finally {
      setTaxonomyBusy(false);
    }
  };

  // Supprime une catégorie éditoriale après confirmation et recharge les articles
  const handleDeleteCategory = async (categoryId: string) => {
    if (taxonomyBusy) return;
    if (!window.confirm('Supprimer cette catégorie ? Les articles associés perdront leur catégorie.')) {
      return;
    }
    setTaxonomyBusy(true);
    setFeedback(null);
    try {
      const res = await deleteCategory(categoryId);
      if (!res.success) {
        setFeedback({ type: 'error', message: res.error || 'Erreur suppression catégorie.' });
        return;
      }
      if (editingCategoryId === categoryId) {
        resetCategoryForm();
      }
      setFeedback({ type: 'success', message: 'Catégorie supprimée.' });
      await loadAll();
    } catch {
      setFeedback({ type: 'error', message: 'Erreur technique lors de la suppression.' });
    } finally {
      setTaxonomyBusy(false);
    }
  };

  // Crée un nouveau mot-clé éditorial
  const handleAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (taxonomyBusy || !tagName.trim()) return;
    setTaxonomyBusy(true);
    setFeedback(null);
    try {
      const res = await createTag(tagName);
      if (!res.success || !res.data) {
        setFeedback({ type: 'error', message: res.error || 'Erreur création mot-clé.' });
        return;
      }
      setTagName('');
      if (!tags.some((t) => t.id === res.data!.id)) {
        setTags((prev) => [...prev, res.data!]);
      }
      setFeedback({ type: 'success', message: 'Mot-clé ajouté.' });
    } catch {
      setFeedback({ type: 'error', message: 'Erreur technique lors de la création du mot-clé.' });
    } finally {
      setTaxonomyBusy(false);
    }
  };

  // Supprime un mot-clé éditorial après vérification du résultat serveur
  const handleDeleteTag = async (tagId: string) => {
    if (taxonomyBusy) return;
    setTaxonomyBusy(true);
    setFeedback(null);
    try {
      const res = await deleteTag(tagId);
      if (!res.success) {
        setFeedback({ type: 'error', message: res.error || 'Erreur suppression mot-clé.' });
        return;
      }
      setTags((prev) => prev.filter((t) => t.id !== tagId));
      setFeedback({ type: 'success', message: 'Mot-clé supprimé.' });
    } catch {
      setFeedback({ type: 'error', message: 'Erreur technique lors de la suppression du mot-clé.' });
    } finally {
      setTaxonomyBusy(false);
    }
  };

  const isValidScheduleDate =
    Boolean(scheduleDateTime) && !Number.isNaN(Date.parse(scheduleDateTime));

  const filtered = articles.filter((a) => {
    const matchStatus = statusFilter === 'all' || a.status === statusFilter;
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q || a.title.toLowerCase().includes(q) || a.authorName.toLowerCase().includes(q);
    return matchStatus && matchSearch;
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="font-display font-extrabold text-2xl text-black">
            Bureau Éditorial — Articles
          </h2>
          <p className="text-sm text-slate-600 font-medium mt-1">
            Validez, programmez, mettez à la une et organisez les publications d&apos;Ayibuzz Media.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAll()}
            className="px-3.5 py-2 border-2 border-black rounded-lg bg-white font-bold text-xs flex items-center gap-1.5 shadow-[2px_2px_0px_0px_#000000] cursor-pointer"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Actualiser
          </button>
          <Link
            href="/studio/new"
            className="px-4 py-2 border-2 border-black rounded-lg bg-[#0E1AD4] text-white font-bold text-xs flex items-center gap-1.5 shadow-[2px_2px_0px_0px_#000000] no-underline"
          >
            <Plus size={14} /> Rédiger
          </Link>
        </div>
      </div>

      {/* Onglets principaux */}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('articles')}
          className={`px-4 py-2 border-2 border-black rounded-lg font-bold text-xs flex items-center gap-2 cursor-pointer ${
            activeTab === 'articles'
              ? 'bg-[#0E1AD4] text-white'
              : 'bg-white text-black shadow-[3px_3px_0px_0px_#000000]'
          }`}
        >
          Articles & File d&apos;attente
          {pendingCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-amber-300 text-black text-[10px] font-mono font-extrabold">
              {pendingCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('taxonomy')}
          className={`px-4 py-2 border-2 border-black rounded-lg font-bold text-xs cursor-pointer ${
            activeTab === 'taxonomy'
              ? 'bg-[#0E1AD4] text-white'
              : 'bg-white text-black shadow-[3px_3px_0px_0px_#000000]'
          }`}
        >
          Catégories & Tags
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('comments')}
          className={`px-4 py-2 border-2 border-black rounded-lg font-bold text-xs flex items-center gap-2 cursor-pointer ${
            activeTab === 'comments'
              ? 'bg-[#0E1AD4] text-white'
              : 'bg-white text-black shadow-[3px_3px_0px_0px_#000000]'
          }`}
        >
          <MessageSquare size={14} /> Modération des commentaires
        </button>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 p-4 border-2 border-black rounded-xl font-bold text-sm shadow-[3px_3px_0px_0px_#000000] ${
            feedback.type === 'success'
              ? 'bg-emerald-100 text-emerald-900'
              : 'bg-red-100 text-red-900'
          }`}
        >
          {feedback.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          <span>{feedback.message}</span>
        </div>
      )}

      {activeTab === 'articles' ? (
        <div className="bg-white border-4 border-black rounded-[18px] p-5 shadow-[6px_6px_0px_0px_#000000] flex flex-col gap-4">
          <div className="flex flex-col md:flex-row justify-between gap-4">
            <div className="relative flex-1 max-w-md">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-black" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher par titre ou auteur..."
                className="w-full pl-10 pr-4 py-2 border-2 border-black rounded-lg bg-[#F8FAFC] text-sm font-semibold"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { value: 'all', label: 'Tous' },
                  { value: 'pending_review', label: 'En révision' },
                  { value: 'published', label: 'Publiés' },
                  { value: 'scheduled', label: 'Programmés' },
                  { value: 'rejected', label: 'Rejetés' },
                  { value: 'draft', label: 'Brouillons' },
                  { value: 'archived', label: 'Archivés' },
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
            </div>
          </div>

          <div className="overflow-x-auto border-2 border-black rounded-xl">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#0F172A] text-white text-[11px] font-mono uppercase">
                  <th className="py-3 px-4">Article</th>
                  <th className="py-3 px-4">Auteur</th>
                  <th className="py-3 px-4">Statut</th>
                  <th className="py-3 px-4">Une</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y-2 divide-slate-200 text-sm">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500 font-semibold">
                      Chargement...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500 font-semibold">
                      Aucun article trouvé.
                    </td>
                  </tr>
                ) : (
                  filtered.map((a) => {
                    const st = STATUS_STYLE[a.status];
                    return (
                      <tr key={a.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 max-w-xs">
                          <p className="font-bold text-black truncate">{a.title}</p>
                          <p className="text-xs font-mono text-slate-500 truncate">
                            {a.categoryName || 'Sans catégorie'} · {a.language.toUpperCase()}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-black">{a.authorName}</p>
                          {a.authorEmail && (
                            <p className="text-xs font-mono text-slate-500 truncate">{a.authorEmail}</p>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2.5 py-0.5 border-2 border-black rounded-full text-[11px] font-extrabold uppercase font-mono ${st.className}`}
                          >
                            {st.label}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          {(a.status === 'published' || a.status === 'scheduled') && (
                            <button
                              type="button"
                              disabled={busyId === a.id}
                              onClick={() => void handleToggleFeatured(a)}
                              className={`p-1.5 border-2 border-black rounded-lg cursor-pointer ${
                                a.isFeatured ? 'bg-amber-300 text-black' : 'bg-white text-slate-400'
                              }`}
                              title="Mettre à la une"
                            >
                              <Star size={14} fill={a.isFeatured ? 'currentColor' : 'none'} />
                            </button>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex justify-end flex-wrap gap-1.5">
                            <button
                              type="button"
                              disabled={previewLoadingId === a.id}
                              onClick={() => void handleOpenPreview(a.id)}
                              className="p-1.5 border-2 border-black rounded-lg bg-white cursor-pointer disabled:opacity-50"
                              title="Aperçu"
                              aria-label="Aperçu de l'article"
                            >
                              {previewLoadingId === a.id ? (
                                <Loader2 size={14} className="animate-spin" />
                              ) : (
                                <Eye size={14} />
                              )}
                            </button>
                            <Link
                              href={`/studio/articles/${a.id}`}
                              className="p-1.5 border-2 border-black rounded-lg bg-[#E0E7FF] text-[#0E1AD4]"
                              title="Modifier"
                            >
                              <Edit3 size={14} />
                            </Link>
                            {a.status !== 'published' && (
                              <button
                                type="button"
                                disabled={busyId === a.id}
                                onClick={() => void runEditorialAction(a.id, 'publish')}
                                className="p-1.5 border-2 border-black rounded-lg bg-emerald-200 text-emerald-950 cursor-pointer disabled:opacity-50"
                                title={a.status === 'archived' ? 'Republier' : 'Publier maintenant'}
                              >
                                <Check size={14} />
                              </button>
                            )}
                            {(a.status === 'pending_review' || a.status === 'draft') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setScheduleTarget(a);
                                  setScheduleDateTime('');
                                }}
                                className="p-1.5 border-2 border-black rounded-lg bg-[#E0E7FF] text-[#0E1AD4] cursor-pointer"
                                title="Programmer"
                              >
                                <Clock size={14} />
                              </button>
                            )}
                            {a.status === 'pending_review' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectTarget(a);
                                  setRejectionReason('');
                                }}
                                className="p-1.5 border-2 border-black rounded-lg bg-red-100 text-red-800 cursor-pointer"
                                title="Rejeter avec motif"
                              >
                                <XCircle size={14} />
                              </button>
                            )}
                            {(a.status === 'published' || a.status === 'scheduled') && (
                              <>
                                <button
                                  type="button"
                                  disabled={busyId === a.id}
                                  onClick={() => void runEditorialAction(a.id, 'restore_draft')}
                                  className="p-1.5 border-2 border-black rounded-lg bg-amber-100 text-amber-900 cursor-pointer disabled:opacity-50"
                                  title="Dépublier (repasser en brouillon)"
                                >
                                  <RotateCcw size={14} />
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === a.id}
                                  onClick={() => void runEditorialAction(a.id, 'archive')}
                                  className="p-1.5 border-2 border-black rounded-lg bg-slate-200 text-slate-800 cursor-pointer disabled:opacity-50"
                                  title="Archiver"
                                >
                                  <Archive size={14} />
                                </button>
                              </>
                            )}
                            {a.status === 'archived' && (
                              <button
                                type="button"
                                disabled={busyId === a.id}
                                onClick={() => void runEditorialAction(a.id, 'restore_draft')}
                                className="p-1.5 border-2 border-black rounded-lg bg-amber-100 text-amber-900 cursor-pointer disabled:opacity-50"
                                title="Restaurer en brouillon"
                              >
                                <RotateCcw size={14} />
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
      ) : activeTab === 'taxonomy' ? (
        <div className="grid md:grid-cols-2 gap-6">
          {/* Gestion des catégories */}
          <div className="bg-white border-4 border-black rounded-2xl p-5 shadow-[6px_6px_0px_0px_#000000] flex flex-col gap-4">
            <h3 className="font-display font-extrabold text-lg text-black">
              {editingCategoryId ? 'Modifier la catégorie' : 'Catégories'}
            </h3>
            <form onSubmit={(e) => void handleSubmitCategory(e)} className="flex flex-col gap-2.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  disabled={taxonomyBusy}
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="Nom de catégorie"
                  className="flex-1 px-3 py-2 border-2 border-black rounded-lg text-sm bg-[#F8FAFC] disabled:opacity-50"
                />
                <input
                  type="number"
                  min={0}
                  max={999}
                  disabled={taxonomyBusy}
                  value={catSortOrder}
                  onChange={(e) => setCatSortOrder(Number(e.target.value))}
                  title="Ordre d'affichage (0-999)"
                  aria-label="Ordre d'affichage de la catégorie"
                  className="w-20 px-2.5 py-2 border-2 border-black rounded-lg text-sm font-mono bg-[#F8FAFC] disabled:opacity-50"
                />
                <input
                  type="color"
                  disabled={taxonomyBusy}
                  value={catColor}
                  onChange={(e) => setCatColor(e.target.value)}
                  aria-label="Couleur de la catégorie"
                  className="w-12 h-10 border-2 border-black rounded-lg cursor-pointer disabled:opacity-50"
                />
              </div>
              <input
                type="text"
                disabled={taxonomyBusy}
                value={catDesc}
                onChange={(e) => setCatDesc(e.target.value)}
                placeholder="Description courte (optionnel)"
                className="px-3 py-2 border-2 border-black rounded-lg text-xs bg-[#F8FAFC] disabled:opacity-50"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={taxonomyBusy}
                  className="px-4 py-2 border-2 border-black rounded-lg bg-[#0E1AD4] text-white font-bold text-xs cursor-pointer w-fit flex items-center gap-1.5 disabled:opacity-50"
                >
                  {taxonomyBusy && <Loader2 size={12} className="animate-spin" />}
                  {editingCategoryId ? 'Enregistrer la catégorie' : 'Ajouter la catégorie'}
                </button>
                {editingCategoryId && (
                  <button
                    type="button"
                    disabled={taxonomyBusy}
                    onClick={resetCategoryForm}
                    className="px-3 py-2 border-2 border-black rounded-lg bg-white text-black font-bold text-xs cursor-pointer disabled:opacity-50"
                  >
                    Annuler
                  </button>
                )}
              </div>
            </form>

            <div className="divide-y divide-slate-200 border-t-2 border-black pt-2">
              {categories.map((cat) => (
                <div key={cat.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-4 h-4 rounded-full border border-black flex-shrink-0"
                      style={{ backgroundColor: cat.color }}
                    />
                    <span className="font-bold text-sm text-black truncate">{cat.name}</span>
                    <span className="text-xs font-mono text-slate-400 truncate">/{cat.slug}</span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 border border-slate-300 text-slate-600">
                      #{cat.sortOrder}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <button
                      type="button"
                      disabled={taxonomyBusy}
                      onClick={() => startEditCategory(cat)}
                      className="p-1.5 border border-black rounded bg-[#E0E7FF] text-[#0E1AD4] cursor-pointer disabled:opacity-50"
                      title="Modifier la catégorie"
                    >
                      <Edit3 size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={taxonomyBusy}
                      onClick={() => void handleDeleteCategory(cat.id)}
                      className="p-1.5 border border-black rounded bg-red-50 text-red-700 cursor-pointer disabled:opacity-50"
                      title="Supprimer"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Gestion des mots-clés */}
          <div className="bg-white border-4 border-black rounded-2xl p-5 shadow-[6px_6px_0px_0px_#000000] flex flex-col gap-4">
            <h3 className="font-display font-extrabold text-lg text-black">Mots-clés (Tags)</h3>
            <form onSubmit={(e) => void handleAddTag(e)} className="flex gap-2">
              <input
                type="text"
                required
                disabled={taxonomyBusy}
                value={tagName}
                onChange={(e) => setTagName(e.target.value)}
                placeholder="Nouveau tag..."
                className="flex-1 px-3 py-2 border-2 border-black rounded-lg text-sm bg-[#F8FAFC] disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={taxonomyBusy}
                className="px-4 py-2 border-2 border-black rounded-lg bg-[#0E1AD4] text-white font-bold text-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                {taxonomyBusy && <Loader2 size={12} className="animate-spin" />}
                Ajouter
              </button>
            </form>

            <div className="flex flex-wrap gap-2">
              {tags.map((tag) => (
                <span
                  key={tag.id}
                  className="inline-flex items-center gap-1.5 px-3 py-1 border-2 border-black rounded-full text-xs font-bold bg-[#F8FAFC]"
                >
                  #{tag.name}
                  <button
                    type="button"
                    disabled={taxonomyBusy}
                    onClick={() => void handleDeleteTag(tag.id)}
                    className="text-red-600 cursor-pointer disabled:opacity-50"
                    title="Supprimer le tag"
                    aria-label={`Supprimer le mot-clé ${tag.name}`}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <AdminCommentsModerationTab onFeedback={setFeedback} />
      )}

      {/* Modale d'aperçu d'article */}
      {previewArticle && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-preview-title"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div className="bg-white border-4 border-black rounded-2xl max-w-3xl w-full max-h-[85vh] overflow-y-auto p-6 shadow-[8px_8px_0px_0px_#000000]">
            <div className="flex justify-between items-start gap-4 border-b-2 border-black pb-4 mb-4">
              <div>
                <h3
                  id="modal-preview-title"
                  className="font-display font-extrabold text-2xl text-black"
                >
                  {previewArticle.title}
                </h3>
                <p className="text-xs font-mono text-slate-500 mt-1">
                  Par {previewArticle.authorName} · {previewArticle.readingTimeMinutes} min
                </p>
              </div>
              <button
                type="button"
                aria-label="Fermer l'aperçu"
                onClick={() => setPreviewArticle(null)}
                className="p-1.5 border-2 border-black rounded-lg cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            {previewArticle.coverImageUrl && (
              <img
                src={previewArticle.coverImageUrl}
                alt={previewArticle.title}
                className="w-full max-h-72 object-cover rounded-xl border-2 border-black mb-4"
              />
            )}
            <div
              className="prose prose-slate max-w-none"
              dangerouslySetInnerHTML={{ __html: previewArticle.contentHtml }}
            />
          </div>
        </div>
      )}

      {/* Modale de programmation */}
      {scheduleTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-schedule-title"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div className="bg-white border-4 border-black rounded-2xl max-w-md w-full p-6 shadow-[8px_8px_0px_0px_#000000]">
            <div className="flex justify-between items-start gap-4 mb-2">
              <h3 id="modal-schedule-title" className="font-display font-extrabold text-xl text-black">
                Programmer la publication
              </h3>
              <button
                type="button"
                aria-label="Fermer la programmation"
                onClick={() => setScheduleTarget(null)}
                className="p-1 border-2 border-black rounded-lg cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
            <p className="text-xs text-slate-600 mb-4">{scheduleTarget.title}</p>
            <input
              type="datetime-local"
              value={scheduleDateTime}
              onChange={(e) => setScheduleDateTime(e.target.value)}
              className="w-full px-3 py-2 border-2 border-black rounded-lg text-sm mb-4"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setScheduleTarget(null)}
                className="px-4 py-2 border-2 border-black rounded-lg bg-white font-bold text-xs cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={!isValidScheduleDate || busyId === scheduleTarget.id}
                onClick={() => {
                  if (!isValidScheduleDate) return;
                  void runEditorialAction(scheduleTarget.id, 'schedule', {
                    publishedAt: new Date(scheduleDateTime).toISOString(),
                  });
                }}
                className="px-4 py-2 border-2 border-black rounded-lg bg-[#0E1AD4] text-white font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                Confirmer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale de rejet éditorial */}
      {rejectTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-reject-title"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div className="bg-white border-4 border-black rounded-2xl max-w-md w-full p-6 shadow-[8px_8px_0px_0px_#000000]">
            <div className="flex justify-between items-start gap-4 mb-2">
              <h3 id="modal-reject-title" className="font-display font-extrabold text-xl text-black">
                Renvoyer pour corrections
              </h3>
              <button
                type="button"
                aria-label="Fermer la fenêtre de rejet"
                onClick={() => setRejectTarget(null)}
                className="p-1 border-2 border-black rounded-lg cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
            <p className="text-xs text-slate-600 mb-3">{rejectTarget.title}</p>
            <textarea
              rows={4}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="Expliquez à l'auteur les modifications attendues..."
              className="w-full px-3 py-2 border-2 border-black rounded-lg text-sm mb-4 resize-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="px-4 py-2 border-2 border-black rounded-lg bg-white font-bold text-xs cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={!rejectionReason.trim() || busyId === rejectTarget.id}
                onClick={() =>
                  void runEditorialAction(rejectTarget.id, 'reject', { rejectionReason })
                }
                className="px-4 py-2 border-2 border-black rounded-lg bg-red-600 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                Renvoyer à l&apos;auteur
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
