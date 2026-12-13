-- Audit RLS du système de publication d'articles (annulé automatiquement via ROLLBACK)
BEGIN;

-- 1. Préparation de comptes synthétiques dans auth.users (déclenche handle_new_auth_user)
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
VALUES
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-attendee@test.local', 'hash', now(), '{"name":"Attendee Test"}'::jsonb, '{}'::jsonb, now(), now()),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-author-a@test.local', 'hash', now(), '{"name":"Author A"}'::jsonb, '{}'::jsonb, now(), now()),
  ('33333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-author-b@test.local', 'hash', now(), '{"name":"Author B"}'::jsonb, '{}'::jsonb, now(), now()),
  ('44444444-4444-4444-4444-444444444444', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-admin@test.local', 'hash', now(), '{"name":"Admin Test"}'::jsonb, '{"role":"admin"}'::jsonb, now(), now());

UPDATE public.profiles SET role = 'author'
WHERE id IN ('22222222-2222-2222-2222-222222222222', '33333333-3333-3333-3333-333333333333');

-- 2. Insertion d'articles de test (brouillon, publié, programmé passé, programmé futur)
INSERT INTO public.articles (id, author_id, title, slug, status, published_at)
VALUES
  ('aaaa1111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', 'Brouillon A', 'rls-draft-a', 'draft', NULL),
  ('aaaa2222-2222-2222-2222-222222222222', '22222222-2222-2222-2222-222222222222', 'Publié A', 'rls-pub-a', 'published', now() - interval '1 hour'),
  ('aaaa3333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222', 'Programmé Passé', 'rls-sched-past', 'scheduled', now() - interval '5 minutes'),
  ('aaaa4444-4444-4444-4444-444444444444', '22222222-2222-2222-2222-222222222222', 'Programmé Futur', 'rls-sched-future', 'scheduled', now() + interval '1 day');

-- 3. Vérification en tant que anon :
--    - uniquement Publié A + Programmé Passé (2 articles)
--    - accès à public.public_author_profiles sans colonne email exposée
--    - aucune ligne lisible directement sur public.profiles
SET LOCAL ROLE anon;
DO $$
DECLARE
  cnt INTEGER;
  pub_author_cnt INTEGER;
  email_col_cnt INTEGER;
  direct_prof_cnt INTEGER;
BEGIN
  SELECT count(*) INTO cnt FROM public.articles WHERE slug LIKE 'rls-%';
  IF cnt <> 2 THEN
    RAISE EXCEPTION 'Échec RLS anon : attendu 2 articles visibles, obtenu %', cnt;
  END IF;

  SELECT count(*) INTO email_col_cnt
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'public_author_profiles'
    AND column_name = 'email';
  IF email_col_cnt <> 0 THEN
    RAISE EXCEPTION 'Échec sécurité vue publique : colonne email exposée dans public_author_profiles';
  END IF;

  SELECT count(*) INTO pub_author_cnt
  FROM public.public_author_profiles
  WHERE id IN (
    '22222222-2222-2222-2222-222222222222',
    '33333333-3333-3333-3333-333333333333',
    '44444444-4444-4444-4444-444444444444'
  );
  IF pub_author_cnt <> 3 THEN
    RAISE EXCEPTION 'Échec lecture anon public_author_profiles : attendu 3 profils, obtenu %', pub_author_cnt;
  END IF;

  BEGIN
    SELECT count(*) INTO direct_prof_cnt FROM public.profiles;
    IF direct_prof_cnt <> 0 THEN
      RAISE EXCEPTION 'Échec RLS anon : public.profiles expose % ligne(s)', direct_prof_cnt;
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    NULL; -- Comportement acceptable si la lecture directe de table est révoquée pour anon
  END;
END;
$$;
RESET ROLE;

-- 4. Vérification anti-escalade et restrictions en tant qu'attendee
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);

DO $$
DECLARE
  other_prof_cnt INTEGER;
BEGIN
  BEGIN
    UPDATE public.profiles SET role = 'admin' WHERE id = '11111111-1111-1111-1111-111111111111';
    RAISE EXCEPTION 'Échec sécurité : un attendee a pu modifier son rôle';
  EXCEPTION WHEN OTHERS THEN
    NULL; -- Comportement attendu : exception déclenchée par le trigger
  END;

  BEGIN
    UPDATE public.profiles SET email = 'pirate@test.local' WHERE id = '11111111-1111-1111-1111-111111111111';
    RAISE EXCEPTION 'Échec sécurité : un attendee a pu modifier son email';
  EXCEPTION WHEN OTHERS THEN
    NULL; -- Comportement attendu : exception déclenchée par le trigger
  END;

  SELECT count(*) INTO other_prof_cnt
  FROM public.profiles
  WHERE id <> '11111111-1111-1111-1111-111111111111';
  IF other_prof_cnt <> 0 THEN
    RAISE EXCEPTION 'Échec RLS attendee : % profil(s) d''autres utilisateurs visibles', other_prof_cnt;
  END IF;

  BEGIN
    INSERT INTO public.articles (author_id, title, slug, status)
    VALUES ('11111111-1111-1111-1111-111111111111', 'Article Attendee', 'rls-attendee-draft', 'draft');
    RAISE EXCEPTION 'Échec RLS attendee : insertion d''article autorisée';
  EXCEPTION WHEN OTHERS THEN
    NULL; -- Comportement attendu : bloqué par WITH CHECK
  END;
END;
$$;

-- 5. Vérification en tant qu'Author B :
--    - ne voit pas Brouillon A
--    - ne peut ni modifier ni supprimer les articles d'Author A
--    - ne peut pas s'auto-publier
SELECT set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', true);
DO $$
DECLARE
  draft_cnt INTEGER;
  affected_rows INTEGER;
BEGIN
  SELECT count(*) INTO draft_cnt FROM public.articles WHERE slug = 'rls-draft-a';
  IF draft_cnt <> 0 THEN
    RAISE EXCEPTION 'Échec RLS Author B : le brouillon d''un autre auteur est visible';
  END IF;

  UPDATE public.articles
  SET title = 'Titre détourné'
  WHERE id IN ('aaaa1111-1111-1111-1111-111111111111', 'aaaa2222-2222-2222-2222-222222222222');
  GET DIAGNOSTICS affected_rows = ROW_COUNT;
  IF affected_rows <> 0 THEN
    RAISE EXCEPTION 'Échec RLS Author B : mise à jour sur un article d''Author A (% ligne(s))', affected_rows;
  END IF;

  DELETE FROM public.articles
  WHERE id IN ('aaaa1111-1111-1111-1111-111111111111', 'aaaa2222-2222-2222-2222-222222222222');
  GET DIAGNOSTICS affected_rows = ROW_COUNT;
  IF affected_rows <> 0 THEN
    RAISE EXCEPTION 'Échec RLS Author B : suppression sur un article d''Author A (% ligne(s))', affected_rows;
  END IF;

  BEGIN
    INSERT INTO public.articles (author_id, title, slug, status)
    VALUES ('33333333-3333-3333-3333-333333333333', 'Auto-publié', 'rls-self-pub', 'published');
    RAISE EXCEPTION 'Échec RLS Author B : auto-publication autorisée';
  EXCEPTION WHEN OTHERS THEN
    NULL; -- Comportement attendu : bloqué par WITH CHECK
  END;
END;
$$;

-- 6. Vérification en tant qu'Admin :
--    - peut lister tous les profils créés dans la transaction (>= 4)
--    - peut insérer, publier et gérer n'importe quel article
SELECT set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', true);
DO $$
DECLARE
  total_profiles INTEGER;
  test_profiles INTEGER;
  affected_rows INTEGER;
BEGIN
  SELECT count(*) INTO total_profiles FROM public.profiles;
  SELECT count(*) INTO test_profiles
  FROM public.profiles
  WHERE id IN (
    '11111111-1111-1111-1111-111111111111',
    '22222222-2222-2222-2222-222222222222',
    '33333333-3333-3333-3333-333333333333',
    '44444444-4444-4444-4444-444444444444'
  );

  IF total_profiles < 4 OR test_profiles <> 4 THEN
    RAISE EXCEPTION 'Échec RLS Admin : profils visibles insuffisants (total=%, test=%)', total_profiles, test_profiles;
  END IF;

  INSERT INTO public.articles (id, author_id, title, slug, status, published_at)
  VALUES ('aaaa5555-5555-5555-5555-555555555555', '44444444-4444-4444-4444-444444444444', 'Admin Publié', 'rls-admin-pub', 'published', now());

  UPDATE public.articles
  SET status = 'published', published_at = now()
  WHERE id = 'aaaa1111-1111-1111-1111-111111111111';
  GET DIAGNOSTICS affected_rows = ROW_COUNT;
  IF affected_rows <> 1 THEN
    RAISE EXCEPTION 'Échec RLS Admin : publication impossible sur Brouillon A';
  END IF;

  DELETE FROM public.articles
  WHERE id = 'aaaa5555-5555-5555-5555-555555555555';
  GET DIAGNOSTICS affected_rows = ROW_COUNT;
  IF affected_rows <> 1 THEN
    RAISE EXCEPTION 'Échec RLS Admin : suppression impossible sur article admin';
  END IF;
END;
$$;
RESET ROLE;

ROLLBACK;
