# MediLoop — briefing for Claude Code

@AGENTS.md

MediLoop is an AI-powered healthcare companion for the UAE ("Your health. Connected."), built by Zaid (founder). Goal: a polished, trustworthy product that real users return to and that entrepreneurs/investors take seriously (Nestlé NextGen Founders: kickoff 14 Nov 2026, Demo Day January).

## Non-negotiable rules
- Never fabricate: no fake health readings, doctors, appointments, bookings, integrations, citations, "verified"/"licensed"/"certified" labels. Sample content must be labeled SAMPLE / DEMO.
- Never claim a feature works unless tested. Report status as: implemented / tested / physically accepted (iPhone) / deployed / production-ready — these are different.
- Ask Zaid before: commits, pushes, deploys (EAS/web), Supabase migrations or any hosted DB/Storage change, deleting files, adding paid services.
- Never run: `git reset --hard`, `git clean`, `git checkout .`, `npm audit fix --force`, `supabase db reset`, `supabase migration repair`, `db push --include-all`.
- Secrets: never print/read `.env` values; never commit secrets; AI keys stay server-side (Supabase Edge Function secrets). Client may only hold the Supabase publishable key (`sb_publishable_…`).
- Health privacy: Vault documents are never sent to Medi AI, logs or analytics. RLS on every user table. Private Storage only, no public URLs.
- Work incrementally: inspect → propose a bounded plan → implement → run checks → show diff summary → wait for acceptance.
- Zaid is on macOS (zsh) + iPhone. Give exact copy-paste commands. Plain, direct language.

## Stack (verified 2026-11-12)
Expo SDK 57, React Native 0.86, React 19.2, TypeScript 6, Expo Router (root `src/app`), native tabs, Supabase (Auth, Postgres+RLS, Storage, Edge Functions), Gemini via Edge Function `supabase/functions/medi-ai`, react-native-maps, `@expo/vector-icons`. Hosted Supabase project ref `ollwlrqakgjntutmddcf` (PostgreSQL 17). Web is deployed at https://mediloop.expo.app (EAS Hosting).

Tabs: Home `(tabs)/index.tsx`, Health `health.tsx`, Medi AI `ai.tsx`, Nearby `nearby.tsx`, Profile `profile.tsx`. Stack screens: `appointments`, `medical-vault`, `volunteer`, `ai-chat`, auth (`welcome`, `login`, `register`). Feature code lives in `src/features/*`, design system in `src/design/*` (tokens, primitives, motion).

## Checks (package.json has NO `test` script)
```
npx tsc --noEmit
npm run lint
node --test tests/*.test.mjs        # 200 app tests passed on 2026-11-12 (cloud audit)
npx expo-doctor
npx expo export --platform web       # and --platform ios for Hermes check
```
`tests/community-database-check.mjs` (30 SQL/RLS tests) imports PGlite from `.expo/whoop-sql-check/node_modules/...`, which does not exist on this Mac. It passed 30/30 against real PostgreSQL 16 in the audit. Fix by adding `@electric-sql/pglite` as a devDependency and updating the import (ask first).
npm warned that `unrs-resolver` postinstall was not run (npm allowScripts); verify lint works before approving it.

## Current state (audit 2026-11-12)
- Git history from the Windows laptop was NOT transferred (zip had no `.git`). This repo starts at commit `4a99c22` "Restore MediLoop from Windows zip". Old history M1–M6C.1 and branch `preserve/m6d1-whoop-wip` (WHOOP backend WIP, snapshot 79ff813) may still exist on the Windows laptop (`C:\Users\DELL\Desktop\MediLoop`). Do NOT recreate WHOOP from memory; it is deferred.
- Working: auth + profiles, manual health measurements (no fake data; Apple Health/WHOOP/Health Connect honestly "Not connected"), Medi AI chat with persistent conversations (health context disabled server-side).
- M6E (Nearby/OSM, UAE emergency contacts 999/998/997/996/995 with confirm-before-dial, Appointments, Medical Vault with server-side bcrypt PIN + lifecycle RPCs, Volunteer = official Volunteers.ae link + labeled demo) is in the code AND already live on mediloop.expo.app.
- Hosted DB already contains the M6E migration objects (appointments, medical_documents, vault_pin/status/is_unlocked/document_transition/cleanup_candidates). Anonymous access is correctly denied. Not yet verified: `medical-vault` Storage bucket (private, 10 MB, pdf/jpeg/png), signed-in two-account acceptance, iPhone acceptance.
- Nearby is BROKEN live: on 2026-11-12 overpass-api.de returned 502 "at capacity" / >30 s, and overpass.kumi.systems did not answer in 40 s. Client gives up at 20 s.

## Priority order
1. Before 14 Nov (demo): run all checks on this Mac; fix Nearby reliability (e.g. route queries through a Supabase Edge Function with caching, proper User-Agent, working fallback endpoints, bounded queries, keep OSM attribution); per-user daily cap on Medi AI requests; replace Expo default icon/splash/favicon with the new MediLoop logo (Zaid will supply high-res files).
2. Before sharing publicly: Gemini data-use terms decision (free vs paid tier), privacy policy + terms, Vault bucket + two-account acceptance, iPhone acceptance of M6E.
3. Brand redesign (agree a visual direction first): new logo = infinity ribbon, deep navy → sky blue → mint. Avoid generic "AI app" look (purple gradients, sparkles, chat-as-home, identical cards). Ideas: loop motif in loaders/progress/refresh, editorial typography, Home as "your day" summary, Medi AI embedded in context (e.g. appointment prep), warm human copy, proper Arabic/English with RTL.
4. Features: Health Passport (user-controlled, time-limited, revocable QR emergency summary; differentiate from iOS Medical ID: cross-platform, bilingual, revocable, Vault-linked) → Appointment Preparation → Daily Health Brief (never invent missing values) → Arabic → Care Circle later (complex consent/permissions).
