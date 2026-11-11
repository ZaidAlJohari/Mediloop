# Milestone 2: accepted authentication and profile foundation

The project owner confirmed that the migration was applied successfully and that
public.profiles, RLS, and the three own-row policies exist. Do NOT rerun the migration.

Baseline commit: 226327e. The owner confirmed real-device and web acceptance and authorized the Milestone 2 checkpoint.
Expo 57.0.26, React 19.2.3, React Native 0.86.3, Expo Router 57.0.24,
and TypeScript 6.0.3 remain unchanged.

## Implementation

- Welcome, login, and registration screens use real Supabase Auth.
- Registration handles both a returned session and null-session email confirmation.
- Session restoration verifies the stored session before protected tabs mount.
- Native sessions persist in AsyncStorage; web uses Supabase browser storage.
  Native token refresh follows AppState. AsyncStorage is not encrypted; profile
  fields are not cached there.
- Root Stack.Protected wraps the existing native/web five-tab architecture.
- Profile reads use the user UUID from auth.getUser(); callers cannot select a UUID.
- Saving upserts only that user's row. RLS remains the server-side boundary.
- Unknown fields stay null. Fixed sex/blood-type options and input validation match
  the applied migration. Decimal values allow up to two places; comma decimals are
  accepted and normalized.
- Date validation uses calendar dates and the UTC day to match the database date.
- Failed saves retain entered values. Failed loads require retry before editing.
- Profile state is remounted when user identity changes.
- Sign-out uses Supabase's local scope and removes access to protected tabs.
- Development profile logs contain only operation, status, and a constrained error
  code. They exclude raw errors, profile fields, session data, and credentials.

## Live verification and limits

A read-only check of the configured live project returned:
- Auth settings HTTP 200.
- Email provider enabled, signup allowed, email auto-confirm disabled.
- Anonymous profile SELECT returned HTTP 401.

These checks do NOT demonstrate authenticated row creation/update or cross-user
RLS isolation. No account, password, or session was invented to run a live test.
The owner confirmed authentication, session persistence, profile save/load, logout,
login again, iPhone, and web are working. Cross-user API isolation remains a separate
security test; it is not implied by these functional acceptance results.

## iPhone regression checklist (acceptance passed)

Use the current Metro server on the same Wi-Fi. If it is stopped, run npm start
and scan the displayed QR code. Do not share credentials or tokens in test reports.

1. Logged out: launch/reload. Only loading then welcome/auth should appear.
2. Create Account: try empty/malformed email, empty/short password, and mismatched
   confirmation. Correct the fields using your own real email and chosen password.
3. Register: expect a check-email message because confirmation is enabled. No
   protected tabs should appear without a session. Open the confirmation email,
   verify your account, return to MediLoop, and Log In.
   If the dashboard's confirmation redirect destination is not configured, report
   that separately; do not disable email confirmation.
4. Log In: verify a useful error for an incorrect password, then log in correctly.
5. Visit Home, Health, Medi AI, Nearby, and Profile repeatedly.
6. First Profile visit: loading then blank fields, not invented measurements.
   Leave unknowns blank. Try a future birth date, height 0/301, weight 0/1001,
   and a name longer than 160 characters. Invalid values must not save.
7. Enter only details you want to store. Save Profile; expect success. Reload the
   app and confirm the same values. Change one field, save, and reload again.
   Clear an optional field and verify it remains blank after save/reload.
8. Force-close/reopen Expo Go and open MediLoop. Verify the session restores
   without flashing protected content before the session is known.
9. With the app open, disconnect networking and attempt a save. Verify a useful
   error and retained input; reconnect and retry. Do not assume a timed-out write
   failed on the server: the same own-row upsert is safe to retry.
10. Sign Out: auth UI must replace the tabs. Reload; remain logged out.
11. Log In again: verify your existing profile returns.

For future regressions, report failures by step and message, never with passwords/tokens.
The owner has confirmed the Milestone 2 real-device acceptance results.

## Short web checklist

- Logged-out direct visits to /profile, /health, /ai, /nearby, and / redirect to auth.
- Check form validation, confirmation handling, and real login.
- Visit all tabs, create/edit a profile, clear an optional value, and reload.
- Close/reopen the browser and verify session/profile restoration where browser
  storage is available. Sign out, use Back/reload, and confirm tabs stay protected.
- Sign in again and confirm the same profile.
- With a second real account, confirm it starts with its own blank profile.
  Cross-user API denial should be tested with real separate sessions before claiming
  full RLS isolation has been independently verified.

## Local checks

- npx tsc --noEmit
- npx expo lint
- npx expo install --check
- npx expo-doctor
- node --test tests/auth-validation.test.mjs tests/profile-validation.test.mjs

.env stays ignored and unchanged; .env.example contains placeholders only.
No service-role credentials are used. Device acceptance passed; the checkpoint is authorized.
Milestone 3 has not started.
