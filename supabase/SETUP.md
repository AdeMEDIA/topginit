# Connect TopG to Supabase

## Current status

Setup checkpoint (25 October 2026):

- The hosted **TopG** project is healthy in Ireland and accessible through the connected Supabase plugin.
- Project reference: `znfgjrckfmdcsydrkzpd`. API URL: `https://znfgjrckfmdcsydrkzpd.supabase.co`.
- The owner ran `001_academic_library.sql`. All seven hosted tables, their row-level security policies, the new-user profile trigger, and the private PDF bucket have now been verified. Do not rerun this migration.
- [002_setup_hardening.sql](migrations/002_setup_hardening.sql) has been applied through the plugin. It restricts the internal automatic-RLS helper and adds the two foreign-key indexes; the automatic-RLS event trigger remains enabled.
- `.env.local` contains the verified project URL and browser-safe publishable key, is ignored by Git, and is loaded by the running app. API health and authentication settings responded successfully.
- Email/password registration is enabled, email confirmation is required, and anonymous sign-in is disabled. The owner reports saving the local Site URL and both redirect URLs below. The owner completed registration and reached the dashboard; the hosted account has a confirmed email, a sign-in timestamp, and a completed student profile. The dashboard settings have not been independently read back. The server-side minimum password length and custom email sender still need dashboard verification/configuration.
- The confirmed owner has a saved 100L student profile and administrator access. No other accounts were promoted. The owner has verified logout, a fresh email/password login, password recovery, and login with the replacement password. The hosted sign-in timestamp advanced and administrator membership remains present.
- Recovery troubleshooting is resolved for the owner: the earlier link had been opened/forwarded before the PC attempt and was already used. Future recovery attempts should open the newest link directly from email in the intended browser.
- The reset page now waits for SDK initialization, rejects invalid callback links even when another session exists, hides password fields without a session, and clears the form on sign-out or a rejected session. Connection failures offer a full-page retry. The production build and all 41 automated tests passed, including 11 recovery regressions. Isolated browser checks covered missing/expired links, delayed valid callbacks, refreshed sessions, updates, sign-out, and rejected sessions; the owner separately verified the real password change and subsequent login.
- The current academic setting remains first semester (revision 0). The hosted database now contains 19 course records and 2,530 questions across 17 banks. All 17 bank content hashes match the local exports, and the hosted access function confirms first-semester access and second-semester locking. The production build and all 53 automated tests passed after this import.
- Mobile browser checks confirmed live-backend mode, working login/signup screens without horizontal overflow or JavaScript errors, and redirection of signed-out visitors away from protected pages. Automated tests do not send real email or create hosted accounts.

The live backend is connected and the owner's signup, confirmation, login, and password recovery are verified. Browser-local preview accounts do not become cloud accounts automatically. Continue with production email setup in section 3, content review, and separate student-account permission checks. Sections 1, 2, 4, the owner registration/admin grant in section 5, and the initial content import in section 6 are complete for TopG.

The remaining database security advisories concern the three intentionally authenticated functions: `is_admin`, `can_access_course`, and `set_academic_session`. They use the caller's identity; the settings function checks administrator membership before writing. Removing their grants would break access checks and administration. See the [Supabase advisory guidance](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable). The two new indexes are currently reported as unused because this project has no application activity yet; retain them as foreign-key indexes.

The latest Auth advisor also reports [leaked-password protection disabled](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). Review the available password protections with the server-side password policy before launch.

## 1. Create the project

Sign in at https://supabase.com/dashboard using the owner's account. Create a dedicated **TopG** project in the owner's organization. Choose the region after reviewing the available locations, and keep the database password in a password manager. Do not put that password in frontend code or chat.

Project creation and any plan/billing choices should be completed with the owner present.

## 2. Apply the schema before registering users

In the project's SQL editor, run [001_academic_library.sql](migrations/001_academic_library.sql) once. It creates the profile trigger, admin allowlist, semester settings, course/question tables, materials, and private library storage.

The profile trigger runs when an Auth user is created. If the project already has Auth users, inspect and backfill their missing profiles before testing login; do not delete users to work around this.

## 3. Configure authentication and email

Enable email/password sign-up and email confirmation. Set a minimum password length of 8 characters to match TopG.

For the running local preview, open [Auth URL Configuration](https://supabase.com/dashboard/project/znfgjrckfmdcsydrkzpd/auth/url-configuration). Set the Auth Site URL to **http://127.0.0.1:5173**, and allow these exact redirect URLs:

- http://127.0.0.1:5173/auth/signin
- http://127.0.0.1:5173/auth/reset-password

Save the settings. If testing with localhost instead, allow its equivalent URLs too. The app derives callback URLs from the origin where it is opened. The connected Supabase tools do not expose Auth URL or SMTP configuration, so these settings require the dashboard.

Connect a transactional email provider through Supabase's custom SMTP settings and verify its sending domain. Configure provider-required DNS records. Never store SMTP credentials in VITE_ variables. The default Supabase sender is restricted and is not suitable for public registration.

TopG's production domain is `www.topginit.com.ng`. Production email setup still needs a verified sending domain and provider. Resend supports Supabase SMTP and requires a verified sending domain and an API key. If selected, use the provider's current [Supabase SMTP instructions](https://resend.com/docs/send-with-supabase-smtp); only put its credentials in Supabase's SMTP settings. Send no credentials through frontend configuration. After setup, verify registration and recovery using a non-team test address supplied by the owner.

Before public launch, review authentication rate limits and abuse protection. Set the Auth Site URL to `https://www.topginit.com.ng` and allow `https://www.topginit.com.ng/auth/signin` and `https://www.topginit.com.ng/auth/reset-password` as redirect URLs.

Official guides:
- https://supabase.com/docs/guides/auth/auth-smtp
- https://supabase.com/docs/guides/auth/redirect-urls

## 4. Connect the app

Copy [.env.example](../.env.example) to a local .env.local file and set:

- VITE_SUPABASE_URL: the project's HTTPS API URL.
- VITE_SUPABASE_PUBLISHABLE_KEY: the browser-safe publishable key.

The legacy VITE_SUPABASE_ANON_KEY is also supported. Use one key variable. Never use an sb_secret_ key or service-role key. The local environment file is ignored by Git.

Restart Vite after editing environment variables. Invalid or partial settings must not fall back to local accounts.

## 5. Register and verify the owner

Register through TopG, open the confirmation email, and select student details. Complete the separate password-login and password-recovery tests before public launch.

Grant administration only to the confirmed owner's exact account in the SQL editor:

```sql
insert into public.admins(user_id)
select id from auth.users
where lower(email) = lower('REPLACE_WITH_OWNER_EMAIL')
  and email_confirmed_at is not null
on conflict do nothing;
```

Check that one intended account is in the admin allowlist, then refresh the app to reload the role. Open `/app/admin` or select **Administration**. Students cannot choose their own admin role.

## 6. Import course content

Run npm run export:content locally, review the output, then run the generated supabase/content.sql in the SQL editor. The current question-bank admin screen is an inventory; question publishing uses this validated import.

Imported on 25 October 2026: both owner-supplied repositories were captured at pinned commits and merged with the existing 609 questions. The 2,813 source rows produced 2,530 published questions, with 258 duplicate occurrences removed and 25 problematic rows held for review. See the [comparison and course inventory](../content/question-banks/REPORT.md) and [held questions](../content/question-banks/review.json).

Seven first-semester banks are now available: BIO101, ENT101, GST101, GST103, MLS101, MTH101, and PHY101. BIO108 was added to second semester. MLS102 and MLS104 were identical between the repositories and were merged with the existing TopG questions. CHM101 and MCB102 remain empty placeholders; neither repository supplies those banks. Second-semester access has not been activated.

The static source snapshots, hashes, per-question provenance, and explicit review decisions are in `content/question-banks`. `npm run import:questions` reproduces local banks and topic ranges from those captured inputs; edit the reviewed inputs rather than generated TS files. Both this command and `npm run export:content` run locally; exporting does not publish to Supabase. Re-export and review any later changes before applying their SQL. The source snapshots and local banks are excluded from production browser bundles.

## 7. Verify the hosted system

Use dedicated test accounts and owner-approved email addresses:

- Registration sends a real confirmation email; unconfirmed accounts cannot log in.
- Confirmation/resend and expired-link handling work.
- Login, reload, logout, and password reset work on phone and desktop.
- Faculty, department, and level persist across devices.
- A 100L student starts with the configured first-semester access.
- Students cannot change semester settings or grant admin access.
- Second-semester questions/materials remain inaccessible until the admin activates that semester.
- PDF access respects publication, enrolment, and semester permissions.
- Incorrect passwords, duplicate registrations, and failed network requests produce useful errors.

Local automated tests and simulated API responses do not prove hosted email delivery or the live project configuration.

## 8. Deployment

Set the same public connection values in Vercel before building. Add production auth redirects and configure the custom domain. Start with a private beta.

Account progress synchronization is available after migration 005 and deployment of the sync-aware frontend. Payments, verified enrolment, shared rankings, and full PWA installation/offline behaviour remain separate milestones. Enrolment is currently self-declared and editable; do not use it as proof of paid eligibility.


## 9. Enable and verify account progress sync

1. Open the project's SQL editor and run [005_student_progress_sync.sql](migrations/005_student_progress_sync.sql). It creates a private per-account snapshot table and a compare-and-swap RPC. It can be reapplied safely; existing content and account tables are unchanged.
2. Deploy the sync-aware frontend. No additional frontend secret or service-role key is needed.
3. On a device holding existing TopG study progress, sign in with that account, visit Profile, and wait until **Synced** appears with a successful sync time. Existing study sessions, game results, XP/coins, badges, streaks and bookmarks are merged rather than replaced.
4. Sign in to the same account in a separate browser/device, verify history and profile statistics, then save and remove a library item to verify that the changes reach both devices. The app syncs on sign-in, local updates, reconnection, focus and periodic visible polling. The **Sync now** button can trigger an immediate check.
5. Use a separate account to verify it cannot view the first account's progress. Never use another user's credentials or inspect their study records to test this.

Local storage remains the working cache and offline queue for an already-loaded app. If sync cannot complete, the Profile status stays pending, unavailable or needs attention. Export a private JSON backup before clearing browser data; reimporting the same-account backup merges rather than replaces history. A browser that has no connection at sign-in still needs internet to authenticate and load current course permissions.

The migration limits each private snapshot to 8 MiB; very large histories may exceed browser storage earlier. The sync implementation retains data rather than silently truncating it and reports failure if the cache cannot be saved. For very large histories, migrate to paginated event storage and IndexedDB rather than raising limits indefinitely. Historical aggregate-only topic counters without attempt IDs use the most complete record instead of adding overlapping totals. New same-day duplicate challenge results retain review history but award the best daily result once. These are personal learning records, not server-verified scores for competitions or academic credit.

The automated PGlite tests verify RLS, compare-and-swap and cross-account access denial without touching hosted data. Mock two-browser tests do not establish production sync; verify the owner's actual signed-in account after rollout.
