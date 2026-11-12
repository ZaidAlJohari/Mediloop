// One-shot, in-memory hand-off of text the user has explicitly confirmed on a preview screen
// (e.g. "Help me draft questions"). It only fills the draft of a NEW conversation; nothing is sent
// until the user taps Send. Never stored, never put in a URL, and it expires after two minutes.
let pending: { text: string; at: number } | null = null;
export const HANDOFF_TTL_MS = 120000;
export const HANDOFF_MAX = 4000;
export function handOffDraft(text: string, now = Date.now()) {
  const trimmed = text.trim();
  pending = trimmed ? { text: trimmed.slice(0, HANDOFF_MAX), at: now } : null;
}
export function takeHandedOffDraft(now = Date.now()) {
  const value = pending && now - pending.at <= HANDOFF_TTL_MS ? pending.text : null;
  pending = null;
  return value;
}
