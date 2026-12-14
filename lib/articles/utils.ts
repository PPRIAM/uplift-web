import { z } from 'zod';

/**
 * Vérifie qu'une URL est bien formée et utilise exclusivement le protocole HTTP ou HTTPS.
 */
export function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

// Schéma Zod réutilisable validant une URL HTTP ou HTTPS sûre
export const httpUrlSchema = z.string().trim().refine(isSafeHttpUrl, 'URL HTTP ou HTTPS invalide.');

/**
 * Normalise une chaîne en slug URL propre (minuscules, sans accents, tirets uniquement).
 */
export function normalizeSlug(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120)
    .replace(/-+$/, '');
}
