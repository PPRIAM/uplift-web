'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Save,
  Send,
  Eye,
  Edit3,
  Upload,
  AlertTriangle,
  CheckCircle2,
  PanelRightOpen,
  PanelRightClose,
  Plus,
  Loader2,
  ArrowLeft,
} from 'lucide-react';
import TiptapArticleEditor from '@/components/studio/TiptapArticleEditor';
import {
  saveArticleDraft,
  type EditableArticleDetail,
} from '@/app/actions/studio-article-actions';
import {
  createTag,
  type ArticleCategoryItem,
  type ArticleTagItem,
} from '@/app/actions/article-taxonomy-actions';
import {
  isAuthorEditableStatus,
  type ArticleLanguage,
  type ArticleStatus,
} from '@/lib/articles/workflow';

interface ArticleEditorFormProps {
  initialArticle?: EditableArticleDetail;
  categories: ArticleCategoryItem[];
  initialTags: ArticleTagItem[];
  isAdminUser?: boolean;
}

const STATUS_LABELS: Record<ArticleStatus, { label: string; color: string }> = {
  draft: { label: 'Brouillon', color: 'bg-slate-200 text-slate-900' },
  pending_review: { label: 'En révision', color: 'bg-amber-200 text-amber-950' },
  rejected: { label: 'À corriger', color: 'bg-red-200 text-red-950' },
  scheduled: { label: 'Programmé', color: 'bg-[#E0E7FF] text-[#0E1AD4]' },
  published: { label: 'Publié', color: 'bg-emerald-200 text-emerald-950' },
  archived: { label: 'Archivé', color: 'bg-slate-300 text-slate-700' },
};

/**
 * Formulaire complet de rédaction en écran partagé pour /studio/new et /studio/articles/[id].
 */
export default function ArticleEditorForm({
  initialArticle,
  categories,
  initialTags,
  isAdminUser = false,
}: ArticleEditorFormProps) {
  const router = useRouter();
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const [articleId, setArticleId] = useState<string | undefined>(initialArticle?.id);
  const [status, setStatus] = useState<ArticleStatus>(initialArticle?.status || 'draft');
  const [title, setTitle] = useState(initialArticle?.title || '');
  const [slug, setSlug] = useState(initialArticle?.slug || '');
  const [excerpt, setExcerpt] = useState(initialArticle?.excerpt || '');
  const [coverImageUrl, setCoverImageUrl] = useState(initialArticle?.coverImageUrl || '');
  const [coverImageAlt, setCoverImageAlt] = useState(initialArticle?.coverImageAlt || '');
  const [categoryId, setCategoryId] = useState(initialArticle?.categoryId || '');
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(initialArticle?.tagIds || []);
  const [availableTags, setAvailableTags] = useState<ArticleTagItem[]>(initialTags);
  const [newTagName, setNewTagName] = useState('');
  const [language, setLanguage] = useState<ArticleLanguage>(initialArticle?.language || 'fr');
  const [contentJson, setContentJson] = useState<Record<string, unknown>>(
    initialArticle?.contentJson || { type: 'doc', content: [] }
  );
  const [previewHtml, setPreviewHtml] = useState(initialArticle?.contentHtml || '');
  const [seoTitle, setSeoTitle] = useState(initialArticle?.seoTitle || '');
  const [seoDescription, setSeoDescription] = useState(initialArticle?.seoDescription || '');

  const [showSidebar, setShowSidebar] = useState(true);
  const [previewMode, setPreviewMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pendingTag, setPendingTag] = useState(false);
  const [autosaveLabel, setAutosaveLabel] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const isReadOnly = !isAdminUser && !isAuthorEditableStatus(status);
  const canEditAsAuthorStatus = isAuthorEditableStatus(status);
  const canAutosave = Boolean(articleId) && status === 'draft' && title.trim().length > 0;

  // Enregistrement automatique différé uniquement sur un brouillon existant
  useEffect(() => {
    if (!canAutosave || isReadOnly || saving) return;
    let active = true;
    const timer = setTimeout(async () => {
      if (!active) return;
      setAutosaveLabel('Enregistrement auto...');
      try {
        const res = await saveArticleDraft({
          id: articleId,
          title,
          slug: slug || undefined,
          excerpt,
          coverImageUrl,
          coverImageAlt,
          categoryId: categoryId || null,
          tagIds: selectedTagIds,
          language,
          contentJson,
          seoTitle,
          seoDescription,
          submitForReview: false,
        });
        if (!active) return;
        if (res.success && res.data) {
          setPreviewHtml(res.data.contentHtml);
          setAutosaveLabel(
            `Enregistré à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
          );
        } else {
          setAutosaveLabel('');
        }
      } catch {
        if (active) setAutosaveLabel('');
      }
    }, 3500);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    canAutosave,
    isReadOnly,
    saving,
    articleId,
    title,
    slug,
    excerpt,
    coverImageUrl,
    coverImageAlt,
    categoryId,
    selectedTagIds,
    language,
    contentJson,
    seoTitle,
    seoDescription,
  ]);

  const handleSave = async (submitForReview: boolean) => {
    if (!title.trim()) {
      setFeedback({ type: 'error', message: 'Veuillez saisir un titre avant d\'enregistrer.' });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const res = await saveArticleDraft({
        id: articleId,
        title,
        slug: slug || undefined,
        excerpt,
        coverImageUrl,
        coverImageAlt,
        categoryId: categoryId || null,
        tagIds: selectedTagIds,
        language,
        contentJson,
        seoTitle,
        seoDescription,
        submitForReview,
      });

      if (!res.success || !res.data) {
        setFeedback({ type: 'error', message: res.error || 'Échec de l\'enregistrement.' });
        return;
      }

      setSlug(res.data.slug);
      setStatus(res.data.status);
      setPreviewHtml(res.data.contentHtml);
      setFeedback({
        type: 'success',
        message: submitForReview
          ? 'Article soumis pour révision éditoriale !'
          : canEditAsAuthorStatus
            ? 'Brouillon enregistré avec succès.'
            : 'Modifications enregistrées avec succès.',
      });

      if (!articleId) {
        setArticleId(res.data.id);
        router.replace(`/studio/articles/${res.data.id}`);
      }
    } catch {
      setFeedback({ type: 'error', message: 'Erreur technique lors de l\'enregistrement.' });
    } finally {
      setSaving(false);
    }
  };

  const handleCoverUpload = async (file: File) => {
    setUploadingCover(true);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('scope', 'article');
      if (articleId) formData.append('articleId', articleId);

      const res = await fetch('/api/studio/upload', { method: 'POST', body: formData });
      const payload = await res.json();
      if (!res.ok || !payload.success || !payload.data?.url) {
        setFeedback({ type: 'error', message: payload.error || 'Échec du téléversement.' });
        return;
      }
      setCoverImageUrl(payload.data.url);
    } catch {
      setFeedback({ type: 'error', message: 'Erreur réseau lors du téléversement.' });
    } finally {
      setUploadingCover(false);
    }
  };

  const handleCreateTag = async () => {
    if (!newTagName.trim() || pendingTag) return;
    setPendingTag(true);
    try {
      const res = await createTag(newTagName.trim());
      if (!res.success || !res.data) {
        setFeedback({ type: 'error', message: res.error || 'Impossible de créer le mot-clé.' });
        return;
      }
      const createdTag = res.data;
      if (!availableTags.some((t) => t.id === createdTag.id)) {
        setAvailableTags((prev) => [...prev, createdTag]);
      }
      if (!selectedTagIds.includes(createdTag.id)) {
        setSelectedTagIds((prev) => [...prev, createdTag.id]);
      }
      setNewTagName('');
    } catch {
      setFeedback({ type: 'error', message: 'Erreur technique lors de la création du mot-clé.' });
    } finally {
      setPendingTag(false);
    }
  };

  const toggleTag = (tagId: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]
    );
  };

  const statusBadge = STATUS_LABELS[status];

  return (
    <div className="flex flex-col gap-6">
      {/* Barre supérieure du Studio */}
      <div className="bg-white border-4 border-black rounded-2xl p-4 shadow-[6px_6px_0px_0px_#000000] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/studio"
            className="p-2 border-2 border-black rounded-lg bg-[#F8FAFC] hover:bg-slate-100 text-black"
            title="Retour au Studio"
          >
            <ArrowLeft size={16} />
          </Link>
          <span
            className={`px-3 py-1 border-2 border-black rounded-full text-xs font-extrabold uppercase font-mono ${statusBadge.color}`}
          >
            {statusBadge.label}
          </span>
          {autosaveLabel && (
            <span className="text-xs font-mono font-bold text-slate-500">{autosaveLabel}</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPreviewMode((p) => !p)}
            className="px-3.5 py-2 border-2 border-black rounded-lg bg-white hover:bg-slate-50 text-black font-bold text-xs flex items-center gap-1.5 shadow-[2px_2px_0px_0px_#000000] cursor-pointer"
          >
            {previewMode ? <Edit3 size={14} /> : <Eye size={14} />}
            {previewMode ? 'Éditer' : 'Aperçu'}
          </button>

          <button
            type="button"
            onClick={() => setShowSidebar((s) => !s)}
            className="px-3.5 py-2 border-2 border-black rounded-lg bg-white hover:bg-slate-50 text-black font-bold text-xs flex items-center gap-1.5 shadow-[2px_2px_0px_0px_#000000] cursor-pointer"
          >
            {showSidebar ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
            Métadonnées
          </button>

          {!isReadOnly && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave(false)}
                className="px-4 py-2 border-2 border-black rounded-lg bg-[#E0E7FF] text-[#0E1AD4] hover:bg-[#c7d2fe] font-bold text-xs flex items-center gap-1.5 shadow-[2px_2px_0px_0px_#000000] cursor-pointer disabled:opacity-50"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                {canEditAsAuthorStatus ? 'Enregistrer brouillon' : 'Enregistrer les modifications'}
              </button>

              {canEditAsAuthorStatus && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave(true)}
                  className="px-4 py-2 border-2 border-black rounded-lg bg-[#0E1AD4] text-white hover:bg-[#0c16b3] font-bold text-xs flex items-center gap-1.5 shadow-[2px_2px_0px_0px_#000000] cursor-pointer disabled:opacity-50"
                >
                  <Send size={14} /> Soumettre pour révision
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Retour éditorial en cas de rejet */}
      {status === 'rejected' && initialArticle?.rejectionReason && (
        <div className="bg-red-50 border-4 border-black rounded-2xl p-4 shadow-[4px_4px_0px_0px_#000000] flex items-start gap-3">
          <AlertTriangle size={20} className="text-red-700 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-display font-extrabold text-sm text-red-900">
              Corrections demandées par la rédaction :
            </p>
            <p className="text-sm font-medium text-red-800 mt-1">{initialArticle.rejectionReason}</p>
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`flex items-center gap-2 p-4 border-2 border-black rounded-xl font-bold text-sm shadow-[3px_3px_0px_0px_#000000] ${
            feedback.type === 'success'
              ? 'bg-emerald-100 text-emerald-900'
              : 'bg-red-100 text-red-900'
          }`}
        >
          {feedback.type === 'success' ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Corps en écran partagé */}
      <div className={`grid gap-6 ${showSidebar ? 'lg:grid-cols-[1fr_340px]' : 'grid-cols-1'}`}>
        <div className="flex flex-col gap-5 min-w-0">
          <input
            type="text"
            value={title}
            disabled={isReadOnly}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Titre de votre article..."
            className="w-full px-5 py-4 border-4 border-black rounded-2xl bg-white font-display font-extrabold text-2xl md:text-3xl text-black placeholder-slate-400 shadow-[6px_6px_0px_0px_#000000] focus:outline-none disabled:bg-slate-50"
          />

          {previewMode ? (
            <div className="border-4 border-black rounded-2xl bg-white p-8 shadow-[6px_6px_0px_0px_#000000]">
              {coverImageUrl && (
                <img
                  src={coverImageUrl}
                  alt={coverImageAlt || title}
                  className="w-full max-h-96 object-cover rounded-xl border-2 border-black mb-6"
                />
              )}
              <p className="text-lg font-semibold text-slate-600 mb-6">{excerpt}</p>
              {previewHtml ? (
                <div
                  className="prose prose-slate max-w-none"
                  dangerouslySetInnerHTML={{ __html: previewHtml }}
                />
              ) : (
                <p className="text-sm text-slate-500 italic">
                  Enregistrez votre brouillon pour générer l&apos;aperçu HTML assaini.
                </p>
              )}
            </div>
          ) : (
            <TiptapArticleEditor
              initialContent={contentJson}
              articleId={articleId}
              readOnly={isReadOnly}
              onChange={(nextDoc) => {
                setContentJson(nextDoc);
                setPreviewHtml('');
              }}
              onUploadError={(msg) => setFeedback({ type: 'error', message: msg })}
            />
          )}
        </div>

        {/* Panneau latéral de métadonnées */}
        {showSidebar && (
          <aside className="bg-white border-4 border-black rounded-2xl p-5 shadow-[6px_6px_0px_0px_#000000] flex flex-col gap-5 h-fit">
            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 font-mono mb-2">
                Image de couverture
              </label>
              {coverImageUrl && (
                <img
                  src={coverImageUrl}
                  alt={coverImageAlt || 'Couverture'}
                  className="w-full h-40 object-cover rounded-xl border-2 border-black mb-2"
                />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={isReadOnly || uploadingCover}
                  onClick={() => coverInputRef.current?.click()}
                  className="flex-1 px-3 py-2 border-2 border-black rounded-lg bg-[#F8FAFC] hover:bg-slate-100 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {uploadingCover ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                  Téléverser
                </button>
                {coverImageUrl && !isReadOnly && (
                  <button
                    type="button"
                    onClick={() => setCoverImageUrl('')}
                    className="px-3 py-2 border-2 border-black rounded-lg bg-red-50 text-red-700 font-bold text-xs cursor-pointer"
                  >
                    Retirer
                  </button>
                )}
              </div>
              <input
                ref={coverInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleCoverUpload(file);
                  e.target.value = '';
                }}
              />
              <input
                type="text"
                disabled={isReadOnly}
                value={coverImageAlt}
                onChange={(e) => setCoverImageAlt(e.target.value)}
                placeholder="Texte alternatif (alt)"
                className="w-full mt-2 px-3 py-2 border-2 border-black rounded-lg text-xs font-medium bg-[#F8FAFC]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 font-mono">
                  Résumé / Chapô
                </label>
                <span className="text-[11px] font-mono text-slate-500">
                  {excerpt.length}/4000
                </span>
              </div>
              <textarea
                rows={3}
                maxLength={4000}
                disabled={isReadOnly}
                value={excerpt}
                onChange={(e) => setExcerpt(e.target.value)}
                placeholder="Accroche de 2 à 3 phrases..."
                className="w-full px-3 py-2 border-2 border-black rounded-lg text-sm bg-[#F8FAFC] resize-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 font-mono mb-1.5">
                  Catégorie
                </label>
                <select
                  disabled={isReadOnly}
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full px-2.5 py-2 border-2 border-black rounded-lg text-xs font-bold bg-[#F8FAFC]"
                >
                  <option value="">Sélectionner...</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 font-mono mb-1.5">
                  Langue
                </label>
                <select
                  disabled={isReadOnly}
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as ArticleLanguage)}
                  className="w-full px-2.5 py-2 border-2 border-black rounded-lg text-xs font-bold bg-[#F8FAFC]"
                >
                  <option value="fr">Français (FR)</option>
                  <option value="ht">Kreyòl (HT)</option>
                  <option value="en">English (EN)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 font-mono mb-1.5">
                Mots-clés (Tags)
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {availableTags.map((tag) => {
                  const selected = selectedTagIds.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      disabled={isReadOnly}
                      onClick={() => toggleTag(tag.id)}
                      className={`px-2.5 py-1 border-2 border-black rounded-full text-[11px] font-bold cursor-pointer ${
                        selected ? 'bg-[#0E1AD4] text-white' : 'bg-[#F8FAFC] text-black'
                      }`}
                    >
                      #{tag.name}
                    </button>
                  );
                })}
              </div>
              {!isReadOnly && (
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    disabled={pendingTag}
                    value={newTagName}
                    onChange={(e) => setNewTagName(e.target.value)}
                    placeholder="Nouveau tag..."
                    className="flex-1 px-2.5 py-1.5 border-2 border-black rounded-lg text-xs bg-[#F8FAFC] disabled:opacity-50"
                  />
                  <button
                    type="button"
                    disabled={pendingTag || !newTagName.trim()}
                    onClick={() => void handleCreateTag()}
                    className="px-2.5 py-1.5 border-2 border-black rounded-lg bg-[#E0E7FF] text-[#0E1AD4] font-bold text-xs cursor-pointer disabled:opacity-50"
                    title="Ajouter le tag"
                  >
                    {pendingTag ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 font-mono mb-1.5">
                Slug URL
              </label>
              <input
                type="text"
                disabled={isReadOnly}
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="genere-automatiquement"
                className="w-full px-3 py-2 border-2 border-black rounded-lg text-xs font-mono bg-[#F8FAFC]"
              />
            </div>

            <div className="border-t-2 border-slate-200 pt-4 flex flex-col gap-3">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 font-mono">
                SEO (Optionnel)
              </p>
              <input
                type="text"
                disabled={isReadOnly}
                value={seoTitle}
                onChange={(e) => setSeoTitle(e.target.value)}
                placeholder="Titre SEO personnalisé"
                className="w-full px-3 py-2 border-2 border-black rounded-lg text-xs bg-[#F8FAFC]"
              />
              <textarea
                rows={2}
                disabled={isReadOnly}
                value={seoDescription}
                onChange={(e) => setSeoDescription(e.target.value)}
                placeholder="Méta-description SEO"
                className="w-full px-3 py-2 border-2 border-black rounded-lg text-xs bg-[#F8FAFC] resize-none"
              />
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
