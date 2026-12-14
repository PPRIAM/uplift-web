'use client';

import { useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Code,
  Code2,
  Link2,
  ImagePlus,
  SquarePlay,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Undo2,
  Redo2,
  Loader2,
} from 'lucide-react';
import { buildEditorArticleExtensions } from '@/lib/articles/tiptap-extensions';

interface TiptapArticleEditorProps {
  initialContent: Record<string, unknown>;
  articleId?: string;
  readOnly?: boolean;
  onChange: (docJson: Record<string, unknown>) => void;
  onUploadError?: (message: string) => void;
}

interface ToolbarBtnProps {
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}

/**
 * Bouton réutilisable de la barre d'outils Tiptap défini au niveau module
 * pour respecter les règles React 19 ESLint.
 */
function ToolbarBtn({
  active = false,
  disabled = false,
  onClick,
  title,
  children,
}: ToolbarBtnProps) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`p-2 rounded-lg border-2 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
        active
          ? 'bg-[#0E1AD4] text-white border-black shadow-[2px_2px_0px_0px_#000000]'
          : 'bg-white text-black border-transparent hover:border-black hover:bg-slate-50'
      }`}
    >
      {children}
    </button>
  );
}

/**
 * Éditeur WYSIWYG Tiptap pour le Studio Ayibuzz Media.
 * Utilise immediatelyRender: false pour éviter tout décalage d'hydratation Next.js SSR.
 */
export default function TiptapArticleEditor({
  initialContent,
  articleId,
  readOnly = false,
  onChange,
  onUploadError,
}: TiptapArticleEditorProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);

  const editor = useEditor({
    extensions: buildEditorArticleExtensions(),
    content: initialContent,
    editable: !readOnly,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class:
          'prose prose-slate max-w-none min-h-[420px] p-6 focus:outline-none text-[#0F172A] leading-relaxed',
      },
    },
    onUpdate: ({ editor: currentEditor }) => {
      onChange(currentEditor.getJSON() as Record<string, unknown>);
    },
  });

  if (!editor) {
    return (
      <div className="min-h-[480px] border-2 border-black rounded-2xl bg-white p-6 flex items-center justify-center text-sm font-semibold text-slate-500">
        Initialisation de l&apos;éditeur...
      </div>
    );
  }

  // Insère ou modifie un lien hypertexte
  const handleSetLink = () => {
    const previousUrl = editor.getAttributes('link').href || '';
    const url = window.prompt('URL du lien (https://...)', previousUrl);
    if (url === null) return;
    if (url.trim() === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }
    if (!/^https?:\/\//i.test(url.trim())) {
      onUploadError?.('Le lien doit commencer par http:// ou https://');
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run();
  };

  // Insère une vidéo YouTube intégrée
  const handleAddYoutube = () => {
    const url = window.prompt('Collez l\'URL de la vidéo YouTube :');
    if (!url || !url.trim()) return;
    const inserted = editor.commands.setYoutubeVideo({
      src: url.trim(),
      width: 640,
      height: 360,
    });
    if (!inserted) {
      onUploadError?.('URL YouTube invalide. Veuillez coller un lien YouTube valide.');
    }
  };

  // Téléverse une image dans article-media puis l'insère dans le document
  const handleInlineImageSelected = async (file: File) => {
    setUploadingImage(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('scope', 'article');
      if (articleId) formData.append('articleId', articleId);

      const res = await fetch('/api/studio/upload', {
        method: 'POST',
        body: formData,
      });
      const payload = await res.json();

      if (!res.ok || !payload.success || !payload.data?.url) {
        onUploadError?.(payload.error || 'Échec de l\'envoi de l\'image.');
        return;
      }

      const alt = window.prompt('Texte alternatif de l\'image (accessibilité) :', file.name) || '';
      editor.chain().focus().setImage({ src: payload.data.url, alt }).run();
    } catch {
      onUploadError?.('Erreur réseau pendant le téléversement de l\'image.');
    } finally {
      setUploadingImage(false);
    }
  };

  return (
    <div className="border-4 border-black rounded-2xl bg-white shadow-[6px_6px_0px_0px_#000000] overflow-hidden">
      {/* Barre d'outils d'édition */}
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-1 p-3 bg-[#F8FAFC] border-b-2 border-black">
          <ToolbarBtn
            title="Titre H2"
            active={editor.isActive('heading', { level: 2 })}
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          >
            <Heading2 size={16} />
          </ToolbarBtn>
          <ToolbarBtn
            title="Sous-titre H3"
            active={editor.isActive('heading', { level: 3 })}
            onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          >
            <Heading3 size={16} />
          </ToolbarBtn>

          <span className="w-px h-6 bg-slate-300 mx-1" />

          <ToolbarBtn
            title="Gras"
            active={editor.isActive('bold')}
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <Bold size={16} />
          </ToolbarBtn>
          <ToolbarBtn
            title="Italique"
            active={editor.isActive('italic')}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <Italic size={16} />
          </ToolbarBtn>
          <ToolbarBtn
            title="Souligné"
            active={editor.isActive('underline')}
            onClick={() => editor.chain().focus().toggleUnderline().run()}
          >
            <Underline size={16} />
          </ToolbarBtn>
          <ToolbarBtn
            title="Barré"
            active={editor.isActive('strike')}
            onClick={() => editor.chain().focus().toggleStrike().run()}
          >
            <Strikethrough size={16} />
          </ToolbarBtn>

          <span className="w-px h-6 bg-slate-300 mx-1" />

          <ToolbarBtn
            title="Liste à puces"
            active={editor.isActive('bulletList')}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
          >
            <List size={16} />
          </ToolbarBtn>
          <ToolbarBtn
            title="Liste numérotée"
            active={editor.isActive('orderedList')}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
          >
            <ListOrdered size={16} />
          </ToolbarBtn>
          <ToolbarBtn
            title="Citation"
            active={editor.isActive('blockquote')}
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
          >
            <Quote size={16} />
          </ToolbarBtn>
          <ToolbarBtn
            title="Code en ligne"
            active={editor.isActive('code')}
            onClick={() => editor.chain().focus().toggleCode().run()}
          >
            <Code size={16} />
          </ToolbarBtn>
          <ToolbarBtn
            title="Bloc de code"
            active={editor.isActive('codeBlock')}
            onClick={() => editor.chain().focus().toggleCodeBlock().run()}
          >
            <Code2 size={16} />
          </ToolbarBtn>

          <span className="w-px h-6 bg-slate-300 mx-1" />

          <ToolbarBtn
            title="Aligner à gauche"
            active={editor.isActive({ textAlign: 'left' })}
            onClick={() => editor.chain().focus().setTextAlign('left').run()}
          >
            <AlignLeft size={16} />
          </ToolbarBtn>
          <ToolbarBtn
            title="Centrer"
            active={editor.isActive({ textAlign: 'center' })}
            onClick={() => editor.chain().focus().setTextAlign('center').run()}
          >
            <AlignCenter size={16} />
          </ToolbarBtn>
          <ToolbarBtn
            title="Aligner à droite"
            active={editor.isActive({ textAlign: 'right' })}
            onClick={() => editor.chain().focus().setTextAlign('right').run()}
          >
            <AlignRight size={16} />
          </ToolbarBtn>

          <span className="w-px h-6 bg-slate-300 mx-1" />

          <ToolbarBtn title="Lien" active={editor.isActive('link')} onClick={handleSetLink}>
            <Link2 size={16} />
          </ToolbarBtn>
          <ToolbarBtn
            title="Insérer une image"
            disabled={uploadingImage}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploadingImage ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />}
          </ToolbarBtn>
          <ToolbarBtn title="Vidéo YouTube" onClick={handleAddYoutube}>
            <SquarePlay size={16} />
          </ToolbarBtn>

          <span className="w-px h-6 bg-slate-300 mx-1" />

          <ToolbarBtn
            title="Annuler"
            disabled={!editor.can().undo()}
            onClick={() => editor.chain().focus().undo().run()}
          >
            <Undo2 size={16} />
          </ToolbarBtn>
          <ToolbarBtn
            title="Rétablir"
            disabled={!editor.can().redo()}
            onClick={() => editor.chain().focus().redo().run()}
          >
            <Redo2 size={16} />
          </ToolbarBtn>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleInlineImageSelected(file);
              e.target.value = '';
            }}
          />
        </div>
      )}

      {/* Zone de rédaction */}
      <EditorContent editor={editor} />
    </div>
  );
}
