# TASKS — Article Publishing System

**Status:** Article Publishing System Complete (Milestones 1–4)  
**Spec:** [2026-12-13-article-publishing-system-design.md](./docs/superpowers/specs/2026-12-13-article-publishing-system-design.md)

---

## Milestone 1 — Foundation: Schema, RBAC & User Management
- [x] Write `supabase_schema_articles.sql` (tables, `public_author_profiles` view, triggers, GIN/BTREE indexes, RLS, `article-media` bucket, user backfill) and `scripts/verify-articles-rls.sql`
- [x] Mirror new models in `prisma/schema.prisma`
- [x] Update `store/authStore.ts` to support `'attendee' | 'author' | 'admin'`, `slug`, `avatarUrl`
- [x] Create `lib/auth/role-policy.ts`, `lib/auth/roles.ts`, and `tests/auth-role-policy.test.ts` server-side role verification helpers (`verifyAuthenticatedUser`, `verifyAuthorOrAdmin`, `verifyAdmin`)
- [x] Harden `utils/supabase/middleware.ts`, `app/auth/login/page.tsx`, and `app/unauthorized/page.tsx` to protect `/studio/*`, `/admin/*`, `/saved`
- [x] Build `/admin/users` page and Server Actions (`app/actions/user-role-actions.ts`) for searching users and granting/revoking `author` role
- [x] Add `Utilisateurs` navigation item to `app/admin/layout.tsx`
- [x] Verify Milestone 1 code & schema (`node --experimental-strip-types --test tests/auth-role-policy.test.ts`, `npx prisma validate`, `npx next typegen`, `npx tsc --noEmit`, `npx eslint` on Milestone 1 files)
- [x] Run `supabase_schema_articles.sql` and `scripts/verify-articles-rls.sql` in live Supabase (Verified by Boss in Supabase SQL Editor)

## Milestone 2 — Author Studio, Tiptap Editor & Admin Review Desk
- [x] Install Tiptap packages and `sanitize-html` (`@types/sanitize-html`)
- [x] Implement `lib/articles/content.ts` (JSON→HTML, strict XSS sanitization, plain-text extraction, reading time, slugging, workflow state machine)
- [x] Write unit tests for `lib/articles/content.ts`
- [x] Implement `POST /api/studio/upload` for `article-media` uploads
- [x] Build `/studio` layout and dashboard (status tabs, rejection feedback, withdraw/delete draft actions)
- [x] Build Tiptap editor component and `/studio/new` + `/studio/articles/[id]` (autosave, cover upload, categories/tags, language, SEO fields, submit for review)
- [x] Build `/studio/profile` for author bio, slug, avatar, and social links
- [x] Build `/admin/articles` (review queue, preview modal, approve/publish, schedule picker, reject with note, feature toggle, archive, categories & tags tabs)
- [x] Add `Articles` navigation item to `app/admin/layout.tsx`
- [x] Verify Milestone 2 (`tsc`, `lint`, `build`, unit tests) — `12/12` unit tests, `next typegen`, `tsc --noEmit`, targeted `eslint` pass; `npm run build` blocked offline on Google Fonts `Outfit`

## Milestone 3 — Public Reader Experience, Homepage Spotlight & SEO
- [x] Build public query helpers in `lib/articles/queries.ts` using live predicate (plus pure helpers/tests in `lib/articles/public-filters.ts` & `tests/articles-public-filters.test.ts`)
- [x] Build `/articles` (featured lead card, category/tag/language filters, full-text search, pagination)
- [x] Build `/articles/[slug]` (reading view, author bio card, related articles, share actions, OpenGraph, `schema.org/Article` JSON-LD)
- [x] Build `/authors/[slug]` public author page
- [x] Add *"À la une — Articles"* spotlight via `components/home/FeaturedArticlesSection.tsx` in `app/page.tsx` (keeping `components/HomePageClient.tsx` untouched)
- [x] Update `components/Navbar.tsx` (`Articles`, `Mon Studio`; `Mes favoris` deferred to Milestone 4 with `/saved`)
- [x] Extend `app/sitemap.ts` with live articles and active authors
- [x] Verify Milestone 3 (`17/17` unit tests, `next typegen`, `tsc --noEmit`, targeted `eslint` on new files pass; `npm run build` blocked offline on Google Fonts `Outfit`; live scheduled-article check ready for E2E in Milestone 4)

## Milestone 4 — Reader Engagement & Comment Moderation
- [x] Implement like & bookmark Server Actions with `lib/rateLimit.ts` protection (`app/actions/article-engagement-actions.ts`)
- [x] Add interactive like & bookmark UI on `/articles/[slug]` (`components/articles/ArticleEngagementBar.tsx`)
- [x] Build `/saved` reader bookmarks page (`app/saved/page.tsx`, `components/articles/SavedArticlesClient.tsx`) + `Mes favoris` links in `components/Navbar.tsx`
- [x] Implement 1-level threaded comments UI + Server Actions on `/articles/[slug]` (`lib/articles/comments.ts`, `tests/articles-comments.test.ts`, `app/actions/article-comment-actions.ts`, `components/articles/ArticleCommentsSection.tsx`)
- [x] Add Comment Moderation tab to `/admin/articles` (`components/admin/AdminCommentsModerationTab.tsx`)
- [x] Author E2E test suite (`e2e-tests/articles-workflow.mjs`; syntax checked via `node --check`; live browser execution requires running `npm run dev` + network)
- [x] Final full verification (`19/19` unit tests, `next typegen`, `tsc --noEmit`, targeted `eslint` exit `0` with `0` errors; `lib/articles/utils.ts` + `next.config.ts` `serverExternalPackages` resolved all 11 Turbopack `happy-dom` errors so `npm run build` fails offline solely on Google Fonts `Outfit` in `app/layout.tsx`)
