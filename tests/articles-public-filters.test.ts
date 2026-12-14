import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseArticleListParams,
  buildArticlesQueryString,
  isArticlePubliclyLive,
  formatArticleDateFr,
  buildArticleJsonLd,
  safeJsonLdStringify,
} from '../lib/articles/public-filters.ts';

// Vérifie l'extraction, la normalisation et les bornes des paramètres d'URL /articles
test('parseArticleListParams normalise les filtres et borne page >= 1', () => {
  const parsed = parseArticleListParams({
    q: '  Gonaïves culture  ',
    category: 'Culture & Société',
    tag: 'Jeunesse!',
    lang: 'ht',
    page: '3',
  });

  assert.deepEqual(parsed, {
    q: 'Gonaïves culture',
    category: 'culture-societe',
    tag: 'jeunesse',
    lang: 'ht',
    page: 3,
  });

  const fallback = parseArticleListParams({
    q: '   ',
    category: '',
    lang: 'es',
    page: '-5',
  });

  assert.deepEqual(fallback, {
    q: '',
    category: '',
    tag: '',
    lang: 'all',
    page: 1,
  });
});

// Vérifie la reconstruction d'URL propre sans paramètres par défaut superflus
test('buildArticlesQueryString omet les valeurs vides et page=1', () => {
  assert.equal(
    buildArticlesQueryString({ q: '', category: '', tag: '', lang: 'all', page: 1 }),
    ''
  );
  assert.equal(
    buildArticlesQueryString({ q: 'ayibuzz', category: 'tech', tag: '', lang: 'fr', page: 2 }),
    '?q=ayibuzz&category=tech&lang=fr&page=2'
  );
});

// Vérifie le prédicat zéro-cron de visibilité publique des articles
test('isArticlePubliclyLive respecte published et scheduled <= now()', () => {
  const now = Date.parse('2026-12-13T18:00:00.000Z');

  assert.equal(isArticlePubliclyLive('published', '2026-12-10T10:00:00.000Z', now), true);
  assert.equal(isArticlePubliclyLive('scheduled', '2026-12-13T17:59:59.000Z', now), true);
  assert.equal(isArticlePubliclyLive('scheduled', '2026-12-13T18:00:00.000Z', now), true);
  assert.equal(isArticlePubliclyLive('scheduled', '2026-12-13T18:00:01.000Z', now), false);
  assert.equal(isArticlePubliclyLive('scheduled', null, now), false);
  assert.equal(isArticlePubliclyLive('draft', '2026-12-10T10:00:00.000Z', now), false);
  assert.equal(isArticlePubliclyLive('pending_review', null, now), false);
  assert.equal(isArticlePubliclyLive('archived', '2026-12-10T10:00:00.000Z', now), false);
});

// Vérifie le formatage de date en français et la tolérance aux dates nulles
test('formatArticleDateFr formate proprement et gère null', () => {
  assert.equal(formatArticleDateFr(null), '');
  assert.equal(formatArticleDateFr('invalid-date'), '');
  const formatted = formatArticleDateFr('2026-12-13T15:00:00.000Z');
  assert.equal(formatted.includes('2026'), true);
});

// Vérifie la construction JSON-LD Article et l'échappement XSS de </script>
test('buildArticleJsonLd et safeJsonLdStringify échappent les chevrons', () => {
  const jsonLd = buildArticleJsonLd({
    title: 'Histoire </script><script>alert(1)</script>',
    excerpt: 'Résumé éditorial',
    slug: 'histoire-ayibuzz',
    coverImageUrl: 'https://cdn.example.com/cover.jpg',
    publishedAt: '2026-12-13T12:00:00.000Z',
    updatedAt: '2026-12-13T13:00:00.000Z',
    language: 'fr',
    authorName: 'Marc Antoine',
    authorSlug: 'marc-antoine',
  });

  assert.equal(jsonLd['@type'], 'Article');
  assert.equal(jsonLd.mainEntityOfPage['@id'], 'https://ayibuzz-media.com/articles/histoire-ayibuzz');
  assert.equal(jsonLd.author.url, 'https://ayibuzz-media.com/authors/marc-antoine');

  const serialized = safeJsonLdStringify(jsonLd);
  assert.equal(serialized.includes('</script>'), false);
  assert.equal(serialized.includes('\\u003c/script>'), true);
});
