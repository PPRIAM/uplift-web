import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidRole,
  resolveEffectiveRole,
  evaluateRouteAccess,
  canManageTargetRole,
} from '../lib/auth/role-policy.ts';

// Vérifie la validation stricte des rôles autorisés
test('isValidRole accepte uniquement attendee, author et admin', () => {
  assert.equal(isValidRole('attendee'), true);
  assert.equal(isValidRole('author'), true);
  assert.equal(isValidRole('admin'), true);
  assert.equal(isValidRole('reader'), false);
  assert.equal(isValidRole('superadmin'), false);
  assert.equal(isValidRole(null), false);
});

// Vérifie la résolution du rôle effectif sans jamais faire confiance aux métadonnées utilisateur mutables
test('resolveEffectiveRole priorise profil DB, admin@uplift.io et app_metadata', () => {
  assert.equal(
    resolveEffectiveRole({ email: 'admin@uplift.io', appMetadataRole: 'attendee', profileRole: 'attendee' }),
    'admin'
  );
  assert.equal(
    resolveEffectiveRole({ email: '  ADMIN@Uplift.IO  ', appMetadataRole: 'attendee', profileRole: 'attendee' }),
    'admin'
  );
  assert.equal(
    resolveEffectiveRole({ email: 'writer@ayibuzz.com', appMetadataRole: 'attendee', profileRole: 'author' }),
    'author'
  );
  assert.equal(
    resolveEffectiveRole({ email: 'writer@ayibuzz.com', appMetadataRole: 'author', profileRole: null }),
    'author'
  );
  assert.equal(
    resolveEffectiveRole({ email: 'guest@ayibuzz.com', appMetadataRole: 'invalid', profileRole: undefined }),
    'attendee'
  );
});

// Vérifie la protection des routes publiques, authentifiées, studio et admin
test('evaluateRouteAccess applique les barrières par route et rôle', () => {
  // Routes publiques et frontières négatives de préfixe
  assert.deepEqual(evaluateRouteAccess('/articles', null), { allowed: true });
  assert.deepEqual(evaluateRouteAccess('/articles/mon-slug', null), { allowed: true });
  assert.deepEqual(evaluateRouteAccess('/admin-other', null), { allowed: true });
  assert.deepEqual(evaluateRouteAccess('/studio-public', null), { allowed: true });
  assert.deepEqual(evaluateRouteAccess('/saved-items', null), { allowed: true });

  // Routes authentifiées (/live, /replay, /saved)
  assert.deepEqual(evaluateRouteAccess('/saved', null), { allowed: false, redirectTo: '/auth/login' });
  assert.deepEqual(evaluateRouteAccess('/live', null), { allowed: false, redirectTo: '/auth/login' });
  assert.deepEqual(evaluateRouteAccess('/replay', null), { allowed: false, redirectTo: '/auth/login' });
  assert.deepEqual(evaluateRouteAccess('/live', 'attendee'), { allowed: true });
  assert.deepEqual(evaluateRouteAccess('/replay', 'attendee'), { allowed: true });
  assert.deepEqual(evaluateRouteAccess('/saved', 'attendee'), { allowed: true });

  // Espace auteur (/studio)
  assert.deepEqual(evaluateRouteAccess('/studio', null), { allowed: false, redirectTo: '/auth/login' });
  assert.deepEqual(evaluateRouteAccess('/studio/new', 'attendee'), {
    allowed: false,
    redirectTo: '/unauthorized',
    reason: 'studio',
  });
  assert.deepEqual(evaluateRouteAccess('/studio/new', 'author'), { allowed: true });
  assert.deepEqual(evaluateRouteAccess('/studio', 'admin'), { allowed: true });

  // Espace admin (/admin)
  assert.deepEqual(evaluateRouteAccess('/admin', null), { allowed: false, redirectTo: '/auth/login' });
  assert.deepEqual(evaluateRouteAccess('/admin/users', 'author'), {
    allowed: false,
    redirectTo: '/unauthorized',
    reason: 'admin',
  });
  assert.deepEqual(evaluateRouteAccess('/admin/users', 'admin'), { allowed: true });
});

// Vérifie les règles métier de gestion des rôles par l'administrateur
test('canManageTargetRole protège contre auto-modification et modification d un autre admin', () => {
  assert.deepEqual(
    canManageTargetRole({
      actorId: 'admin-1',
      actorRole: 'admin',
      targetId: 'user-2',
      targetCurrentRole: 'attendee',
      nextRole: 'author',
    }),
    { allowed: true }
  );

  assert.deepEqual(
    canManageTargetRole({
      actorId: 'admin-1',
      actorRole: 'admin',
      targetId: 'user-2',
      targetCurrentRole: 'author',
      nextRole: 'attendee',
    }),
    { allowed: true }
  );

  const selfChange = canManageTargetRole({
    actorId: 'admin-1',
    actorRole: 'admin',
    targetId: 'admin-1',
    targetCurrentRole: 'admin',
    nextRole: 'author',
  });
  assert.equal(selfChange.allowed, false);

  const adminTarget = canManageTargetRole({
    actorId: 'admin-1',
    actorRole: 'admin',
    targetId: 'admin-2',
    targetCurrentRole: 'admin',
    nextRole: 'author',
  });
  assert.equal(adminTarget.allowed, false);

  const promoteToAdmin = canManageTargetRole({
    actorId: 'admin-1',
    actorRole: 'admin',
    targetId: 'user-2',
    targetCurrentRole: 'author',
    nextRole: 'admin',
  });
  assert.equal(promoteToAdmin.allowed, false);

  const nonAdminActor = canManageTargetRole({
    actorId: 'author-1',
    actorRole: 'author',
    targetId: 'user-2',
    targetCurrentRole: 'attendee',
    nextRole: 'author',
  });
  assert.equal(nonAdminActor.allowed, false);
});
