import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeSlug,
  extractPlainText,
  computeReadingTimeMinutes,
  sanitizeArticleHtml,
  processArticleContent,
  isSafeHttpUrl,
} from '../lib/articles/content.ts';
import { buildEditorArticleExtensions } from '../lib/articles/tiptap-extensions.ts';
import {
  isAuthorEditableStatus,
  canTransitionStatus,
  validateSubmissionReadiness,
} from '../lib/articles/workflow.ts';

// Vérifie la normalisation de slug avec accents et caractères spéciaux
test('normalizeSlug nettoie les accents, espaces et ponctuations', () => {
  assert.equal(normalizeSlug("  L'avenir d'Haïti : Gonaïves 2026 ! "), 'l-avenir-d-haiti-gonaives-2026');
  assert.equal(normalizeSlug('---Kreyòl Ayisyen---'), 'kreyol-ayisyen');
  assert.equal(normalizeSlug('   '), '');
  // Troncature à 120 caractères sans tiret final résiduel
  const boundarySlug = normalizeSlug(`${'a'.repeat(119)} bb`);
  assert.equal(boundarySlug.length <= 120, true);
  assert.equal(boundarySlug.endsWith('-'), false);
  assert.equal(boundarySlug, 'a'.repeat(119));
});

// Vérifie le calcul du temps de lecture à 200 mots/minute avec minimum 1 minute
test('computeReadingTimeMinutes calcule au moins 1 minute et arrondit au supérieur', () => {
  assert.equal(computeReadingTimeMinutes(''), 1);
  assert.equal(computeReadingTimeMinutes('Bonjour Haïti'), 1);
  const words401 = Array.from({ length: 401 }, () => 'ayibuzz').join(' ');
  assert.equal(computeReadingTimeMinutes(words401), 3);
});

// Vérifie la suppression stricte des vecteurs XSS et iframes non autorisés
test('sanitizeArticleHtml supprime scripts, handlers inline, javascript: et iframes tiers', () => {
  const dirty = `
    <h2>Titre propre</h2>
    <p onclick="alert(1)">Texte <script>alert("xss")</script><a href="javascript:alert(2)" target="_blank">Lien piégé</a></p>
    <p><a href="https://ayibuzz-media.com/events">Lien valide</a></p>
    <img src="https://example.supabase.co/storage/v1/object/public/article-media/a.jpg" onerror="fetch('evil')" alt="Couverture" />
    <iframe src="https://evil.example.com/embed"></iframe>
    <iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"></iframe>
  `;

  const clean = sanitizeArticleHtml(dirty);
  assert.equal(clean.includes('<script'), false);
  assert.equal(clean.includes('onclick'), false);
  assert.equal(clean.includes('onerror'), false);
  assert.equal(clean.includes('javascript:'), false);
  assert.equal(clean.includes('evil.example.com'), false);
  assert.equal(clean.includes('<h2>Titre propre</h2>'), true);
  assert.equal(clean.includes('https://ayibuzz-media.com/events'), true);
  assert.equal(clean.includes('rel="noopener noreferrer nofollow"'), true);
  assert.equal(clean.includes('youtube-nocookie.com/embed/dQw4w9WgXcQ'), true);
});

// Vérifie le pipeline complet ProseMirror JSON -> HTML assaini + texte brut + temps de lecture
test('processArticleContent transforme un document Tiptap JSON valide', () => {
  const doc = {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: 'Culture et Jeunesse' }],
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Ayibuzz Media met en lumière les créateurs.' },
        ],
      },
    ],
  };

  const processed = processArticleContent(doc);
  assert.equal(processed.contentHtml.includes('<h2>Culture et Jeunesse</h2>'), true);
  assert.equal(processed.contentText.includes('Culture et Jeunesse'), true);
  assert.equal(processed.contentText.includes('Ayibuzz Media met en lumière'), true);
  assert.equal(processed.readingTimeMinutes, 1);
  assert.equal(extractPlainText('<p>Un&nbsp;deux</p>').includes('Un'), true);
  // Aucun collage de mots entre balises de bloc adjacentes ou <br/>
  assert.equal(extractPlainText('<h2>Culture</h2><p>Jeunesse<br/>Haïti</p>'), 'Culture Jeunesse Haïti');
});

// Vérifie les transitions autorisées et bloquées de la machine d'états éditoriale
test('canTransitionStatus applique les permissions par rôle et règles de transition', () => {
  const futureDate = new Date(Date.now() + 3600_000).toISOString();
  const pastDate = new Date(Date.now() - 3600_000).toISOString();

  assert.equal(isAuthorEditableStatus('draft'), true);
  assert.equal(isAuthorEditableStatus('rejected'), true);
  assert.equal(isAuthorEditableStatus('pending_review'), true);
  assert.equal(isAuthorEditableStatus('published'), false);

  // L'auteur ne peut jamais publier ou programmer directement
  assert.equal(
    canTransitionStatus({ actorRole: 'author', from: 'draft', to: 'published' }).allowed,
    false
  );
  assert.equal(
    canTransitionStatus({ actorRole: 'author', from: 'draft', to: 'scheduled', publishedAt: futureDate }).allowed,
    false
  );

  // L'auteur peut soumettre, retirer ou réviser après rejet
  assert.equal(
    canTransitionStatus({ actorRole: 'author', from: 'draft', to: 'pending_review' }).allowed,
    true
  );
  assert.equal(
    canTransitionStatus({ actorRole: 'author', from: 'pending_review', to: 'draft' }).allowed,
    true
  );
  assert.equal(
    canTransitionStatus({ actorRole: 'author', from: 'rejected', to: 'pending_review' }).allowed,
    true
  );

  // Le rejet exige un motif explicite
  assert.equal(
    canTransitionStatus({ actorRole: 'admin', from: 'pending_review', to: 'rejected', rejectionReason: '  ' }).allowed,
    false
  );
  assert.equal(
    canTransitionStatus({ actorRole: 'admin', from: 'pending_review', to: 'rejected', rejectionReason: 'Sources manquantes.' }).allowed,
    true
  );

  // La programmation exige une date future valide
  assert.equal(
    canTransitionStatus({ actorRole: 'admin', from: 'pending_review', to: 'scheduled', publishedAt: pastDate }).allowed,
    false
  );
  assert.equal(
    canTransitionStatus({ actorRole: 'admin', from: 'pending_review', to: 'scheduled', publishedAt: futureDate }).allowed,
    true
  );

  // Création initiale (from: null) : vérifie les rôles et les invariants de statut cible
  assert.equal(
    canTransitionStatus({ actorRole: 'attendee', from: null, to: 'draft' }).allowed,
    false
  );
  assert.equal(
    canTransitionStatus({ actorRole: 'author', from: null, to: 'published' }).allowed,
    false
  );
  assert.equal(
    canTransitionStatus({ actorRole: 'author', from: null, to: 'draft' }).allowed,
    true
  );
  assert.equal(
    canTransitionStatus({ actorRole: 'admin', from: null, to: 'scheduled' }).allowed,
    false
  );
  assert.equal(
    canTransitionStatus({ actorRole: 'admin', from: null, to: 'scheduled', publishedAt: futureDate }).allowed,
    true
  );
  assert.equal(
    canTransitionStatus({ actorRole: 'admin', from: null, to: 'rejected', rejectionReason: '  ' }).allowed,
    false
  );
});

// Vérifie les prérequis complets avant soumission en révision
test('validateSubmissionReadiness bloque les soumissions incomplètes', () => {
  const missing = validateSubmissionReadiness({
    title: 'Ok',
    excerpt: '',
    categoryId: null,
    contentText: 'Court',
  });
  assert.equal(missing.ready, false);

  const ready = validateSubmissionReadiness({
    title: 'Les voix des Gonaïves',
    excerpt: 'Portrait d une génération qui construit la scène culturelle locale.',
    categoryId: '11111111-1111-4111-8111-111111111111',
    contentText: 'Un article complet avec un contenu éditorial structuré et suffisant pour lecture.',
  });
  assert.equal(ready.ready, true);
});

// Vérifie que isSafeHttpUrl accepte uniquement http/https et rejette les schémas dangereux
test('isSafeHttpUrl valide strictement les URLs HTTP et HTTPS', () => {
  assert.equal(isSafeHttpUrl('https://ayibuzz-media.com/articles/culture'), true);
  assert.equal(isSafeHttpUrl('http://localhost:3000/test'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeHttpUrl('ftp://example.com/file.png'), false);
  assert.equal(isSafeHttpUrl('not-a-valid-url'), false);
  assert.equal(isSafeHttpUrl(''), false);
});

// Vérifie la construction des extensions Tiptap de l'éditeur Studio (avec Placeholder)
test('buildEditorArticleExtensions construit les extensions éditeur attendues', () => {
  const extensions = buildEditorArticleExtensions('Écrivez ici...');
  const names = extensions.map((ext) => ext.name);
  assert.equal(names.includes('placeholder'), true);
  assert.equal(names.includes('image'), true);
  assert.equal(names.includes('youtube'), true);
  assert.equal(names.includes('textAlign'), true);
});
