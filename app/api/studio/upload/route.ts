import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { getCurrentUserProfile } from '@/lib/auth/roles';
import { getSupabaseAdmin } from '@/utils/supabase/admin';

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 Mo maximum
const ALLOWED_MIME_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const ArticleIdSchema = z.string().uuid();

/**
 * Vérifie que les octets magiques du tampon correspondent bien au type MIME déclaré.
 */
function matchesImageMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (mimeType === 'image/jpeg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (mimeType === 'image/gif') {
    return (
      buffer.length >= 4 &&
      buffer[0] === 0x47 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x38
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

/**
 * Téléverse une image d'article ou d'avatar auteur vers le bucket Storage 'article-media'.
 */
export async function POST(request: Request) {
  const diagnosticId = 'upl_' + Math.random().toString(36).substring(2, 10);

  try {
    // 1. Vérification unique de l'authentification et du rôle (author ou admin)
    const profile = await getCurrentUserProfile();
    if (!profile) {
      return NextResponse.json(
        { success: false, error: 'Authentification requise.', diagnosticId },
        { status: 401 }
      );
    }

    if (profile.role !== 'author' && profile.role !== 'admin') {
      return NextResponse.json(
        { success: false, error: 'Accès réservé aux auteurs et administrateurs.', diagnosticId },
        { status: 403 }
      );
    }

    // 2. Lecture et validation du FormData
    const formData = await request.formData();
    const file = formData.get('file');
    const scopeRaw = String(formData.get('scope') || 'article');
    const rawArticleIdValue = formData.get('articleId');
    const articleIdRaw = typeof rawArticleIdValue === 'string' ? rawArticleIdValue.trim() : '';

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { success: false, error: 'Aucun fichier image valide fourni.', diagnosticId },
        { status: 400 }
      );
    }

    const ext = ALLOWED_MIME_TYPES[file.type];
    if (!ext) {
      return NextResponse.json(
        {
          success: false,
          error: 'Format non supporté. Utilisez JPG, PNG, WebP ou GIF.',
          diagnosticId,
        },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { success: false, error: 'L\'image dépasse la limite autorisée de 5 Mo.', diagnosticId },
        { status: 400 }
      );
    }

    // 3. Validation des octets magiques du fichier image
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (!matchesImageMagicBytes(buffer, file.type)) {
      return NextResponse.json(
        {
          success: false,
          error: 'Le contenu du fichier ne correspond pas au type d\'image déclaré.',
          diagnosticId,
        },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();

    // 4. Validation du dossier articleId et des droits de propriété si un ID est fourni
    let resolvedArticleFolder = 'drafts';
    if (scopeRaw !== 'avatar' && articleIdRaw && articleIdRaw !== 'drafts' && articleIdRaw !== 'temp') {
      const parsedArticleId = ArticleIdSchema.safeParse(articleIdRaw);
      if (!parsedArticleId.success) {
        return NextResponse.json(
          { success: false, error: 'Identifiant d\'article invalide.', diagnosticId },
          { status: 400 }
        );
      }

      const { data: article, error: articleError } = await supabaseAdmin
        .from('articles')
        .select('id, author_id')
        .eq('id', parsedArticleId.data)
        .maybeSingle();

      if (articleError || !article) {
        return NextResponse.json(
          { success: false, error: 'Article introuvable.', diagnosticId },
          { status: 400 }
        );
      }

      if (article.author_id !== profile.id && profile.role !== 'admin') {
        return NextResponse.json(
          { success: false, error: 'Accès non autorisé à cet article.', diagnosticId },
          { status: 403 }
        );
      }

      resolvedArticleFolder = parsedArticleId.data;
    }

    // 5. Préparation du chemin déterministe dans le bucket article-media
    const fileName = `${randomUUID()}.${ext}`;
    const objectPath =
      scopeRaw === 'avatar'
        ? `avatars/${profile.id}/${fileName}`
        : `articles/${resolvedArticleFolder}/${fileName}`;

    const { error: uploadError } = await supabaseAdmin.storage
      .from('article-media')
      .upload(objectPath, buffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) {
      console.error(`[StudioUpload] Erreur Storage [${diagnosticId}]:`, uploadError);
      return NextResponse.json(
        { success: false, error: 'Échec du téléversement de l\'image.', diagnosticId },
        { status: 500 }
      );
    }

    const { data: publicUrlData } = supabaseAdmin.storage
      .from('article-media')
      .getPublicUrl(objectPath);

    return NextResponse.json({
      success: true,
      data: {
        url: publicUrlData.publicUrl,
        path: objectPath,
      },
    });
  } catch (err) {
    console.error(`[StudioUpload] Exception [${diagnosticId}]:`, err);
    return NextResponse.json(
      { success: false, error: 'Erreur technique lors du téléversement.', diagnosticId },
      { status: 500 }
    );
  }
}
