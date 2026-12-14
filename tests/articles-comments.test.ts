import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateCommentBody,
  groupCommentsIntoThreads,
  type ArticleCommentItem,
} from '../lib/articles/comments.ts';

// Vérifie la validation du corps des commentaires (bornes min/max et nettoyage)
test('validateCommentBody rejette les chaînes vides ou trop longues et nettoie les espaces', () => {
  assert.equal(validateCommentBody('   ').valid, false);
  assert.equal(validateCommentBody('A').valid, false);
  assert.equal(validateCommentBody('x'.repeat(2001)).valid, false);

  const valid = validateCommentBody('  Très bel article sur les Gonaïves !  ');
  assert.equal(valid.valid, true);
  if (valid.valid) {
    assert.equal(valid.body, 'Très bel article sur les Gonaïves !');
  }
});

// Vérifie le regroupement à 1 niveau des commentaires parents et réponses
test('groupCommentsIntoThreads regroupe les réponses sous leur parent dans l ordre chronologique', () => {
  const items: ArticleCommentItem[] = [
    {
      id: 'c2',
      articleId: 'a1',
      parentId: 'c1',
      body: 'Première réponse',
      createdAt: '2026-12-13T10:05:00.000Z',
      author: { id: 'u2', fullName: 'Jean', avatarUrl: null },
      canDelete: false,
    },
    {
      id: 'c1',
      articleId: 'a1',
      parentId: null,
      body: 'Commentaire parent',
      createdAt: '2026-12-13T10:00:00.000Z',
      author: { id: 'u1', fullName: 'Marie', avatarUrl: null },
      canDelete: true,
    },
    {
      id: 'c3',
      articleId: 'a1',
      parentId: 'missing-parent',
      body: 'Réponse orpheline',
      createdAt: '2026-12-13T10:10:00.000Z',
      author: { id: 'u3', fullName: 'Paul', avatarUrl: null },
      canDelete: false,
    },
  ];

  const threads = groupCommentsIntoThreads(items);
  assert.equal(threads.length, 1);
  assert.equal(threads[0].id, 'c1');
  assert.equal(threads[0].replies.length, 1);
  assert.equal(threads[0].replies[0].id, 'c2');
});
