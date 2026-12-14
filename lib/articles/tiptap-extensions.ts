import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import Youtube from '@tiptap/extension-youtube';
import TextAlign from '@tiptap/extension-text-align';

/**
 * Construit les extensions Tiptap v3 partagées entre le navigateur et le rendu HTML serveur.
 * StarterKit v3 inclut déjà Link et Underline, configurés ici sans duplication.
 */
export function buildBaseArticleExtensions() {
  return [
    StarterKit.configure({
      heading: {
        levels: [2, 3],
      },
      link: {
        openOnClick: false,
        autolink: true,
        HTMLAttributes: {
          rel: 'noopener noreferrer nofollow',
          target: '_blank',
        },
      },
      underline: {},
    }),
    Image.configure({
      inline: false,
      allowBase64: false,
    }),
    Youtube.configure({
      controls: true,
      nocookie: true,
      modestBranding: true,
      allowFullscreen: true,
    }),
    TextAlign.configure({
      types: ['heading', 'paragraph'],
    }),
  ];
}

/**
 * Construit les extensions complètes pour l'éditeur interactif du Studio (incluant Placeholder).
 */
export function buildEditorArticleExtensions(placeholder = 'Rédigez votre histoire ici...') {
  return [
    ...buildBaseArticleExtensions(),
    Placeholder.configure({
      placeholder,
    }),
  ];
}
