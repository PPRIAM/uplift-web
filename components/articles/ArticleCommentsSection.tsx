'use client';

import { useState } from 'react';
import Link from 'next/link';
import { MessageSquare, Reply, Send, Trash2, Loader2 } from 'lucide-react';
import {
  createArticleComment,
  deleteOwnComment,
} from '@/app/actions/article-comment-actions';
import {
  groupCommentsIntoThreads,
  type ArticleCommentItem,
} from '@/lib/articles/comments';
import { formatArticleDateFr } from '@/lib/articles/public-filters';
import { isSafeHttpUrl } from '@/lib/articles/content';

interface ArticleCommentsSectionProps {
  articleId: string;
  articleSlug: string;
  initialComments: ArticleCommentItem[];
  isAuthenticated: boolean;
}

/**
 * Fil de commentaires avec publication immédiate et réponses à 1 niveau.
 */
export default function ArticleCommentsSection({
  articleId,
  articleSlug,
  initialComments,
  isAuthenticated,
}: ArticleCommentsSectionProps) {
  const [comments, setComments] = useState<ArticleCommentItem[]>(initialComments);
  const [body, setBody] = useState('');
  const [replyTargetId, setReplyTargetId] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const threads = groupCommentsIntoThreads(comments);

  const handleSubmit = async (e: React.FormEvent, parentId: string | null = null) => {
    e.preventDefault();
    if (submitting) return;
    const text = parentId ? replyBody : body;
    if (!text.trim()) return;

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await createArticleComment({
        articleId,
        parentId,
        body: text,
      });

      if (!res.success || !res.data) {
        setErrorMsg(res.error || 'Impossible de publier le commentaire.');
        return;
      }

      setComments((prev) => [...prev, res.data!]);
      if (parentId) {
        setReplyBody('');
        setReplyTargetId(null);
      } else {
        setBody('');
      }
    } catch {
      setErrorMsg('Erreur réseau lors de l\'envoi du commentaire.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    if (deletingId) return;
    setDeletingId(commentId);
    setErrorMsg(null);
    try {
      const res = await deleteOwnComment(commentId);
      if (!res.success) {
        setErrorMsg(res.error || 'Suppression impossible.');
        return;
      }
      setComments((prev) => prev.filter((c) => c.id !== commentId && c.parentId !== commentId));
    } catch {
      setErrorMsg('Erreur réseau lors de la suppression.');
    } finally {
      setDeletingId(null);
    }
  };

  const renderAvatar = (name: string, avatarUrl: string | null) => {
    const safeUrl = avatarUrl && isSafeHttpUrl(avatarUrl) ? avatarUrl : null;
    return (
      <div className="w-8 h-8 rounded-full border border-[#0F172A] bg-[#E0E7FF] overflow-hidden flex items-center justify-center font-bold text-xs text-[#0E1AD4] flex-shrink-0">
        {safeUrl ? (
          <img src={safeUrl} alt={name} className="w-full h-full object-cover" />
        ) : (
          name[0]?.toUpperCase() || 'M'
        )}
      </div>
    );
  };

  return (
    <section
      id="comments"
      className="mt-10 bg-white border-[1.5px] border-[#0F172A] rounded-[20px] p-6 md:p-8 shadow-[4px_4px_0px_#0F172A]"
    >
      <h2 className="font-heading text-2xl font-bold text-[#0F172A] flex items-center gap-2 mb-6">
        <MessageSquare size={22} className="text-[#0E1AD4]" />
        Commentaires ({comments.length})
      </h2>

      {errorMsg && (
        <div className="mb-4 p-3 rounded-xl border border-red-400 bg-red-50 text-xs font-bold text-red-800">
          {errorMsg}
        </div>
      )}

      {isAuthenticated ? (
        <form onSubmit={(e) => void handleSubmit(e, null)} className="mb-8">
          <textarea
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Partagez votre avis avec la communauté..."
            className="w-full p-3.5 rounded-[12px] border-[1.5px] border-[#0F172A] bg-[#F8FAFC] text-sm focus:outline-none resize-none"
          />
          <div className="flex justify-end mt-2.5">
            <button
              type="submit"
              disabled={submitting || body.trim().length < 2}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-[10px] border-[1.5px] border-[#0F172A] bg-[#0E1AD4] text-white text-xs font-bold cursor-pointer shadow-[2px_2px_0px_#0F172A] disabled:opacity-50"
            >
              {submitting ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              Publier
            </button>
          </div>
        </form>
      ) : (
        <div className="mb-8 p-5 rounded-[14px] border border-[#0F172A] bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm font-medium text-slate-700">
            Connectez-vous pour rejoindre la discussion.
          </p>
          <Link
            href={`/auth/login?redirect=${encodeURIComponent(`/articles/${articleSlug}#comments`)}`}
            className="px-4 py-2 rounded-[10px] border-[1.5px] border-[#0F172A] bg-[#0E1AD4] text-white text-xs font-bold no-underline shadow-[2px_2px_0px_#0F172A] w-fit"
          >
            Se connecter
          </Link>
        </div>
      )}

      {threads.length === 0 ? (
        <p className="text-sm text-slate-500 text-center py-6">
          Aucun commentaire pour le moment. Soyez le premier à réagir !
        </p>
      ) : (
        <div className="flex flex-col gap-5">
          {threads.map((thread) => (
            <div key={thread.id} className="border-b border-slate-200 pb-5 last:border-none last:pb-0">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  {renderAvatar(thread.author.fullName, thread.author.avatarUrl)}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#0F172A]">
                        {thread.author.fullName}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        {formatArticleDateFr(thread.createdAt)}
                      </span>
                    </div>
                    <p className="text-sm text-slate-700 mt-1 whitespace-pre-line">{thread.body}</p>

                    <div className="flex items-center gap-3 mt-2">
                      {isAuthenticated && (
                        <button
                          type="button"
                          onClick={() => {
                            setReplyTargetId(replyTargetId === thread.id ? null : thread.id);
                            setReplyBody('');
                          }}
                          className="inline-flex items-center gap-1 text-xs font-bold text-[#0E1AD4] bg-transparent border-none cursor-pointer p-0"
                        >
                          <Reply size={13} /> Répondre
                        </button>
                      )}
                      {thread.canDelete && (
                        <button
                          type="button"
                          disabled={deletingId === thread.id}
                          onClick={() => void handleDelete(thread.id)}
                          className="inline-flex items-center gap-1 text-xs font-bold text-red-600 bg-transparent border-none cursor-pointer p-0"
                        >
                          <Trash2 size={13} /> Supprimer
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Formulaire de réponse à 1 niveau */}
              {replyTargetId === thread.id && (
                <form
                  onSubmit={(e) => void handleSubmit(e, thread.id)}
                  className="mt-3 ml-11 flex flex-col gap-2"
                >
                  <textarea
                    rows={2}
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder={`Répondre à ${thread.author.fullName}...`}
                    className="w-full p-2.5 rounded-[10px] border border-[#0F172A] bg-[#F8FAFC] text-xs resize-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setReplyTargetId(null)}
                      className="px-3 py-1 rounded-[8px] border border-[#0F172A] bg-white text-xs font-bold cursor-pointer"
                    >
                      Annuler
                    </button>
                    <button
                      type="submit"
                      disabled={submitting || replyBody.trim().length < 2}
                      className="px-3 py-1 rounded-[8px] border border-[#0F172A] bg-[#0E1AD4] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      Envoyer
                    </button>
                  </div>
                </form>
              )}

              {/* Réponses associées */}
              {thread.replies.length > 0 && (
                <div className="mt-3 ml-8 pl-4 border-l-2 border-slate-200 flex flex-col gap-3">
                  {thread.replies.map((reply) => (
                    <div key={reply.id} className="flex items-start gap-2.5">
                      {renderAvatar(reply.author.fullName, reply.author.avatarUrl)}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-[#0F172A]">
                            {reply.author.fullName}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500">
                            {formatArticleDateFr(reply.createdAt)}
                          </span>
                        </div>
                        <p className="text-xs md:text-sm text-slate-700 mt-0.5 whitespace-pre-line">
                          {reply.body}
                        </p>
                        {reply.canDelete && (
                          <button
                            type="button"
                            disabled={deletingId === reply.id}
                            onClick={() => void handleDelete(reply.id)}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-red-600 bg-transparent border-none cursor-pointer p-0 mt-1"
                          >
                            <Trash2 size={12} /> Supprimer
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
