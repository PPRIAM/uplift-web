# TASKS — Article Publishing System

**Status:** Milestone 2 Complete & Verified — Ready for Milestone 3 Planning  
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
- [ ] Build public query helpers in `lib/articles/queries.ts` using live predicate
- [ ] Build `/articles` (featured lead card, category/tag/language filters, full-text search, pagination)
- [ ] Build `/articles/[slug]` (reading view, author bio card, related articles, share actions, OpenGraph, `schema.org/Article` JSON-LD)
- [ ] Build `/authors/[slug]` public author page
- [ ] Add *"À la une — Articles"* spotlight to `app/page.tsx` and `components/HomePageClient.tsx`
- [ ] Update `components/Navbar.tsx` (`Articles`, `Mon Studio`, `Mes Favoris`)
- [ ] Extend `app/sitemap.ts` with live articles and active authors
- [ ] Verify Milestone 3 (`tsc`, `lint`, `build`, scheduled-article 404 check)

## Milestone 4 — Reader Engagement & Comment Moderation
- [ ] Implement like & bookmark Server Actions with `lib/rateLimit.ts` protection
- [ ] Add interactive like & bookmark UI on `/articles/[slug]`
- [ ] Build `/saved` reader bookmarks page
- [ ] Implement 1-level threaded comments UI + Server Actions on `/articles/[slug]`
- [ ] Add Comment Moderation tab to `/admin/articles`
- [ ] Write and run E2E test suite (`e2e-tests/articles-workflow.mjs`)
- [ ] Final full verification (`tsc`, `lint`, `build`, E2E)
