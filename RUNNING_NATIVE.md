# Running & testing Apnea Mate natively (staging)

This is the **staging** repo. It builds an app called **Apnea Mate Staging** with bundle id
`com.apneamate.staging`, pointed at the **staging** Supabase project. It installs alongside
the future production app rather than replacing it.

The web app is unaffected by all of this: `ios/`, `android/` and `capacitor.config.ts` are never
bundled by Vite, and every native plugin is loaded through a dynamic import that only runs when
`isNative` is true. Lovable's preview and the staging site keep working exactly as before.

---

## 1. The build loop

Every time you change web code you must rebuild and copy it into the native shells. The native
app runs the contents of `dist/` — it does **not** hot-reload from Lovable.

```bash
git pull origin main     # Lovable pushes on its own schedule
npm ci                   # only when package.json changed
npm run build            # produces dist/
npx cap sync             # copies dist/ into ios/ and android/
```

Then open the native project:

```bash
npx cap open ios         # opens Xcode
npx cap open android     # opens Android Studio
```

For fast iteration on UI work you can point the app at your dev server instead of a bundle:

```bash
npx cap run ios --live-reload --external
```

Do **not** commit a `server` block in `capacitor.config.ts` — that is what made the original
Lovable stub a remote webview, and it is an App Store rejection.

---

## 2. iOS

### Simulator (works today, nothing else needed)

```bash
npm run build && npx cap sync
npx cap open ios
```
In Xcode: pick an iPhone simulator in the toolbar, press ⌘R.

Or fully from the terminal:

```bash
cd ios/App
xcodebuild -scheme App -sdk iphonesimulator -configuration Debug \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath /tmp/dd build

SIM=$(xcrun simctl list devices available | grep -m1 "iPhone 17" | sed -E 's/.*\(([0-9A-F-]{36})\).*/\1/')
xcrun simctl boot "$SIM"; open -a Simulator
xcrun simctl install "$SIM" /tmp/dd/Build/Products/Debug-iphonesimulator/App.app
xcrun simctl launch "$SIM" com.apneamate.staging
```

### On your own iPhone

Needs a free Apple ID (the paid programme is only required to distribute).

1. `npx cap open ios`
2. Xcode → project **App** → target **App** → *Signing & Capabilities*
3. Tick **Automatically manage signing**, pick your personal team.
   Xcode will complain that `com.apneamate.staging` is unavailable if someone else has claimed
   it — if so, change the bundle id to something like `com.<yourname>.apneamate.staging` **for
   local testing only** and do not commit it.
4. Plug the phone in, select it as the run destination, ⌘R.
5. First run: on the phone, Settings → General → VPN & Device Management → trust your certificate.

**What you cannot test in the simulator:** camera/QR scanning, real GPS, push notifications,
and true screen-lock behaviour. Use a real device for those.

---

## 3. Android

Not installed on this machine yet. One-time setup:

```bash
brew install --cask temurin@21 android-studio
```

Launch Android Studio once and finish the wizard, then in **SDK Manager** install:
Android SDK Platform **36**, Build-Tools, Platform-Tools, Command-line Tools, and an
Emulator system image (API 36).

Add to `~/.zshrc`:

```bash
export JAVA_HOME="$(/usr/libexec/java_home -v 21)"
export ANDROID_HOME="$HOME/Library/Android/sdk"
export PATH="$PATH:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/emulator"
```

Then:

```bash
source ~/.zshrc
java -version        # expect 21.x
npm run build && npx cap sync
npx cap open android # or: npx cap run android
```

The first Gradle sync takes 5–15 minutes. `compileSdk`/`targetSdk` are already 36, which is what
Google Play will require for submissions from 31 August 2026.

---

## 4. What to test

Ordered by how likely it is to be broken and how much it matters.

### 4.1 Does not crash (do this first — 2 minutes)

On a **real iPhone**, tap each of these. Before this work they would have terminated the app
instantly, because the required `Info.plist` strings did not exist:

- Profile → avatar → choose a photo
- Any cover-image upload
- Certifications → add certification photo
- Logbook → scan a signature QR code
- Spots → allow location when asked

### 4.2 Training timer — the one that matters most

This is the change with real safety relevance, so test it properly.

1. Start an 8-round CO2 table.
2. Mid-hold, **lock the screen** and leave it for ~2 minutes.
3. Unlock.

Expected:
- elapsed time is correct within about a second (compare against a stopwatch)
- you hear the phase you are actually in announced **once** — not a burst of
  "30 seconds… 20 seconds… 10 seconds…"
- phase-boundary notifications fired while the screen was locked
- the whole table finishes within ~1s of where a stopwatch says it should

Repeat with **music set to off** — that path relies on an inaudible keep-alive track to hold the
audio session. If the timer freezes with music off but works with music on, that track is the
thing to look at.

Also check: the screen does not dim during a session, and the safety notice is visible.

### 4.3 Auth

- Request a password reset. The email now contains **both** a link and a 6-digit code.
- In the app, tap "Ho un codice" / "I have a code", enter it, set a new password, log in.
- In a browser, the link must still work exactly as before.

### 4.4 Navigation and lifecycle

- **Android**: press the hardware back button from a detail page — it should navigate back, not
  quit the app. From the root, it should exit.
- Open a chat, background the app for a minute, return — new messages should still arrive
  (realtime reconnects on resume; nothing did this before).
- Airplane mode: the app should degrade gracefully, not white-screen. Reviewers test this.

### 4.5 Sharing and exports

- Share a session/event/course/group. The shared URL must be `https://apneamate.com/...`,
  never `capacitor://localhost/...`.
- Export a logbook PDF and XLSX. On iOS a share sheet should appear. Previously these failed
  silently, because `<a download>` does nothing in WKWebView.

### 4.6 Account deletion

Use a **throwaway account**.

- Profile → Elimina account → type ELIMINA → confirm.
- Verify: you are signed out, the account cannot log in again, personal data is gone, and any
  countersigned dives in a school register survive in anonymised form.

---

## 5. Blocked — needs you

These are done in code but cannot go live without action only you can take.

### 5.1 Apply the push migration

`supabase/migrations/PENDING_push_notifications.sql` is **not applied**. Per this project's
workflow, schema changes go through Lovable chat, which also regenerates
`src/integrations/supabase/types.ts`.

1. Paste the file's contents into Lovable chat and approve the migration.
2. Rename the file to the timestamped name Lovable reports.
3. Remove the two `(supabase.rpc as any)` casts in `PushBridge.tsx` and `AuthContext.tsx` —
   they exist only because the generated types do not yet know these RPCs.

### 5.2 Developer accounts (the schedule long pole)

- **D-U-N-S number** — free, 1–5 business days. Required for organization enrolment on both
  stores. Request this first; everything else waits on it.
- **Apple Developer Program**, $99/yr. Organization enrolment takes ~1–2 weeks.
- **Google Play Console**, $25 one-time. As an **organization** you are exempt from the
  12-testers-for-14-days closed test that personal accounts must run — this is why the
  organization route was chosen and it saves roughly three weeks.

### 5.3 Push credentials

Push is fully built but delivers nothing until these exist. The dispatcher is written to fail
safe: with no credentials it marks messages skipped rather than erroring in a loop.

- **iOS**: an APNs `.p8` key from the Apple developer portal → set `APNS_KEY_P8`, `APNS_KEY_ID`,
  `APNS_TEAM_ID`, `APNS_TOPIC` (the bundle id), and `APNS_HOST`
  (`api.sandbox.push.apple.com` for development builds) as Supabase edge-function secrets.
- **Android**: a Firebase project → download `google-services.json` into `android/app/`, add the
  `com.google.gms.google-services` Gradle plugin, and set `FCM_SERVICE_ACCOUNT_JSON` +
  `FCM_PROJECT_ID`.
- **Scheduling**: nothing invokes the dispatcher yet. This project has no `cron.schedule` in its
  migrations and no vault secret for a service-role key, so I did not add one blind. Options are
  documented at the bottom of the migration file. Until then you can invoke
  `dispatch-push-notifications` manually to drain the queue.

### 5.4 Supabase dashboard

Auth → URL Configuration → add to the redirect allowlist:
`https://apneamate.com/**`, your staging URL, and `apneamate-staging://**`.

---

## 6. Decisions worth reviewing

- **Deletion retention.** Countersigned dives inside a school's `registro` are anonymised rather
  than deleted, because they are part of the centre's records and also evidence of the
  *instructor's* activity. This is a policy call, it is stated in the app and in
  `/privacy`, and the two must stay in agreement — mismatches between the Data safety form and
  the privacy policy are a common Play rejection. Please confirm it matches your intent.
- **Spoken cues still use the browser's speech synthesis.** The plan called for a pre-recorded
  cue pack, and I did not ship one: generating it with macOS `say` would embed Apple's system
  voices in a store product, which their licence does not cover. The `getVoices()` race that
  silently disabled premium-voice selection **is** fixed. If you want consistent, fully reliable
  background audio cues, the clean path is ~32 short recordings (16 phrases × it/en) from a real
  voice or a licensed TTS, dropped into `public/audio/cues/{it,en}/`.
- **Orientation is unrestricted.** The app is mobile-first with a bottom nav, so landscape may
  look poor. Locking to portrait is one `Info.plist` key if you want it.
- **iPad.** Recommend marking the app iPhone-only for v1: it removes an entire screenshot set and
  layout QA across 63 routes.
- **`.env` is committed.** Only the Supabase anon key, which is public by design — but the
  Android keystore password and APNs `.p8` must never go anywhere near it.

---

## 6b. App icon and splash

`assets/` at the repo root is the `@capacitor/assets` source folder (the tool is already in
devDependencies; there is no npm script for it):

- `icon-only.png` (1024×1024, flattened) → iOS `AppIcon.appiconset` + legacy Android launcher PNGs
- `icon-foreground.png` (1024×1024, transparent) + `icon-background.png` (1024×1024, full-bleed) →
  Android adaptive icon (`mipmap-*/ic_launcher_{foreground,background}.png`)
- `splash.png` / `splash-dark.png` (2732×2732) → iOS `Splash.imageset` + Android `drawable-*/splash.png`

Replace the source PNGs, then regenerate everything:

```bash
npx capacitor-assets generate --ios --android
```

Afterwards check `android/app/src/main/res/mipmap-anydpi-v26/ic_launcher*.xml`: the `<background>`
layer must reference the drawable **without** an inset (it has to bleed to the full 108dp canvas or
launcher masks show unpainted edges); only the `<foreground>` keeps the 16.7% safe-zone inset. The
splash background colour is `SplashScreen.backgroundColor` in `capacitor.config.ts`. Icons are native
assets: they only change after `npx cap sync` and a fresh build/install, never via a web deploy.

## 7. Promoting to production

Two things must happen **before** the first promotion, or the production app ships with staging's
identity:

1. Add `capacitor.config.ts` to the restore list in
   `.claude/skills/promote-staging-to-prod/SKILL.md`. It is now environment-specific and must be
   treated exactly like `.env`:
   ```bash
   git checkout main -- .env supabase/config.toml src/integrations/supabase/client.ts capacitor.config.ts
   ```
   Without this, the overlay copies `com.apneamate.staging` into prod — and a bundle id cannot be
   changed once submitted.

2. Do **not** promote `ios/` and `android/` wholesale. Regenerate them on prod with
   `npx cap add` against the production `appId` (`com.apneamate.app`).
