// Medi AI v2: pure UI rules (unit-tested). No React, no I/O.
import type { Conversation } from './chat-model';

// ── Waiting status ───────────────────────────────────────────────────────────────────────────
// Light-hearted metaphors shown while a reply is prepared. "Checking the chart…" is a figure of
// speech only: Medi AI never reads the user's records (the app sends include_health_context: false).
export const WAITING_STATUSES = [
  'Taking a pulse…', 'Scrubbing in…', 'Connecting the dots…', 'Checking the chart…',
  'Mulling it over…', 'Looping it together…', 'Warming up the stethoscope…',
] as const;
export type WaitingStatus = typeof WAITING_STATUSES[number];
export const STATUS_INTERVAL_MS = 2000;
/** Reduce Motion: one static status, no rotation. */
export const STATIC_STATUS: WaitingStatus = 'Mulling it over…';
/** Screen readers hear this once, never each rotation. */
export const REPLYING_ANNOUNCEMENT = 'Medi AI is replying' as const;
export function waitingStatus(elapsedMs: number, reduced: boolean): WaitingStatus {
  if (reduced) return STATIC_STATUS;
  const step = Math.floor(Math.max(0, elapsedMs) / STATUS_INTERVAL_MS);
  return WAITING_STATUSES[step % WAITING_STATUSES.length];
}

// ── Enter to send (web/desktop) ──────────────────────────────────────────────────────────────
export type KeyInfo = { key?: string; shiftKey?: boolean; isComposing?: boolean; keyCode?: number };
/**
 * Enter sends, Shift+Enter is a new line. Nothing happens while an input method is composing
 * (Arabic/Asian keyboards: isComposing or keyCode 229) or while a send is already in progress.
 */
export function composerKeyAction(event: KeyInfo, sending: boolean): 'send' | 'newline' | 'ignore' | 'none' {
  if (event.key !== 'Enter') return 'none';
  if (event.isComposing || event.keyCode === 229) return 'none';
  if (event.shiftKey) return 'newline';
  return sending ? 'ignore' : 'send';
}

// ── Composer height ──────────────────────────────────────────────────────────────────────────
export const COMPOSER = { lineHeight: 22, paddingVertical: 12, minLines: 1, maxLines: 5 } as const;
export const COMPOSER_MIN = COMPOSER.lineHeight * COMPOSER.minLines + COMPOSER.paddingVertical * 2;
export const COMPOSER_MAX = COMPOSER.lineHeight * COMPOSER.maxLines + COMPOSER.paddingVertical * 2;
/** Grows with the text up to ~5 lines, then scrolls. */
export function composerHeight(contentHeight: number) {
  if (!Number.isFinite(contentHeight)) return COMPOSER_MIN;
  return Math.min(COMPOSER_MAX, Math.max(COMPOSER_MIN, Math.ceil(contentHeight)));
}

// ── Which conversation the Medi AI tab opens ────────────────────────────────────────────────
/** The latest conversation is resumed if it was active in the last 12 hours; otherwise a fresh chat. */
export const RESUME_WINDOW_MS = 12 * 60 * 60 * 1000;
export function conversationToResume(recent: readonly Conversation[], now = Date.now()): string | null {
  const latest = recent[0];
  if (!latest) return null;
  const at = Date.parse(latest.updated_at);
  return Number.isFinite(at) && now - at <= RESUME_WINDOW_MS && now - at >= -60000 ? latest.id : null;
}

// ── History panel ────────────────────────────────────────────────────────────────────────────
export type HistoryGroupKey = 'today' | 'yesterday' | 'earlier';
export const HISTORY_GROUP_LABELS = { today: 'Today', yesterday: 'Yesterday', earlier: 'Earlier' } as const satisfies Record<HistoryGroupKey, string>;
export type HistoryGroup = { key: HistoryGroupKey; rows: Conversation[] };
function dayStart(ms: number) { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); }
export function historyGroupOf(updatedAt: string, now = Date.now()): HistoryGroupKey {
  const at = Date.parse(updatedAt), today = dayStart(now);
  if (!Number.isFinite(at) || at >= today) return 'today';
  const yesterday = dayStart(today - 1);
  return at >= yesterday ? 'yesterday' : 'earlier';
}
/** Case- and accent-insensitive match on the title (Arabic diacritics and tatweel ignored too). */
export function normalizeForSearch(text: string) {
  return text.normalize('NFKD').replace(/[̀-ًͯ-ْٰـ]/g, '').toLocaleLowerCase().trim();
}
/** Search (title only, loaded rows only) then group, keeping newest first inside each group. */
export function historyGroups(rows: readonly Conversation[], query: string, untitled: string, now = Date.now()): HistoryGroup[] {
  const q = normalizeForSearch(query);
  const groups: Record<HistoryGroupKey, Conversation[]> = { today: [], yesterday: [], earlier: [] };
  for (const row of rows) {
    if (q && !normalizeForSearch(row.title || untitled).includes(q)) continue;
    groups[historyGroupOf(row.updated_at, now)].push(row);
  }
  return (['today', 'yesterday', 'earlier'] as const).filter(key => groups[key].length).map(key => ({ key, rows: groups[key] }));
}
