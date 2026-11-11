# M6C.1 - Expo development build foundation

Status: local preparation only; physical acceptance and external setup pending. No commit, cloud build, deployment, account linking, credential creation, or device registration was performed.

## Scope and audit

Baseline: `3f892988a945166b77e1329af62caeab2ac12864` (Complete app-wide UX polish). Nearby remains deferred. SDK 57, Expo Router, native tabs, web, authentication, manual health measurements, and Medi AI are retained. No screens, backend, database, RLS, or health permissions changed.

The app uses Expo Continuous Native Generation (CNG). Keep native configuration in app.json/config plugins and generated ios/android directories ignored. Neither native directory was generated. No HealthKit or WHOOP dependency was installed.

## Development client and workflows

Added `expo-dev-client ~57.0.19` through `npx expo install expo-dev-client`, with SDK-compatible transitive dependencies in package-lock.json. No custom dev-client plugin options are required at this stage; default native configuration is sufficient. No native module import was added to app screens.

Expo Go provides a fixed set of native modules. A development build is a separate installed MediLoop native app with the development client and the project's native dependencies. It becomes necessary for HealthKit in the next phase. Installing a JS dependency alone does not create that app.

- `npm start`: explicitly opens the existing Expo Go workflow (`expo start --go`).
- `npm run ios` / `npm run android`: retain the Expo Go target. On Windows use the iPhone camera/Expo Go QR flow; an iOS simulator is not available locally.
- `npm run start:dev`: target an already installed development build.
- `npm run web`: retain web development.

Expo Go remains compatible with the current app code; repeat the physical smoke test before acceptance. No new physical-device runtime test was performed during preparation. Once HealthKit is introduced, its functionality will require a rebuilt development client and physical iPhone. Future native adapters must be isolated/guarded so web and supported Expo Go screens do not import unavailable native functionality.

## EAS profiles

`eas.json` uses local app version management. `development` sets developmentClient=true, distribution=internal, environment=development, and ios.simulator=false for physical devices. `production` sets developmentClient=false, distribution=store, environment=production. No automatic version increments, submission, credentials, or update channels were configured.

## Identity and linking

Existing display name and slug: `MediLoop`. Existing app scheme: `mediloop`. Expo Router continues to own routes; no callback route was added. There is no configured iOS bundle identifier, Android package, Expo owner, or EAS project ID.

Candidate iOS bundle identifier: `com.mediloop.app`, subject to owner approval, namespace ownership, and availability. It is NOT configured or registered. Prefer an owner-controlled reverse-domain identifier if this namespace is not appropriate. Android can use the same approved identifier later. Decide before provisioning; later changes mean a distinct installed app and affect signing/integrations.

Future WHOOP return path only: WHOOP -> HTTPS Supabase callback -> validated server completion -> MediLoop app deep link. OAuth tokens must remain server-side, never in the deep link. Callback implementation, registration, verified state, and route validation are future work. Expo Go URLs differ from a standalone app scheme and are not proof of production OAuth linking.

## Exact manual steps after approval

1. Approve the stable bundle identifier and choose the owning Expo account/organization and Apple team. Configure `expo.ios.bundleIdentifier` in app.json only after this decision. Review any resulting config changes.
2. Use `npx eas-cli@latest login`, then `npx eas-cli@latest whoami` locally. Do not share credentials or command output containing credentials. Use `npx eas-cli@latest init` interactively to select/link the intended EAS project; do not accidentally create/link an unrelated project. Review the new `extra.eas.projectId` and owner configuration.
3. Configure the EAS **development** environment with the app's existing `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` via the Expo dashboard. Confirm these names against src/lib/supabase.ts. These are public client configuration, not server secrets; EXPO_PUBLIC values are embedded in the JS bundle. Ignored local .env files are not a reliable source for remote builds. Do not put Gemini, service-role, secret-map, WHOOP, or Apple credentials into Expo public variables or app config. Production environment setup is a separate later step.
4. Have active paid Apple Developer Program membership and the authorized Apple team available for this EAS physical-device distribution workflow. When explicitly ready, run `npx eas-cli@latest device:create` and register the test iPhone through the guided flow. This has NOT been done here.
5. Only after approval, run `npx eas-cli@latest build --profile development --platform ios`. Complete Apple login/signing prompts yourself; review the team, bundle ID, certificate, and provisioning choices. Do not enable HealthKit yet. Do not submit to App Store Connect.
6. Install the successful build on the registered iPhone using its EAS installation link. Enable iOS Developer Mode if required. New devices or native dependencies require an updated provision/build.
7. Run `npm run start:dev`; open MediLoop's installed development client and connect to Metro on a reachable network. Sign in normally: this is a separate app sandbox and Expo Go's saved session is not automatically transferred.
8. Test all five tabs, auth/persistence/logout, manual reading CRUD, Medi AI, Profile, keyboard/motion, and app opening. Connected sources must still say Not connected. Continue web with `npm run web` and verify auth/navigation there. JS-only edits use Metro/Fast Refresh; native dependencies or native config changes require a new development build.

Do not start M6C.2 until this foundation is accepted. No HealthKit capability/package, health permission request, WHOOP configuration, or backend changes are authorized by this preparation.

## Security and rollback

.env stays ignored and untracked. Existing exclusions cover .p8/.p12/.key/.pem/.mobileprovision and native directories. Additional exclusions cover credentials.json, .pfx, .keystore, .cer, and build archives (.ipa/.apk/.aab). No signing material was generated. Gitignore is a safeguard, not a substitute for reviewing staged files.

Safe rollback without deleting this work: first verify a sibling folder named MediLoop-m6a-baseline does not exist, then run `git worktree add --detach ..\MediLoop-m6a-baseline 3f892988a945166b77e1329af62caeab2ac12864`. In that isolated folder run `npm ci`. Restore required public local environment configuration privately; never print/copy secrets into Git. That checkpoint predates the explicit Go script, so use `npx expo start --go`. Keep this current worktree intact for review. Do not use git reset --hard or git clean to roll back; they could destroy uncommitted work. No remote changes need rollback at this phase.

## Verification

Results will be recorded below after checks complete. iOS export is JS/Hermes bundle verification only. Native iOS compilation cannot be performed on this Windows host; no successful native build is claimed. The first EAS native build, provisioning, installation, and physical acceptance remain outstanding.

## Official references

- [SDK 57 development client](https://docs.expo.dev/versions/v57.0.0/sdk/dev-client/)
- [Development builds](https://docs.expo.dev/develop/development-builds/introduction/)
- [EAS build profiles](https://docs.expo.dev/build/eas-json/)
- [Internal distribution and Apple device provisioning](https://docs.expo.dev/build/internal-distribution/)

### Completed local checks

- TypeScript: passed (`tsc --noEmit`).
- Lint: passed (`expo lint`).
- Full tests: 120 passed, 0 failed/skipped.
- Deno: actual medi-ai entrypoint passed `check --check-js`.
- Expo Doctor: 21/21 passed.
- Web export: passed, 16 static routes, output in ignored .expo/m6c-web-check.
- iOS JS/Hermes export: passed, output in ignored .expo/m6c-ios-check. NOT a native iOS build.
- Credential-pattern scan: 126 tracked/unignored files scanned, 0 findings. This is a bounded pattern scan, not a guarantee that every possible secret format is detectable. .env is ignored and untracked; signing-file ignore probes passed.
- Git diff review: only package scripts/dependency lock, EAS config, ignore rules, and this guide changed in this phase. app.json, source screens, backend, and database are unchanged. Two earlier untracked M6B architecture documents remain preserved. Diff whitespace check passed. No commit.
- npm audit: 16 advisories (12 moderate, 4 high) in existing Expo/tooling dependency paths. None of the seven newly added package names appears in the affected-package list. No force upgrade or unrelated dependency changes were made; advisory remediation remains a separate compatibility-reviewed task.

Outstanding: approved stable identity, EAS project/account setup, paid Apple membership/team and signing, physical-device registration, first native cloud build and installation, and physical smoke testing. Expo Go/web authenticated runtime acceptance was not repeated by a user during these automated checks.
