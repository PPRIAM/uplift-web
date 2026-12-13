-- Migration SQL pour le système de publication d'articles d'Ayibuzz Media
-- Exécuter ce script dans l'éditeur SQL de Supabase (idempotent)

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ─── 1. Fonction générique de mise à jour du timestamp updated_at ────────────
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ─── 2. Table des profils utilisateurs (RBAC infalsifiable, 1:1 auth.users) ───
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL DEFAULT 'attendee' CHECK (role IN ('attendee', 'author', 'admin')),
  bio TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  social_links JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_articles_scheduled_published_at CHECK (status <> 'scheduled' OR published_at IS NOT NULL)
);

-- Garantit la présence de la contrainte même si la table existait déjà
ALTER TABLE public.articles DROP CONSTRAINT IF EXISTS chk_articles_scheduled_published_at;
ALTER TABLE public.articles ADD CONSTRAINT chk_articles_scheduled_published_at CHECK (status <> 'scheduled' OR published_at IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_slug ON public.profiles(slug);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ─── 3. Helpers RBAC (SECURITY DEFINER lisant public.profiles) ───────────────
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_author_or_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('author', 'admin')
  );
$$;

-- ─── 4. Génération de slug unique pour les profils auteurs ───────────────────
CREATE OR REPLACE FUNCTION public.generate_unique_profile_slug(base_text TEXT, target_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cleaned TEXT;
  candidate TEXT;
  suffix INTEGER := 1;
BEGIN
  cleaned := lower(regexp_replace(coalesce(nullif(trim(base_text), ''), 'membre'), '[^a-zA-Z0-9]+', '-', 'g'));
  cleaned := trim(both '-' from cleaned);
  IF cleaned = '' THEN
    cleaned := 'membre';
  END IF;

  candidate := cleaned;
  WHILE EXISTS (SELECT 1 FROM public.profiles WHERE slug = candidate AND id <> target_id) LOOP
    suffix := suffix + 1;
    candidate := cleaned || '-' || suffix::text;
  END LOOP;

  RETURN candidate;
END;
$$;

-- ─── 5. Protection anti-élévation de privilège sur public.profiles ───────────
CREATE OR REPLACE FUNCTION public.prevent_profile_role_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role
     OR NEW.email IS DISTINCT FROM OLD.email
     OR NEW.id IS DISTINCT FROM OLD.id THEN
    -- Seul un rôle privilège (SQL Editor / Admin SDK / service_role) ou un admin vérifié peut modifier ces colonnes
    IF NOT (
      current_user IN ('postgres', 'supabase_admin', 'service_role')
      OR coalesce(auth.role(), '') = 'service_role'
      OR public.is_admin()
    ) THEN
      RAISE EXCEPTION 'Modification directe du rôle, de l''email ou de l''identifiant interdite';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_profile_role_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_profile_role_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_profile_role_escalation();

-- ─── 6. Provisionnement automatique du profil lors de l'inscription ──────────
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  computed_name TEXT;
  computed_role TEXT;
  computed_slug TEXT;
BEGIN
  computed_name := coalesce(
    nullif(trim(NEW.raw_user_meta_data->>'name'), ''),
    nullif(trim(NEW.raw_user_meta_data->>'full_name'), ''),
    split_part(coalesce(NEW.email, 'utilisateur@ayibuzz.com'), '@', 1)
  );

  IF lower(coalesce(NEW.email, '')) = 'admin@uplift.io'
     OR coalesce(NEW.raw_app_meta_data->>'role', '') = 'admin' THEN
    computed_role := 'admin';
  ELSE
    computed_role := 'attendee';
  END IF;

  computed_slug := public.generate_unique_profile_slug(computed_name, NEW.id);

  INSERT INTO public.profiles (id, email, full_name, slug, role)
  VALUES (NEW.id, coalesce(NEW.email, ''), computed_name, computed_slug, computed_role)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();

-- ─── 7. Tables de taxonomie (Catégories & Tags) ───────────────────────────────
CREATE TABLE IF NOT EXISTS public.article_categories (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  description TEXT,
  color TEXT NOT NULL DEFAULT '#0E1AD4',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.article_tags (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ─── 8. Table principale des articles ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.articles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  category_id UUID REFERENCES public.article_categories(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  excerpt TEXT NOT NULL DEFAULT '',
  cover_image_url TEXT,
  cover_image_alt TEXT,
  content_json JSONB NOT NULL DEFAULT '{"type":"doc","content":[]}'::jsonb,
  content_html TEXT NOT NULL DEFAULT '',
  content_text TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT 'fr' CHECK (language IN ('fr', 'ht', 'en')),
  reading_time_minutes INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending_review', 'rejected', 'scheduled', 'published', 'archived')),
  rejection_reason TEXT,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  is_featured BOOLEAN NOT NULL DEFAULT false,
  published_at TIMESTAMPTZ,
  seo_title TEXT,
  seo_description TEXT,
  view_count INTEGER NOT NULL DEFAULT 0,
  likes_count INTEGER NOT NULL DEFAULT 0,
  comments_count INTEGER NOT NULL DEFAULT 0,
  search_vector TSVECTOR GENERATED ALWAYS AS (
    setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(excerpt, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(content_text, '')), 'C')
  ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_articles_scheduled_published_at CHECK (status <> 'scheduled' OR published_at IS NOT NULL)
);

-- Garantit la présence de la contrainte même si la table existait déjà
ALTER TABLE public.articles DROP CONSTRAINT IF EXISTS chk_articles_scheduled_published_at;
ALTER TABLE public.articles ADD CONSTRAINT chk_articles_scheduled_published_at CHECK (status <> 'scheduled' OR published_at IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_articles_search_vector ON public.articles USING GIN (search_vector);
CREATE INDEX IF NOT EXISTS idx_articles_live_lookup ON public.articles(status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_articles_author_status ON public.articles(author_id, status);
CREATE INDEX IF NOT EXISTS idx_articles_category_id ON public.articles(category_id);
CREATE INDEX IF NOT EXISTS idx_articles_featured ON public.articles(is_featured, published_at DESC) WHERE is_featured = true;

DROP TRIGGER IF EXISTS trg_articles_updated_at ON public.articles;
CREATE TRIGGER trg_articles_updated_at
  BEFORE UPDATE ON public.articles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.article_tag_map (
  article_id UUID NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  tag_id UUID NOT NULL REFERENCES public.article_tags(id) ON DELETE CASCADE,
  PRIMARY KEY (article_id, tag_id)
);

-- ─── 9. Tables d'engagement (Commentaires, J'aime, Favoris) ───────────────────
CREATE TABLE IF NOT EXISTS public.article_comments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  article_id UUID NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES public.article_comments(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden', 'deleted')),
  moderated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_articles_scheduled_published_at CHECK (status <> 'scheduled' OR published_at IS NOT NULL)
);

-- Garantit la présence de la contrainte même si la table existait déjà
ALTER TABLE public.articles DROP CONSTRAINT IF EXISTS chk_articles_scheduled_published_at;
ALTER TABLE public.articles ADD CONSTRAINT chk_articles_scheduled_published_at CHECK (status <> 'scheduled' OR published_at IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_article_comments_article_status ON public.article_comments(article_id, status, created_at ASC);

DROP TRIGGER IF EXISTS trg_article_comments_updated_at ON public.article_comments;
CREATE TRIGGER trg_article_comments_updated_at
  BEFORE UPDATE ON public.article_comments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Limite la profondeur des réponses à 1 niveau maximum
CREATE OR REPLACE FUNCTION public.enforce_comment_max_depth()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  parent_parent UUID;
BEGIN
  IF NEW.parent_id IS NOT NULL THEN
    SELECT parent_id INTO parent_parent
    FROM public.article_comments
    WHERE id = NEW.parent_id;

    IF parent_parent IS NOT NULL THEN
      RAISE EXCEPTION 'Les réponses imbriquées sont limitées à un seul niveau';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_comment_max_depth ON public.article_comments;
CREATE TRIGGER trg_enforce_comment_max_depth
  BEFORE INSERT OR UPDATE OF parent_id ON public.article_comments
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_comment_max_depth();

CREATE TABLE IF NOT EXISTS public.article_likes (
  article_id UUID NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (article_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.article_bookmarks (
  article_id UUID NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (article_id, user_id)
);

-- ─── 10. Triggers de synchronisation des compteurs ───────────────────────────
CREATE OR REPLACE FUNCTION public.sync_article_likes_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_article_id UUID;
BEGIN
  target_article_id := coalesce(NEW.article_id, OLD.article_id);
  UPDATE public.articles
  SET likes_count = (
    SELECT count(*)::integer FROM public.article_likes WHERE article_id = target_article_id
  )
  WHERE id = target_article_id;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_article_likes_count ON public.article_likes;
CREATE TRIGGER trg_sync_article_likes_count
  AFTER INSERT OR DELETE ON public.article_likes
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_article_likes_count();

CREATE OR REPLACE FUNCTION public.sync_article_comments_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_article_id UUID;
BEGIN
  target_article_id := coalesce(NEW.article_id, OLD.article_id);
  UPDATE public.articles
  SET comments_count = (
    SELECT count(*)::integer
    FROM public.article_comments
    WHERE article_id = target_article_id
      AND status = 'visible'
  )
  WHERE id = target_article_id;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_article_comments_count ON public.article_comments;
CREATE TRIGGER trg_sync_article_comments_count
  AFTER INSERT OR UPDATE OF status OR DELETE ON public.article_comments
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_article_comments_count();

-- ─── 11. Vue publique sécurisée des profils auteurs (sans email) ─────────────
CREATE OR REPLACE VIEW public.public_author_profiles AS
SELECT
  p.id,
  p.full_name,
  p.slug,
  p.bio,
  p.avatar_url,
  p.social_links,
  p.role,
  p.created_at
FROM public.profiles p
WHERE p.role IN ('author', 'admin')
   OR EXISTS (
     SELECT 1
     FROM public.articles a
     WHERE a.author_id = p.id
       AND (a.status = 'published' OR (a.status = 'scheduled' AND a.published_at <= now()))
   );

GRANT SELECT ON public.public_author_profiles TO anon, authenticated;

-- ─── 12. Backfill initial des utilisateurs existants ─────────────────────────
DO $$
DECLARE
  u RECORD;
  base_name TEXT;
  target_role TEXT;
  target_slug TEXT;
BEGIN
  FOR u IN SELECT id, email, raw_user_meta_data, raw_app_meta_data FROM auth.users LOOP
    base_name := coalesce(
      nullif(trim(u.raw_user_meta_data->>'name'), ''),
      nullif(trim(u.raw_user_meta_data->>'full_name'), ''),
      split_part(coalesce(u.email, 'utilisateur@ayibuzz.com'), '@', 1)
    );

    IF lower(coalesce(u.email, '')) = 'admin@uplift.io'
       OR coalesce(u.raw_app_meta_data->>'role', '') = 'admin'
       OR coalesce(u.raw_user_meta_data->>'role', '') = 'admin' THEN
      target_role := 'admin';
    ELSE
      target_role := 'attendee';
    END IF;

    target_slug := public.generate_unique_profile_slug(base_name, u.id);

    INSERT INTO public.profiles (id, email, full_name, slug, role)
    VALUES (u.id, coalesce(u.email, ''), base_name, target_slug, target_role)
    ON CONFLICT (id) DO NOTHING;

    UPDATE auth.users
    SET raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) ||
      jsonb_build_object('role', (SELECT role FROM public.profiles WHERE id = u.id))
    WHERE id = u.id;
  END LOOP;
END;
$$;

-- ─── 13. Activation et politiques RLS ────────────────────────────────────────
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_tag_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_bookmarks ENABLE ROW LEVEL SECURITY;

-- Politiques : public.profiles
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile"
  ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid());

DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
CREATE POLICY "Admins can view all profiles"
  ON public.profiles FOR SELECT TO authenticated
  USING (public.is_admin() = true);

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS "Admins can update any profile" ON public.profiles;
CREATE POLICY "Admins can update any profile"
  ON public.profiles FOR UPDATE TO authenticated
  USING (public.is_admin() = true)
  WITH CHECK (public.is_admin() = true);

-- Politiques : article_categories & article_tags
DROP POLICY IF EXISTS "Public read article_categories" ON public.article_categories;
CREATE POLICY "Public read article_categories"
  ON public.article_categories FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Admins manage article_categories" ON public.article_categories;
CREATE POLICY "Admins manage article_categories"
  ON public.article_categories FOR ALL TO authenticated
  USING (public.is_admin() = true)
  WITH CHECK (public.is_admin() = true);

DROP POLICY IF EXISTS "Public read article_tags" ON public.article_tags;
CREATE POLICY "Public read article_tags"
  ON public.article_tags FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Admins manage article_tags" ON public.article_tags;
CREATE POLICY "Admins manage article_tags"
  ON public.article_tags FOR ALL TO authenticated
  USING (public.is_admin() = true)
  WITH CHECK (public.is_admin() = true);

-- Politiques : articles
DROP POLICY IF EXISTS "Public read live articles" ON public.articles;
CREATE POLICY "Public read live articles"
  ON public.articles FOR SELECT
  USING (status = 'published' OR (status = 'scheduled' AND published_at <= now()));

DROP POLICY IF EXISTS "Authors read own articles" ON public.articles;
CREATE POLICY "Authors read own articles"
  ON public.articles FOR SELECT TO authenticated
  USING (author_id = auth.uid());

DROP POLICY IF EXISTS "Authors insert own drafts" ON public.articles;
CREATE POLICY "Authors insert own drafts"
  ON public.articles FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND public.is_author_or_admin() = true
    AND status IN ('draft', 'pending_review')
  );

DROP POLICY IF EXISTS "Authors update own editable articles" ON public.articles;
CREATE POLICY "Authors update own editable articles"
  ON public.articles FOR UPDATE TO authenticated
  USING (
    author_id = auth.uid()
    AND status IN ('draft', 'rejected', 'pending_review')
  )
  WITH CHECK (
    author_id = auth.uid()
    AND public.is_author_or_admin() = true
    AND status IN ('draft', 'pending_review')
  );

DROP POLICY IF EXISTS "Authors delete own drafts" ON public.articles;
CREATE POLICY "Authors delete own drafts"
  ON public.articles FOR DELETE TO authenticated
  USING (author_id = auth.uid() AND status = 'draft');

DROP POLICY IF EXISTS "Admins manage all articles" ON public.articles;
CREATE POLICY "Admins manage all articles"
  ON public.articles FOR ALL TO authenticated
  USING (public.is_admin() = true)
  WITH CHECK (public.is_admin() = true);

-- Politiques : article_tag_map
DROP POLICY IF EXISTS "Public read article_tag_map for live articles" ON public.article_tag_map;
CREATE POLICY "Public read article_tag_map for live articles"
  ON public.article_tag_map FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.articles a
      WHERE a.id = article_id
        AND (
          a.status = 'published'
          OR (a.status = 'scheduled' AND a.published_at <= now())
          OR a.author_id = auth.uid()
          OR public.is_admin() = true
        )
    )
  );

DROP POLICY IF EXISTS "Authors manage tags on own editable articles" ON public.article_tag_map;
CREATE POLICY "Authors manage tags on own editable articles"
  ON public.article_tag_map FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.articles a
      WHERE a.id = article_id
        AND a.author_id = auth.uid()
        AND a.status IN ('draft', 'rejected', 'pending_review')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.articles a
      WHERE a.id = article_id
        AND a.author_id = auth.uid()
        AND a.status IN ('draft', 'rejected', 'pending_review')
    )
  );

DROP POLICY IF EXISTS "Admins manage article_tag_map" ON public.article_tag_map;
CREATE POLICY "Admins manage article_tag_map"
  ON public.article_tag_map FOR ALL TO authenticated
  USING (public.is_admin() = true)
  WITH CHECK (public.is_admin() = true);

-- Politiques : article_comments
DROP POLICY IF EXISTS "Public read visible comments on live articles" ON public.article_comments;
CREATE POLICY "Public read visible comments on live articles"
  ON public.article_comments FOR SELECT
  USING (
    status = 'visible'
    AND EXISTS (
      SELECT 1 FROM public.articles a
      WHERE a.id = article_id
        AND (a.status = 'published' OR (a.status = 'scheduled' AND a.published_at <= now()))
    )
  );

DROP POLICY IF EXISTS "Authenticated users create comments on live articles" ON public.article_comments;
CREATE POLICY "Authenticated users create comments on live articles"
  ON public.article_comments FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND status = 'visible'
    AND EXISTS (
      SELECT 1 FROM public.articles a
      WHERE a.id = article_id
        AND (a.status = 'published' OR (a.status = 'scheduled' AND a.published_at <= now()))
    )
  );

DROP POLICY IF EXISTS "Users delete own comments" ON public.article_comments;
CREATE POLICY "Users delete own comments"
  ON public.article_comments FOR DELETE TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Admins manage all comments" ON public.article_comments;
CREATE POLICY "Admins manage all comments"
  ON public.article_comments FOR ALL TO authenticated
  USING (public.is_admin() = true)
  WITH CHECK (public.is_admin() = true);

-- Politiques : article_likes & article_bookmarks
DROP POLICY IF EXISTS "Public read article_likes" ON public.article_likes;
CREATE POLICY "Public read article_likes"
  ON public.article_likes FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Users manage own article_likes" ON public.article_likes;
CREATE POLICY "Users manage own article_likes"
  ON public.article_likes FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users delete own article_likes" ON public.article_likes;
CREATE POLICY "Users delete own article_likes"
  ON public.article_likes FOR DELETE TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users read own article_bookmarks" ON public.article_bookmarks;
CREATE POLICY "Users read own article_bookmarks"
  ON public.article_bookmarks FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users insert own article_bookmarks" ON public.article_bookmarks;
CREATE POLICY "Users insert own article_bookmarks"
  ON public.article_bookmarks FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users delete own article_bookmarks" ON public.article_bookmarks;
CREATE POLICY "Users delete own article_bookmarks"
  ON public.article_bookmarks FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- ─── 14. Bucket Storage article-media (lecture publique, écriture serveur) ────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'article-media',
  'article-media',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

DROP POLICY IF EXISTS "Public read access for article-media" ON storage.objects;
CREATE POLICY "Public read access for article-media"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'article-media');
