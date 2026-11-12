// Safe text presentation only; never renders HTML, loads remote media, or writes a message.
import { tr } from '@/i18n';
export const STARTER_PROMPTS = [
  { key: 'term', label: 'Explain a health term', text: 'Help me understand a health term. Ask me which term I want explained.' },
  { key: 'visit', label: 'Prepare for a doctor visit', text: 'Help me prepare questions for a doctor visit. Ask me what I would like to discuss.' },
  { key: 'symptoms', label: 'Organize my symptoms', text: 'Help me organize the symptoms I describe for a clinician, without diagnosing me. Ask me what I have noticed.' },
] as const;
// Route-safe starter lookup: only fixed, generic texts can prefill a draft (never user data).
export function starterText(key: unknown) {
  const text = typeof key === 'string' ? STARTER_PROMPTS.find(p => p.key === key)?.text : undefined;
  return text ? tr(text) : null;
}
// Generic follow-ups offered under the latest reply. A tap only fills the draft; nothing is sent
// until the user taps Send. They never suggest a diagnosis, condition or treatment.
export const FOLLOW_UPS = [
  { key: 'simpler', label: 'Explain more simply', text: 'Can you explain that more simply?' },
  { key: 'doctor', label: 'Questions for my doctor', text: 'What questions could I ask my doctor about this?' },
  { key: 'summary', label: 'Summarise the key points', text: 'Please summarise the key points in a short list.' },
] as const;
export const ANSWER_FOOTER = 'General information, not a diagnosis.' as const;
/** Stagger for revealing the blocks of a reply that has fully arrived (visual only, capped). */
export function revealDelay(index: number) { return Math.min(Math.max(0, index), 8) * 70; }
export type TextBlock = { kind: 'paragraph' | 'heading' | 'list' | 'code'; text: string; marker?: string };
export function messageBlocks(content: string): TextBlock[] {
  const lines = content.split('\n');
  // Bound component count for unusually line-heavy replies.
  if (lines.length > 160) return [{ kind: 'paragraph', text: content }];
  const result: TextBlock[] = [];
  let buffer: string[] = [];
  let code = false;
  const flush = () => { if (buffer.length) result.push({ kind: code ? 'code' : 'paragraph', text: buffer.join('\n') }); buffer = []; };
  for (const line of lines) {
    if (/^\s*```/.test(line)) { flush(); code = !code; continue; }
    if (code) { buffer.push(line); continue; }
    const heading = /^#{1,6}\s+(.+)$/.exec(line);
    if (heading) { flush(); result.push({ kind: 'heading', text: heading[1] }); continue; }
    const item = /^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/.exec(line);
    if (item) { flush(); result.push({ kind: 'list', marker: item[2] ? item[2] + '.' : '•', text: item[3] }); continue; }
    if (!line.trim()) flush(); else buffer.push(line);
  }
  flush();
  return result.length ? result : [{ kind: 'paragraph', text: content }];
}
export async function copyMessage(content: string, write: (text: string) => Promise<boolean>) {
  try { return await write(content) ? 'Copied' : 'Copy failed. Try again.'; }
  catch { return 'Copy failed. Try again.'; }
}
