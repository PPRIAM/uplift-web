'use client';

import { useState } from 'react';
import { Link2, Check, Share2 } from 'lucide-react';

interface ArticleShareBarProps {
  title: string;
  slug: string;
}

/**
 * Barre d'actions de partage social et copie du lien canonique de l'article.
 */
export default function ArticleShareBar({ title, slug }: ArticleShareBarProps) {
  const [copied, setCopied] = useState(false);

  const shareUrl = `https://ayibuzz-media.com/articles/${slug}`;
  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedTitle = encodeURIComponent(title);

  const handleCopy = async () => {
    try {
      const currentUrl = typeof window !== 'undefined' ? window.location.href : shareUrl;
      await navigator.clipboard.writeText(currentUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-slate-500 mr-1">
        <Share2 size={14} /> Partager :
      </span>

      <button
        type="button"
        onClick={() => void handleCopy()}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] border-[1.5px] border-[#0F172A] bg-white hover:bg-slate-50 text-xs font-bold text-[#0F172A] cursor-pointer shadow-[2px_2px_0px_#0F172A]"
      >
        {copied ? <Check size={14} className="text-emerald-700" /> : <Link2 size={14} />}
        {copied ? 'Lien copié' : 'Copier le lien'}
      </button>

      <a
        href={`https://wa.me/?text=${encodedTitle}%20${encodedUrl}`}
        target="_blank"
        rel="noopener noreferrer"
        className="px-3 py-1.5 rounded-[10px] border-[1.5px] border-[#0F172A] bg-emerald-100 hover:bg-emerald-200 text-xs font-bold text-[#0F172A] no-underline shadow-[2px_2px_0px_#0F172A]"
      >
        WhatsApp
      </a>

      <a
        href={`https://twitter.com/intent/tweet?text=${encodedTitle}&url=${encodedUrl}`}
        target="_blank"
        rel="noopener noreferrer"
        className="px-3 py-1.5 rounded-[10px] border-[1.5px] border-[#0F172A] bg-[#E0E7FF] hover:bg-[#c7d2fe] text-xs font-bold text-[#0E1AD4] no-underline shadow-[2px_2px_0px_#0F172A]"
      >
        X / Twitter
      </a>

      <a
        href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
        target="_blank"
        rel="noopener noreferrer"
        className="px-3 py-1.5 rounded-[10px] border-[1.5px] border-[#0F172A] bg-white hover:bg-slate-50 text-xs font-bold text-[#0F172A] no-underline shadow-[2px_2px_0px_#0F172A]"
      >
        Facebook
      </a>
    </div>
  );
}
