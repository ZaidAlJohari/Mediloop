// Safe text presentation only; never renders HTML, loads remote media, or writes a message.
export const STARTER_PROMPTS = [
  { key: 'term', label: 'Explain a health term', text: 'Help me understand a health term. Ask me which term I want explained.' },
  { key: 'visit', label: 'Prepare for a doctor visit', text: 'Help me prepare questions for a doctor visit. Ask me what I would like to discuss.' },
  { key: 'symptoms', label: 'Organize my symptoms', text: 'Help me organize the symptoms I describe for a clinician, without diagnosing me. Ask me what I have noticed.' },
] as const;
// Route-safe starter lookup: only fixed, generic texts can prefill a draft (never user data).
export function starterText(key: unknown) {
  return typeof key === 'string' ? STARTER_PROMPTS.find(p => p.key === key)?.text ?? null : null;
}
export type TextBlock = { kind: 'paragraph' | 'heading' | 'list' | 'code'; text: string };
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
    if (/^\s*(?:[-*+]\s+|\d+[.)]\s+)/.test(line)) { flush(); result.push({ kind: 'list', text: line.replace(/^\s*[-*+]\s+/, '• ') }); continue; }
    if (!line.trim()) flush(); else buffer.push(line);
  }
  flush();
  return result.length ? result : [{ kind: 'paragraph', text: content }];
}
export async function copyMessage(content: string, write: (text: string) => Promise<boolean>) {
  try { return await write(content) ? 'Copied' : 'Copy failed. Try again.'; }
  catch { return 'Copy failed. Try again.'; }
}
