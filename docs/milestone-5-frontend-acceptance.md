# M5 Phase 3 — production Medi AI frontend

Status: physical-iPhone production frontend acceptance PASSED, reported by the owner on 2026-10-03. M5 closure and the production frontend checkpoint are authorized. Authenticated web acceptance is not separately claimed by this report.

Backend checkpoint: `2bb4f72d66bedabfb9cb4e640b6c94879740a02a`. The deployed Gemini backend and database migrations are unchanged. No redeployment or database application is required.

## Accepted physical-iPhone results

The owner manually verified the production Medi AI screen, removal of developer controls, New Chat -> Back without an empty conversation, real first-message generation, rapid-send protection, local titles, ORCHID recall in the same conversation, persisted history after reopening/reloading, multiline composer and keyboard behavior, privacy/context information, delete cancellation, confirmed deletion, and all five tabs/M1-M4 behavior.

The Gemini backend was unchanged during Phase 3; no Edge Function redeployment is required. Health database context remains disabled.

## Behavior

- Medi AI now shows owned conversations in newest-updated order, with local dates, readable titles, loading/error/empty states, pull-to-refresh and explicit pagination.
- New Chat opens a draft. No database row or model call occurs until a valid first send. A client-generated conversation UUID is retained across uncertain creation attempts; the caller-scoped service checks the same ID before inserting.
- Titles normalize whitespace and fit 54 Unicode code points (plus an ellipsis only if truncated). Where supported, Intl.Segmenter preserves complete graphemes. The fallback preserves code points/surrogate pairs. Titles are saved through normal owned-row RLS; title failure is nonfatal and the UI uses “New conversation”.
- The protected chat route uses the existing design tokens, chronological persisted messages, a multiline keyboard-avoiding composer, safe areas, explicit refresh and earlier-message paging. The composer enforces the backend's 32,000-code-point limit. Haptics were not added because the project has no haptics dependency.
- Every new send generates a new request UUID and invokes the existing authenticated Supabase client. Rapid taps and concurrent sends to the same conversation within this app instance are guarded.
- Messages are read from Supabase after success. There are no optimistic/fallback assistant messages. Queries fetch at most 31 rows (30 displayed plus a pagination sentinel), with timestamp/UUID keyset cursors preserving database microseconds.
- Known not-saved failures leave an editable draft. Saved/unknown failures retain the draft but block resending. The user must successfully refresh and explicitly choose “Write another message”; this clears the old draft without replaying it. A successful generation whose database refetch fails uses the same recovery path.
- Confirmed conversation deletion goes through the authenticated owned-row policy and relies on the existing database cascade. Cancellation makes no request; uncertain deletion leaves an honest error. There is no per-message deletion.
- Health context is always false. No health/profile queries or context toggle are present. Responses must confirm false/0 metadata. The privacy affordance explains that typed conversation content is used but connected health records are not shared.
- Temporary developer buttons, panels and helpers are removed. The backend regression/security tests are retained.

## Files

Added:
- `src/app/ai-chat.tsx`
- `src/features/medi-ai/chat-model.ts`
- `src/features/medi-ai/chat-service.ts`
- `src/features/medi-ai/chat-screen.tsx`
- `src/features/medi-ai/conversations-screen.tsx`
- `tests/medi-ai-frontend.test.mjs`
- `tests/medi-ai-service.test.mjs`
- This acceptance document.

Changed:
- `src/app/(tabs)/ai.tsx`: authenticated conversation landing screen.
- `src/app/_layout.tsx`: protected chat route.
- `src/types/database.ts`: optional conversation insert ID matching the existing schema, not a schema change.

Removed:
- `src/features/medi-ai/dev-backend-test.tsx`
- `src/features/medi-ai/dev-test-protocol.ts`
- `tests/medi-ai-dev-test.test.mjs`: temporary helper tests replaced by production coordinator/service coverage.

## Local verification

- TypeScript and lint pass.
- Full suite: 98 passed, 0 failed. Includes 33 frontend/coordinator/service tests plus all 65 retained tests.
- Actual Edge entrypoint Deno check passes.
- Expo Doctor: 21/21 checks pass.
- Web static export passes, including the protected chat route. iOS Hermes bundle compilation also passes. Metro reported no route warnings; only terminal color-environment warnings occurred.
- Isolated credential-free component browser previews: chat at 390px/1280px and landing at 390px, no horizontal overflow; chat composer and 48px send target visible.
- These component previews do not constitute authenticated browser acceptance or a physical keyboard test.
- Final checkpoint verification: no backend/schema modifications, deployment or seeded data. Real frontend generation was verified manually by the owner. This document is included in the authorized production frontend commit.
- Credential-pattern scan: 113 tracked/unignored files inspected, zero matches. The actual `.env` remains ignored and untracked; the already-tracked `.env.example` contains placeholders only. No secret values were loaded or printed.
- Git whitespace/diff review passes; only intended frontend files, tests and this document differ from the backend checkpoint.
- Generated exports/previews remain under ignored `.expo/`.

## Retained regression checklist

1. Launch the updated app in Expo Go, sign in, and verify Home, Health, Medi AI, Nearby and Profile still work.
2. Open Medi AI. Existing backend-test conversations may legitimately appear: they are real saved conversations. Verify there are no test controls, raw IDs or fabricated history.
3. Tap New Chat, then Back without sending. Pull to refresh: no extra conversation should have been created.
4. Start a new chat and send a harmless question. Tap Send repeatedly: one conversation and one user turn should appear, followed by a real assistant reply. Verify the composer/sending state is clear.
5. Return to history: verify a readable first-message title and updated time. Reopen it; send “Remember this word for this conversation: ORCHID.” After the reply, ask “What word did I ask you to remember?” Confirm the actual response recalls ORCHID and all turns remain chronological in this same conversation.
6. Reload the app, then log out and back in. Reopen the conversation and confirm persisted user/assistant messages and title remain.
7. Send multiline text and a Unicode/emoji question; verify wrapping and title truncation. Check a long assistant reply, scrolling up, returning to latest, and earlier-message paging when enough real history exists. Do not create fake health readings for testing.
8. Open/dismiss the keyboard and test the composer on the smallest available iPhone. Confirm it stays above the keyboard/home indicator, Send remains accessible, and cards do not stretch. Check larger system text.
9. Enter whitespace: Send must stay disabled. If testing very long pasted input, input over 32,000 code points must be visibly over-limit and unsendable.
10. Turn connectivity off and attempt a harmless message. No fake success/reply should appear. Restore connectivity. If saved/uncertain recovery is shown, refresh first, inspect persisted history, then choose Write another message. The failed message must not be automatically resent.
11. Open the privacy information: connected records are not shared. Confirm no context switch or provider/key details appear.
12. Delete only a conversation you intentionally created for this acceptance: cancel once and verify it remains; confirm deletion and verify it disappears after successful deletion and stays gone on reload.
13. With a second account if available, confirm the first account's conversations cannot be seen.
14. Repeat new chat, reopen/persistence, keyboard/composer, refresh and delete/cancel on web. Report any visible errors or discrepancies before requesting a commit.
