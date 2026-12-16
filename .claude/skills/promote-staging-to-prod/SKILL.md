---
name: promote-staging-to-prod
description: Port staging changes into the apnea-mate-pro PROD repo (Lovable Cloud + Supabase). Use when promoting the staging-apneamate remote's changes to production — handles code, schema migrations via Lovable's approval flow, storage, and a safe rollback path.
---

# Promote staging → prod (apnea-mate-pro)

A playbook for porting accumulated `staging` changes into the **prod** Lovable Cloud project.
Follow phases in order. Do NOT skip the assessment or the env-file restore — those are the
two steps that bite. Confirm with the user before any irreversible/outward step (push, migration apply).

## Critical environment facts (verify they still hold)
- **Two separate Lovable Cloud projects.** PROD ref `vjvhaegbfjepysptcygz`, STAGING ref `ytykfvwrxtsmammaswnz`.
  Because they're separate projects, **migration version timestamps differ by 1–2s for the "same" logical
  migration** — never reconcile migrations by version number; reconcile by SQL *content*.
- **No Supabase dashboard / no dashboard SQL editor. No external DDL connection.**
  - Schema changes: paste SQL into **Lovable chat → "apply this migration" → Approve**. Lovable then
    auto-writes the migration file AND regenerates `src/integrations/supabase/types.ts` into the repo.
  - Hand-committed migration files do NOT auto-run. The `analytics_rw` DBeaver role is read/data only (no DDL).
  - Read-only SELECTs for inspection are fine via DBeaver/`analytics_rw`.
- Edge functions, secrets, storage buckets, auth settings are managed through Lovable's UI on publish.
- `staging` is a git remote on this repo. `git fetch staging` first.

## Phase 0 — Assess & protect
```bash
git fetch staging origin
git log --oneline main..staging/main | wc -l                 # how much to port
git diff --stat main staging/main                            # tree distance
git tag prod-pre-promote-$(printf %s "$(git rev-parse --short main)") main   # code rollback point
```
Back up: prod has **real user data**; Lovable takes daily backups (the user accepts that as the safety net).
A bad migration = restore to yesterday, losing a day — flag this, don't silently rely on it.

## Phase 1 — Port code into a branch (overlay, do NOT `git rm`)
```bash
git checkout -b chore/port-staging-<date>
git checkout staging/main -- .        # overlay staging tree (keeps prod-only files like analytics)
```
Do **not** run `git rm -r .` first — that drops prod-only files (e.g. `setup-analytics-user`,
the `analytics_rw` migration). Overlay is safer here.

### Phase 1b — Files staging deleted
The overlay never deletes, so files staging removed on purpose stay on prod as dead code (and can
break the build if they import things that are gone). List them and decide one by one:
```bash
git diff --name-status main staging/main | grep '^D'
```
- Delete what staging retired (e.g. the reviews components, the old email-queue functions, but
  only once the prod email migration in Phase 6 is done).
- KEEP prod-only files: `setup-analytics-user`, the `analytics_rw` migration, prod's own
  `.claude/skills/promote-staging-to-prod/SKILL.md` (this file), `.lovable/`.

## Phase 2 — Restore prod env-specific files (THE classic mistake)
Staging values must not overwrite prod's. Everything below identifies the ENVIRONMENT
(database, domain, native app identity), not the feature code:
```bash
git checkout main -- .env src/integrations/supabase/client.ts
git checkout main -- capacitor.config.ts                         # appId: prod is com.apneamate.app
git checkout main -- public/.well-known 2>/dev/null \
  || git rm -r -q --cached public/.well-known                    # AASA: per domain + appID
git rm -r -q --cached ios android 2>/dev/null; rm -rf ios android  # drop staging's native shells
git checkout main -- ios android                                  # put back prod's own native shells
git grep --cached -n "ytykfvwrxtsmammaswnz"   # MUST be empty (no staging ref staged)
git grep --cached -n "com.apneamate.stg\|apneamate-staging\|staging.apneamate.com" -- . ':!docs' ':!*.md'
                                              # MUST be empty (no staging app identity staged)
```
- `.env`: `VITE_SUPABASE_*` must be the PROD ref (else the prod frontend talks to staging DB).
  Prod leaves `VITE_APP_ENV` unset (= production: no env badge, URL scheme `apneamate`).
- `supabase/config.toml`: do NOT take either side wholesale. Keep prod's `project_id`, and merge
  the `[functions.*]` blocks: every function that will exist on prod after the port needs its
  `verify_jwt` entry. Staging adds e.g. `dispatch-push-notifications` / `send-cancellation-emails`
  (`verify_jwt = false`: they check the cron bearer themselves — without this the managed cron
  gets 401 and push silently stops) and `delete-account` (`true`). Drop entries only for
  functions that are actually removed from prod.
- **Email sender identity**: every edge function must take SITE_NAME / SITE_URL / sender and
  from domains from `supabase/functions/_shared/email-env.ts` (secrets, falling back to
  prod). Lovable's managed-email scaffold on staging hardcoded `"Staging - Apnea Mate"` /
  `notify.staging.apneamate.com` in `auth-email-hook/index.ts` and
  `_shared/transactional-email-templates/send-email.ts`; the Dec 2026 port patched both to
  import email-env. The staging-identity grep above must stay empty for `supabase/functions`.
- `supabase/functions/mcp/index.ts` is generated by the Vite plugin from
  `VITE_SUPABASE_PROJECT_ID`: run `npm run build` on the port branch so it carries prod's ref.
- `capacitor.config.ts`, `ios/`, `android/`, `public/.well-known/apple-app-site-association`:
  the bundle id cannot be changed after the first App Store submission, so a staging appId in
  prod is unrecoverable. Prod's native shell is generated on prod with `npx cap add ios`
  against `com.apneamate.app` (see staging's RUNNING_NATIVE.md §7), and prod's AASA names
  `89WK3GQ5ZN.com.apneamate.app` for `apneamate.com`.
  Prod's `ios/` exists since Dec 2026 (iPhone-only, scheme `apneamate`, `applinks:apneamate.com`,
  it/en `InfoPlist.strings`). Native changes made on staging (AppDelegate.swift, Info.plist keys,
  entitlements, new plugins) are ported to it BY HAND; after the overlay run `npx cap sync ios`
  so prod's `Package.swift` picks up any new Capacitor plugin.
  Prod's `android/` exists since Dec 2026 (com.apneamate.app, scheme `apneamate`, App Links for
  `apneamate.com` matching the AASA paths, upload-key signing via the git-ignored
  `android/keystore.properties`). Port staging's AndroidManifest/styles/build.gradle changes BY
  HAND too, then `npx cap sync android`. `public/.well-known/assetlinks.json` is prod-only (it
  names com.apneamate.app and prod's signing-key fingerprints): Phase 2 restores it with
  `.well-known`.

## Phase 3 — Classify & neutralize migrations
List what the port ADDS:
```bash
comm -13 <(git ls-tree -r --name-only main -- supabase/migrations | sort) \
         <(git ls-tree -r --name-only staging/main -- supabase/migrations | sort)
```
Scan every added migration for destructive ops and CLASSIFY each:
```bash
git grep -niE "truncate|delete from|drop (table|column|policy)|alter .*type|insert into storage.buckets" -- supabase/migrations/2026*.sql
```
- **🚨 Destructive staging data ops** (e.g. `TRUNCATE … CASCADE`, `DELETE FROM auth.users` keeping seed UUIDs):
  these are STAGING-only resets. Neutralize the file to a `SELECT 1; -- no-op` with a comment, or exclude it.
  NEVER apply to prod.
- **Schema/RLS/function changes the app needs** → apply (Phase 4).
- **Analytics/BI cluster** (analytics schema, `bi_*` views, `bi_reader`/`data_editor` roles; note hardcoded
  role passwords — flag to rotate) → usually skip unless explicitly wanted on prod.
- **Email/queue infra** → prod may already have it (`pgmq`/`pg_cron`/`enqueue_email`). Verify before touching.
  Since 2026-10-11 staging uses Lovable's MANAGED email (`_shared/send-app-email.ts`,
  `handle-email-events`) and deleted the queue functions; prod still runs the queue. Do it as a
  Lovable-driven email migration on prod (ask the prod Lovable agent to switch to managed
  email), not by copying staging's files or its `email_infra` migration.

**Staging's later migrations live in `drizzle/migrations/NNNN_*.sql`**, not only in
`supabase/migrations/` (Lovable switched in autumn 2026). Classify both folders:
```bash
comm -13 <(git ls-tree -r --name-only main -- drizzle/migrations | grep '\.sql$' | sort) \
         <(git ls-tree -r --name-only staging/main -- drizzle/migrations | grep '\.sql$' | sort)
```
Staging's `docs/sql/*.sql` are the reviewed sources of several of them (e.g. the E2E fixes, the
profiles privacy split: `2026-11-profiles-private-{1-functions,2-revoke}.sql`). On prod there is
no installed app yet, so a staging "part 1 / part 2" pair can be applied back to back.

## Phase 4 — Apply needed migrations via Lovable chat
Inspect prod first (read-only) to gate risky changes:
```sql
-- statuses must be subset of any new CHECK; functions/constraints RLS depends on must exist
select version from supabase_migrations.schema_migrations order by version desc limit 25;
```
Then, for each needed migration **in dependency order**, paste its SQL into Lovable chat,
say "apply this migration", and have the user Approve. Make one-line DDL idempotent
(`ADD COLUMN IF NOT EXISTS`). Lovable writes the file + regenerates `types.ts` per approval.

## Phase 5 — Reconcile the branch (after Lovable wrote its own migration files)
Lovable committed new migration files (prod-dated) + a regenerated `types.ts` to `main`.
Build the final push branch = current main + the frontend/function changes, WITHOUT staging's
migration files or `types.ts`:
```bash
git checkout main && git pull
git checkout -b promote-staging-code
git checkout chore/port-staging-<date> -- .                 # overlay all ported changes
git checkout main -- src/integrations/supabase/types.ts     # keep Lovable's regenerated types
# remove staging's migration files (Lovable owns the applied ones; the rest aren't wanted):
comm -23 <(git ls-files supabase/migrations drizzle/migrations | sort) \
         <(git ls-tree -r --name-only main -- supabase/migrations drizzle/migrations | sort) | xargs git rm -f
# verify parity:
git diff --name-only main -- supabase/migrations/ drizzle/ src/integrations/supabase/types.ts   # must be empty
git diff --stat main                                        # only frontend + edge functions
git grep -n "ytykfvwrxtsmammaswnz" -- . ':!*.lockb'         # must be empty
git commit -m "Promote staging frontend + edge functions to prod"
```

## Phase 6 — Out-of-SQL pieces
- **Storage buckets**: confirm needed buckets exist (`select id from storage.buckets where id='<bucket>'`).
  The app uses `covers` (and `avatars`, `certifications`, `email-assets`). Create missing ones + RLS via
  Lovable chat (bucket SQL with `ON CONFLICT (id) DO NOTHING` + `DROP POLICY IF EXISTS`/`CREATE POLICY`).
- **Edge function secrets**: list with
  `git grep -hoE "Deno\.env\.get\(['\"][A-Z_]+['\"]\)" -- 'supabase/functions/**/*.ts' | sort -u`.
  `SUPABASE_*` and `LOVABLE_*` are auto-injected by Lovable Cloud. Verify any custom ones
  (e.g. `ANALYTICS_RW_PASSWORD`, `LOVABLE_SEND_URL`) exist in Lovable's settings.
- **Auth settings** (site URL, redirects, templates): mirror staging in Lovable's prod UI if changed.
- **Scheduled jobs (cron)**: staging's pg_cron jobs once authenticated with a vault secret that
  vanished, and push silently stopped for weeks (Nov 2026). Before promoting, list prod's
  `cron.job` and check every secret a job references still exists in `vault.secrets` (names
  only). On prod, have Lovable create MANAGED schedules (bearer `LOVABLE_CRON_SECRET`) for
  `dispatch-push-notifications` and `send-cancellation-emails`, as on staging.
- **Push (APNs/FCM) secrets on prod**: `APNS_KEY_P8`, `APNS_KEY_ID`, `APNS_TEAM_ID`,
  `APNS_TOPIC=com.apneamate.app` (NOT the staging bundle id), and the FCM ones when Android
  ships. Without them the dispatcher runs but delivers nothing.

## Phase 7 — Deploy & smoke test (irreversible — confirm with user)
Re-tag the real rollback point (main has moved past the Phase-0 tag due to Lovable's migration commits):
```bash
git tag prod-pre-frontend-push main
git checkout main && git merge --ff-only promote-staging-code && git push origin main
```
Push syncs to Lovable → rebuilds frontend + redeploys edge functions. Ensure the prod Lovable
project isn't mid-edit. Smoke-test in priority order: **email** (highest risk if functions changed),
auth/login, the specific new features, storage uploads.

## Rollback
- **Code**: `git reset --hard prod-pre-frontend-push && git push --force-with-lease origin main`
  (reverts frontend+functions; applied migrations stay — they're additive/idempotent).
- **DB**: restore from Lovable's daily backup (last resort; loses up to a day).
