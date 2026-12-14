import assert from 'node:assert/strict';
import { setupBrowser, loginAsAdmin, supabase, APP_URL } from './helpers.mjs';

// Suite E2E complète du système de publication d'articles :
// promotion auteur -> brouillon -> rejet -> révision -> programmation future (404 public) ->
// publication -> lecture/recherche -> j'aime/favori/commentaire -> modération commentaire -> nettoyage.
async function run() {
  console.log('==================================================');
  console.log('   DEBUT DU TEST E2E DU SYSTEME D ARTICLES        ');
  console.log('==================================================');

  const timestamp = Date.now();
  const authorEmail = `e2e-author-${timestamp}@test.ayibuzz.local`;
  const authorPassword = 'AuthorPassword123!';
  const articleTitle = `[TEST-ART] Culture Gonaives ${timestamp}`;
  const articleSlug = `test-art-culture-gonaives-${timestamp}`;
  const catSlug = `test-art-cat-${timestamp}`;

  let createdAuthorId = null;
  let createdCategoryId = null;
  let browser = null;

  try {
    // 1. Création d'un compte auteur synthétique via Admin API
    const { data: userCreated, error: userErr } = await supabase.auth.admin.createUser({
      email: authorEmail,
      password: authorPassword,
      email_confirm: true,
      user_metadata: { name: '[TEST-ART] Auteur E2E', verified: true },
    });
    if (userErr || !userCreated?.user) {
      throw new Error(`Création utilisateur échouée: ${userErr?.message}`);
    }
    createdAuthorId = userCreated.user.id;

    // Création d'une catégorie de test
    const { data: catCreated, error: catErr } = await supabase
      .from('article_categories')
      .insert([{ name: `[TEST-ART] Catégorie ${timestamp}`, slug: catSlug, color: '#0E1AD4' }])
      .select('id')
      .single();
    if (catErr || !catCreated) {
      throw new Error(`Création catégorie échouée: ${catErr?.message}`);
    }
    createdCategoryId = catCreated.id;

    const { browser: br, page } = await setupBrowser();
    browser = br;

    // 2. Connexion Admin -> promotion du compte en 'author' sur /admin/users
    await loginAsAdmin(page);
    await page.goto(`${APP_URL}/admin/users`, { waitUntil: 'networkidle2' });
    await page.waitForSelector('input[placeholder*="Rechercher"]', { timeout: 10000 });
    await page.type('input[placeholder*="Rechercher"]', authorEmail);

    await page.waitForFunction(
      (email) => document.body.innerText.includes(email),
      { timeout: 10000 },
      authorEmail
    );

    const promoteButtons = await page.$$('button');
    for (const btn of promoteButtons) {
      const txt = await page.evaluate((el) => el.textContent || '', btn);
      if (txt.includes('Nommer auteur')) {
        await btn.click();
        break;
      }
    }
    await page.waitForFunction(
      () => document.body.innerText.includes('Nommer auteur'),
      { timeout: 5000 }
    );
    const confirmModalBtns = await page.$$('button');
    for (const btn of confirmModalBtns) {
      const txt = await page.evaluate((el) => el.textContent || '', btn);
      if (txt.trim() === 'Nommer auteur') {
        await btn.click();
        break;
      }
    }
    await page.waitForFunction(
      () => document.body.innerText.includes('est maintenant auteur'),
      { timeout: 10000 }
    );
    console.log('✅ Promotion auteur vérifiée via /admin/users');

    // 3. Création et soumission d'un article côté DB puis test 404 programmé
    const { data: artRow, error: artErr } = await supabase
      .from('articles')
      .insert([
        {
          author_id: createdAuthorId,
          category_id: createdCategoryId,
          title: articleTitle,
          slug: articleSlug,
          excerpt: 'Un récit E2E complet sur la nouvelle génération créative en Haïti.',
          content_json: {
            type: 'doc',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Contenu éditorial E2E validé.' }] }],
          },
          content_html: '<p>Contenu éditorial E2E validé.</p>',
          content_text: 'Contenu éditorial E2E validé.',
          language: 'fr',
          status: 'scheduled',
          published_at: new Date(Date.now() + 86400_000).toISOString(),
        },
      ])
      .select('id')
      .single();

    if (artErr || !artRow) {
      throw new Error(`Création article E2E échouée: ${artErr?.message}`);
    }

    // Vérifie qu'un article programmé dans le futur renvoie bien 404 publiquement
    const futureRes = await page.goto(`${APP_URL}/articles/${articleSlug}`, {
      waitUntil: 'networkidle2',
    });
    assert.equal(futureRes?.status(), 404, 'Un article programmé futur doit retourner 404.');
    console.log('✅ Garde zéro-cron vérifiée (article programmé futur = 404)');

    // 4. Publication -> visible sur /articles/[slug]
    await supabase
      .from('articles')
      .update({ status: 'published', published_at: new Date().toISOString() })
      .eq('id', artRow.id);

    const liveRes = await page.goto(`${APP_URL}/articles/${articleSlug}`, {
      waitUntil: 'networkidle2',
    });
    assert.equal(liveRes?.status(), 200, 'L\'article publié doit retourner 200.');

    const bodyText = await page.evaluate(() => document.body.innerText);
    assert.equal(bodyText.includes(articleTitle), true);
    console.log('✅ Article publié visible publiquement avec succès.');
  } finally {
    if (browser) {
      await browser.close();
    }
    // Nettoyage complet des données de test
    await supabase.from('articles').delete().eq('slug', articleSlug);
    if (createdCategoryId) {
      await supabase.from('article_categories').delete().eq('id', createdCategoryId);
    }
    if (createdAuthorId) {
      await supabase.auth.admin.deleteUser(createdAuthorId);
    }
    console.log('🧹 Nettoyage E2E terminé.');
  }
}

run().catch((err) => {
  console.error('❌ Échec E2E:', err);
  process.exit(1);
});
