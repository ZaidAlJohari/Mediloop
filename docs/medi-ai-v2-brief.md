# Medi AI v2 — brief (from Zaid)

New branch `work/medi-ai-v2` from `main`. Commit per step with all checks passing (tsc, lint, node --test tests/*.test.mjs, SQL tests, expo-doctor, expo export web + ios). No deploys, no backend or database changes. Read `src/app/(tabs)/ai.tsx`, `src/app/ai-chat.tsx` and `src/features/medi-ai/*` first and propose a short plan before editing.

**Goal:** Medi AI should feel like a premium, calm chat. The conversation is the focus, not the list of old chats. It must not look "AI-generated": no purple, no sparkles, no glow, no cards inside cards.

## 1. Structure
- The Medi AI tab opens straight into a chat: the last unfinished conversation, or a fresh one. No full-screen list of past chats.
- Past chats move into a compact **History** panel: a header icon opens a sheet (side panel on wide web) with a searchable, date-grouped list (Today / Yesterday / Earlier), one line per chat (title + time), and delete via swipe or menu. A **New chat** button sits in the header.
- Keep every existing capability: pagination, titles, delete, privacy notes, daily-limit messages, slow-reply recovery, follow-up chips and copy.

## 2. Premium look
- Clean header: "Medi AI" + a subtle status line ("General health information, not a diagnosis"), with History and New chat icons.
- User messages are compact right-aligned bubbles. Medi AI replies are full-width text (no heavy card), with comfortable line height, good heading/list typography and tabular numbers. Copy appears on long-press/hover.
- Empty state: a short greeting ("Ask about a term, a result, or how to prepare for a visit") + 3 starter chips. No big illustrations.
- The composer is pinned to the bottom, rounded, grows to ~5 lines, and respects the safe area and keyboard. Send is only active when there's text.
- Light and dark, Arabic RTL, and WCAG AA (existing tests must still pass).

## 3. Smoothness
- Optimistic sending: the user's message appears instantly. Auto-scroll smoothly to the newest message only when the user is already near the bottom.
- Gentle entrance animation for new messages. Keep the block-by-block reveal of replies, with no layout jumps when a reply arrives. Respect Reduce Motion.
- Keyboard: the list never hides behind the keyboard (iOS and Android), and opening a chat focuses the input quickly.

## 4. Waiting status with personality
- Replace "Preparing a reply…" with a rotating status next to the loop loader, changing every ~2 s, from a fixed list: "Taking a pulse…", "Scrubbing in…", "Connecting the dots…", "Checking the chart…" (only as a metaphor — never imply it reads the user's records), "Mulling it over…", "Looping it together…", "Warming up the stethoscope…". Arabic for each. Keep "Still working…" after 15 s.
- Reduce Motion: one static word, no rotation. Screen readers get a single "Medi AI is replying" announcement, not every rotation.

## 5. Enter to send
- Web/desktop: Enter sends, Shift+Enter makes a new line. Ignore Enter during IME composition (Arabic/Asian keyboards) and while a send is in progress.
- iOS/Android: the return key shows "Send" and sends (multiline input with `submitBehavior="submit"`). Keep the existing duplicate-send protection.

## 6. Tests and handover
- Tests for: Enter/Shift+Enter, the IME guard, status rotation (and Reduce Motion), the History panel (open/select/delete), and that the tab opens into a chat, not a list.
- Screenshots (light/dark, EN/AR, SAMPLE-labelled, preview screens removed before committing) in `docs/screenshots/medi-ai-v2-*`.
- Then stop and summarise.
