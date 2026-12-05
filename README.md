# TopG

CBT practice and study materials for FUOYE students, built with React, TypeScript, and Vite.

## Local preview

Requires Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

Without backend environment variables, the development server uses browser-local accounts. Register with your name, email, and password, then select your faculty, department, and level. Existing guest sessions are preserved and can open the login page to switch accounts. Administration is unavailable in local preview. It requires a connected backend and an account explicitly listed as an administrator in Supabase.

The default academic setting is first semester. Student profiles no longer choose the semester. The administrator can open second semester for the school, with optional per-level overrides. First-semester courses stay open for revision. Courses without questions are labelled separately from semester-locked courses. Enrolment and semester checks cover course setup, exam URLs, and challenges.

The Library has Documents, Notes, Exam tips, and Saved filters, course search, a reading view, and PDF downloads. Admins can publish and unpublish PDF documents (up to 20 MB), notes, and tips. Course resources follow enrolment and semester rules even when their question bank has not been published.

## Connect the shared backend

The hosted TopG Supabase project is set up. Keep its connection settings in `.env.local` for local development and in Vercel's Production environment for deployment. Local preview accounts are not live Supabase accounts.

See [the setup and verification guide](supabase/SETUP.md) for the exact connection order.

1. Create or choose a Supabase project. In its SQL editor, run [the migration](supabase/migrations/001_academic_library.sql) once. Apply this before registering users; it creates student profiles, a separate admin allowlist, academic settings and an audit log, course metadata, protected question banks, materials, and a private PDF bucket.
2. If you have the owner's private question bank files, export the reviewed local banks:

   ```sh
   npm run export:content
   ```

   Run the generated `supabase/content.sql` in the SQL editor after the migration. The exporter validates question counts, options, answers, and topic assignments. It currently exports 2,530 questions across 17 banks and 19 catalogue entries. These were imported into TopG's hosted database on 25 October 2026. Re-export and review later changes before publishing.
3. Copy [.env.example](.env.example) to `.env.local`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to the project URL and browser-safe publishable key. The legacy `VITE_SUPABASE_ANON_KEY` remains supported. Never put a service-role or secret key in a `VITE_` variable. Restart Vite after changing these values.
4. Configure Supabase Auth's site URL and allowed redirect URLs for your local and production domains, including `/auth/signin` and `/auth/reset-password`. Configure your email sender for confirmation and password recovery.
5. Register and confirm the owner's account. In the SQL editor, grant that specific account admin access:

   ```sql
   insert into public.admins(user_id)
   select id from auth.users where lower(email) = lower('YOUR_OWNER_EMAIL')
   on conflict do nothing;
   ```

   Sign out and sign in again. There is no student-facing admin role selector and no automatic first-user promotion.
6. Open Administration and save the academic session and active semester. Upload approved materials.
7. Set the same public environment variables on the hosting provider **before building**.

Connected mode uses Supabase Auth, database permissions, and private storage. It never falls back to local questions or local admin rights on a backend failure. Production builds remove development admin access and bundled question banks. A production build without backend configuration does not allow local sign-in or guest access.

The repository's [Vercel configuration](vercel.json) supplies SPA route rewrites.

## Content still needed

The owner's `AdeMEDIA/cbtgm` and `AdeMEDIA/cbt` banks have been merged with the original TopG collection: 2,530 questions, 258 duplicate occurrences removed, and 25 source rows held for review. Seven first-semester banks are available in the hosted database; second-semester access remains controlled by the administrator. CHM101 and MCB102 have no supplied banks. The updated source banks and import report are maintained privately. A browser-local preview only offers the question files available in its checkout.

Run `npm run import:questions` to reproduce the generated local banks and catalog from `content/question-banks/source-records.json`, `import-config.json`, and `review-decisions.json`. This preserves provenance and recalculates topic ranges. Do not edit generated question files directly. Unknown course credits remain zero until confirmed by the owner.

No academic questions or course documents were fabricated. The three built-in exam guides are general study guidance. Structural validation does not establish academic correctness: all banks, answer keys, course titles, topics, and explanations need the owner's subject review before release.

## Data and launch status

Cloud accounts, administrator permissions, semester settings, question banks, and published library materials have backend integration. Existing preview accounts do not automatically become cloud accounts.

Practice history, game history, rewards, streaks, bookmarks, and active-test drafts are still device-local. Cross-device history synchronization, payments/entitlements, and shared rankings are not implemented. Rewards are client-calculated and must not be used as payment or competitive ranking evidence. Exported progress JSON is a local backup for inspection; there is no import interface.

Before selling access, connect and verify the live backend, finish reviewing/importing course content, decide account/history retention and cross-device requirements, and configure any payment access rules. The UI improvements alone are not a completed commercial deployment.

## Verification

```sh
npm test
npm run build
```

The test suite covers local account isolation and migration, result persistence, semester changes and bypass attempts, library visibility and file validation, question structure, and PostgreSQL row-level permissions.

[Database security tests](tests/database-security.test.mjs) run the actual migration and policies in PGlite with minimal Supabase Auth/Storage schema fixtures. They test anonymous/student/admin permissions, level overrides, stale revisions, audit records, private downloads, and unpublishing. These are local database tests, not a substitute for checking the configured Supabase Auth email delivery and Storage service in staging.

Browser QA files under `artifacts/qa/` and generated content SQL are ignored by Git.
