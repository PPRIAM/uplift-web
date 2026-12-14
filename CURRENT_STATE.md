# CURRENT STATE — Ayibuzz Media (`uplift-web`)

**Last Updated:** 2026-12-14  
**Active Initiative:** Article Publishing System (`uplift-web`)  
**Current Branch:** `feat/article-publishing-system`  
**Current Phase:** Article Publishing System Complete (Milestones 1–4 Implemented & Code-Verified)

---

## 1. Repository Snapshot
- **Core Stack:** Next.js `16.2.2`, React `19.2.4`, TypeScript `5`, Tailwind CSS `4`, Supabase (`@supabase/ssr`, `@supabase/supabase-js`), Prisma `6.19.3`, Zustand `5`, Zod `4`, Resend `6`, Puppeteer `22`.
- **Existing Implemented Areas:**
  - Public event portal (`/`, `/events`, `/events/[id]`, `/speakers`, `/speakers/[id]`, `/speakers/apply`, `/about`, `/live`, `/replay`, `/my-reservations`).
  - Admin portal (`/admin/*` for events, sessions, speakers, speaker applications, reservations, tickets, sponsors, email campaigns/templates, scanner, analytics, users).
  - Pre-existing uncommitted workspace changes present in git working tree (Highlight.io & LaunchDarkly integrations — untouched by Article System implementation).

---

## 2. Article Publishing System Status
- **Brainstorming & Architecture:** Complete (Option A approved).
- **Specification:** [2026-12-13-article-publishing-system-design.md](./docs/superpowers/specs/2026-12-13-article-publishing-system-design.md) approved.
- **Milestone 1 Plan:** [2026-12-13-milestone-1-foundation-rbac.md](./docs/superpowers/plans/2026-12-13-milestone-1-foundation-rbac.md).
- **Milestone 1 Status:** 100% Complete & Live in Supabase on branch `feat/article-publishing-system` (latest commit `084673e`). Both `supabase_schema_articles.sql` and `scripts/verify-articles-rls.sql` verified passing by Boss in Supabase SQL Editor.
- **Milestone 2 Plan:** [2026-12-13-milestone-2-studio-editor-admin.md](./docs/superpowers/plans/2026-12-13-milestone-2-studio-editor-admin.md).
- **Milestone 2 Status:** Complete & Verified on branch `feat/article-publishing-system` (code commit `0d99da5`).
  - Unit tests (`node --experimental-strip-types --test tests/auth-role-policy.test.ts tests/articles-content-workflow.test.ts`): `12/12` pass (`8` content/workflow + `4` auth/RBAC).
  - `npx next typegen`: exited `0`.
  - `npx tsc --noEmit`: exited `0`.
  - Targeted `npx eslint` on all 17 Milestone 2 files: exited `0` (`0` errors, `4` `@next/next/no-img-element` warnings in `app/admin/articles/page.tsx`, `app/studio/profile/page.tsx`, and `components/studio/ArticleEditorForm.tsx`).
  - `npm run build`: exited `1` in this offline environment solely because `next/font` failed to fetch Google Fonts `Outfit` (`https://fonts.googleapis.com/css2?family=Outfit:wght@100..900&display=swap`) in `app/layout.tsx`.
  - Dependency note: `package.json` and `package-lock.json` remain unstaged in the working tree with Tiptap v3 (`^3.35.2`) and `sanitize-html` (`^2.18.2`, `@types/sanitize-html` `^2.16.2`) alongside pre-existing LaunchDarkly dependencies.
- **Milestone 3 Plan:** [2026-12-13-milestone-3-public-reader-seo.md](./docs/superpowers/plans/2026-12-13-milestone-3-public-reader-seo.md).
- **Milestone 3 Status:** Complete & Verified on branch `feat/article-publishing-system` (code commit `6c92905`).
  - Unit tests (`node --experimental-strip-types --test tests/auth-role-policy.test.ts tests/articles-content-workflow.test.ts tests/articles-public-filters.test.ts`): `17/17` pass (`5` public-filters + `8` content/workflow + `4` auth/RBAC).
  - `npx next typegen`: exited `0`.
  - `npx tsc --noEmit`: exited `0`.
  - Targeted `npx eslint` across all 11 new Milestone 3 files: exited `0` (`0` errors, `8` `@next/next/no-img-element` warnings); `app/page.tsx` retains `2` pre-existing `no-explicit-any` errors on untouched lines `165-166`.
  - `npm run build`: exited `1` offline solely on Google Font `Outfit` (`app/layout.tsx`).
- **Milestone 4 Plan:** [2026-12-13-milestone-4-engagement-moderation.md](./docs/superpowers/plans/2026-12-13-milestone-4-engagement-moderation.md).
- **Milestone 4 Status:** Complete & Verified on branch `feat/article-publishing-system`.
  - Pure comment validation/threading helpers + TDD tests (`lib/articles/comments.ts`, `tests/articles-comments.test.ts`).
  - Rate-limited Server Actions (`app/actions/article-engagement-actions.ts`, `app/actions/article-comment-actions.ts`) with root-delete soft-delete cascade on child replies so DB counters stay accurate.
  - Public UI (`components/articles/ArticleEngagementBar.tsx`, `components/articles/ArticleCommentsSection.tsx`, `app/articles/[slug]/page.tsx`), protected `/saved` bookmarks library (`app/saved/page.tsx`, `components/articles/SavedArticlesClient.tsx`), and `Mes favoris` links in `components/Navbar.tsx`.
  - Admin Comment Moderation tab (`components/admin/AdminCommentsModerationTab.tsx`, `app/admin/articles/page.tsx`).
  - Turbopack bundling fix (`lib/articles/utils.ts` + `serverExternalPackages: ['@tiptap/html', 'happy-dom']` in `next.config.ts`) eliminating all `happy-dom` / Node built-in client & server bundling errors.
  - E2E Playwright/Puppeteer workflow suite authored (`e2e-tests/articles-workflow.mjs`; syntax checked via `node --check`, ready to run against `npm run dev` with live Supabase access).
  - Final checks: `19/19` unit tests pass, `node --check e2e-tests/articles-workflow.mjs` exits `0`, `npx next typegen` exits `0`, `npx tsc --noEmit` exits `0`, targeted `npx eslint` exits `0` (`0` errors, `10` `@next/next/no-img-element` warnings), and `npm run build` exits `1` offline solely fetching Google Fonts `Outfit` in `app/layout.tsx` (zero Article System or `happy-dom` build errors).
- **Next Gate:** Boss can optionally run `node e2e-tests/articles-workflow.mjs` against a running local dev server, reconcile `package.json`/`package-lock.json` for Tiptap v3 + `sanitize-html`, and open a PR / merge `feat/article-publishing-system` into `main`.
