'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Heart, Bookmark, MessageSquare } from 'lucide-react';
import {
  toggleArticleBookmark,
  toggleArticleLike,
} from '@/app/actions/article-engagement-actions';

interface ArticleEngagementBarProps {
  articleId: string;
  articleSlug: string;
  initialLikesCount: number;
  initialCommentsCount: number;
  initialLiked: boolean;
  initialBookmarked: boolean;
  isAuthenticated: boolean;
}

/**
 * Barre d'interactions lecteur (J'aime optimiste, Favori, lien vers les commentaires).
 */
export default function ArticleEngagementBar({
  articleId,
  articleSlug,
  initialLikesCount,
  initialCommentsCount,
  initialLiked,
  initialBookmarked,
  isAuthenticated,
}: ArticleEngagementBarProps) {
  const router = useRouter();
  const [liked, setLiked] = useState(initialLiked);
  const [likesCount, setLikesCount] = useState(initialLikesCount);
  const [bookmarked, setBookmarked] = useState(initialBookmarked);
  const [likeBusy, setLikeBusy] = useState(false);
  const [bookmarkBusy, setBookmarkBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const redirectToLogin = () => {
    router.push(`/auth/login?redirect=${encodeURIComponent(`/articles/${articleSlug}`)}`);
  };

  const handleToggleLike = async () => {
    if (!isAuthenticated) {
      redirectToLogin();
      return;
    }
    if (likeBusy) return;

    const prevLiked = liked;
    const prevCount = likesCount;
    setErrorMsg(null);
    setLiked(!prevLiked);
    setLikesCount(Math.max(0, prevCount + (prevLiked ? -1 : 1)));
    setLikeBusy(true);

    try {
      const res = await toggleArticleLike(articleId);
      if (!res.success || !res.data) {
        setLiked(prevLiked);
        setLikesCount(prevCount);
        setErrorMsg(res.error || 'Action impossible.');
        return;
      }
      setLiked(res.data.liked);
      setLikesCount(res.data.likesCount);
    } catch {
      setLiked(prevLiked);
      setLikesCount(prevCount);
      setErrorMsg('Erreur réseau.');
    } finally {
      setLikeBusy(false);
    }
  };

  const handleToggleBookmark = async () => {
    if (!isAuthenticated) {
      redirectToLogin();
      return;
    }
    if (bookmarkBusy) return;

    const prevBookmarked = bookmarked;
    setErrorMsg(null);
    setBookmarked(!prevBookmarked);
    setBookmarkBusy(true);

    try {
      const res = await toggleArticleBookmark(articleId);
      if (!res.success || !res.data) {
        setBookmarked(prevBookmarked);
        setErrorMsg(res.error || 'Action impossible.');
        return;
      }
      setBookmarked(res.data.bookmarked);
    } catch {
      setBookmarked(prevBookmarked);
      setErrorMsg('Erreur réseau.');
    } finally {
      setBookmarkBusy(false);
    }
  };

  return (
    <div className="my-6 flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void handleToggleLike()}
          disabled={likeBusy}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-[12px] border-[1.5px] border-[#0F172A] text-xs font-bold cursor-pointer transition-all shadow-[3px_3px_0px_#0F172A] ${
            liked
              ? 'bg-red-100 text-red-700'
              : 'bg-white text-[#0F172A] hover:bg-slate-50'
          }`}
        >
          <Heart size={15} fill={liked ? 'currentColor' : 'none'} />
          <span>{likesCount} J&apos;aime</span>
        </button>

        <button
          type="button"
          onClick={() => void handleToggleBookmark()}
          disabled={bookmarkBusy}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-[12px] border-[1.5px] border-[#0F172A] text-xs font-bold cursor-pointer transition-all shadow-[3px_3px_0px_#0F172A] ${
            bookmarked
              ? 'bg-[#E0E7FF] text-[#0E1AD4]'
              : 'bg-white text-[#0F172A] hover:bg-slate-50'
          }`}
        >
          <Bookmark size={15} fill={bookmarked ? 'currentColor' : 'none'} />
          <span>{bookmarked ? 'Enregistré' : 'Sauvegarder'}</span>
        </button>

        <a
          href="#comments"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-[12px] border-[1.5px] border-[#0F172A] bg-white hover:bg-slate-50 text-xs font-bold text-[#0F172A] no-underline shadow-[3px_3px_0px_#0F172A]"
        >
          <MessageSquare size={15} />
          <span>{initialCommentsCount} commentaire{initialCommentsCount > 1 ? 's' : ''}</span>
        </a>
      </div>

      {errorMsg && <p className="text-xs font-semibold text-red-600">{errorMsg}</p>}
    </div>
  );
}
