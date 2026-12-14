import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { verifyAuthorOrAdmin, verifyAuthenticatedUser } from '@/lib/auth/roles';
import { getSupabaseAdmin } from '@/utils/supabase/admin';

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 Mo maximum
const ALLOWED_MIME_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

/**
 * Téléverse une image d'article ou d'avatar auteur vers le bucket Storage 'article-media'.
 */
export async function POST(request: Request) {
  const diagnosticId = 'upl_' + Math.random().toString(36).substring(2, 10);

  try {
    // 1. Vérification d'authentification et de rôle (author ou admin uniquement)
    const userAuth = await verifyAuthenticatedUser();
    if (!userAuth.authorized) {
      return NextResponse.json(
        { success: false, error: 'Authentification requise.', diagnosticId },
        { status: 401 }
      );
    }

    const roleAuth = await verifyAuthorOrAdmin();
    if (!roleAuth.authorized) {
      return NextResponse.json(
        { success: false, error: roleAuth.error, diagnosticId },
        { status: 403 }
      );
    }

    // 2. Lecture et validation du FormData
    const formData = await request.formData();
    const file = formData.get('file');
    const scopeRaw = String(formData.get('scope') || 'article');
    const articleIdRaw = String(formData.get('articleId') || 'temp').replace(/[^a-zA-Z0-9_-]/g, '');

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

    // 3. Préparation du chemin déterministe dans le bucket article-media
    const fileName = `${randomUUID()}.${ext}`;
    const objectPath =
      scopeRaw === 'avatar'
        ? `avatars/${roleAuth.profile.id}/${fileName}`
        : `articles/${articleIdRaw || 'drafts'}/${fileName}`;

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const supabaseAdmin = getSupabaseAdmin();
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
