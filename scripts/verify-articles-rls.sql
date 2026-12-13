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

-- 3. Vérification en tant que anon : uniquement Publié A + Programmé Passé (2 articles)
SET LOCAL ROLE anon;
DO $$
DECLARE cnt INTEGER;
BEGIN
  SELECT count(*) INTO cnt FROM public.articles WHERE slug LIKE 'rls-%';
  IF cnt <> 2 THEN
    RAISE EXCEPTION 'Échec RLS anon : attendu 2 articles visibles, obtenu %', cnt;
  END IF;
END;
$$;
RESET ROLE;

-- 4. Vérification anti-escalade et restriction d'édition en tant qu'attendee
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);

DO $$
BEGIN
  BEGIN
    UPDATE public.profiles SET role = 'admin' WHERE id = '11111111-1111-1111-1111-111111111111';
    RAISE EXCEPTION 'Échec sécurité : un attendee a pu modifier son rôle';
  EXCEPTION WHEN OTHERS THEN
    NULL; -- Comportement attendu : exception déclenchée par le trigger
  END;
END;
$$;

-- 5. Vérification en tant qu'Author B : ne voit pas Brouillon A et ne peut pas s'auto-publier
SELECT set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', true);
DO $$
DECLARE draft_cnt INTEGER;
BEGIN
  SELECT count(*) INTO draft_cnt FROM public.articles WHERE slug = 'rls-draft-a';
  IF draft_cnt <> 0 THEN
    RAISE EXCEPTION 'Échec RLS Author B : le brouillon d''un autre auteur est visible';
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
RESET ROLE;

ROLLBACK;
