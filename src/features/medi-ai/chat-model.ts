// Pure frontend contract and send coordinator; no credentials or provider SDKs.
import { tr } from '@/i18n';
export type Conversation = { id: string; user_id: string; title: string | null; created_at: string; updated_at: string };
export type Message = { id: string; conversation_id: string; role: 'user' | 'assistant'; content: string; created_at: string };
export type Cursor = { id: string; at: string };
export type Page<T> = { rows: T[]; next: Cursor | null };
export type SavedState = 'saved' | 'not_saved' | 'unknown';
export type LimitCode = 'daily_limit_reached' | 'service_daily_limit_reached';
export class ChatFailure extends Error {
  constructor(public userState: SavedState = 'unknown', public assistantState: SavedState = 'unknown', public limit: LimitCode | null = null) {
    super('chat_request_failed');
  }
}
// Daily caps reset at midnight UAE time (server: Asia/Dubai). Drafts are always kept.
export const LIMIT_MESSAGES = {
  daily_limit_reached: 'You have used today’s 30 Medi AI messages. They reset at midnight UAE time. Your draft is still here.',
  service_daily_limit_reached: 'Medi AI has reached its daily limit for everyone. Please try again after midnight UAE time. Your draft is still here.',
} as const satisfies Record<LimitCode, string>;
export const MAX_MESSAGE = 32000;
// Timeout ladder (tested): the app waits longer than the function's whole budget, which is longer
// than the Gemini call, so a slow-but-successful reply is never abandoned by the app first.
// Function side: supabase/functions/medi-ai/backend.ts TIMEOUTS.
export const INVOKE_TIMEOUT_MS = 120000;
// After an uncertain send, quietly re-check the conversation for a late reply.
export const RECOVERY = { intervalMs: 5000, windowMs: 60000 } as const;
export const SLOW_NOTICE_MS = 15000;
export const NO_REPLY_MESSAGE = 'No reply arrived for this message. If Medi AI could not answer, it does not count towards today’s 30 messages.' as const;
export function titleFromMessage(input: string) {
  const normalized = input.trim().replace(/\s+/gu, ' ');
  if (!normalized) return 'New conversation';
  // Segment complete graphemes, including joined emoji and combining marks.
  const parts = typeof Intl.Segmenter === 'function'
    ? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(normalized), s => s.segment)
    : Array.from(normalized);
  let title = '';
  let count = 0;
  for (const part of parts) {
    const size = Array.from(part).length;
    if (count + size > 54) return title.trimEnd() + '…';
    title += part;
    count += size;
  }
  return title;
}
export function validMessage(text: string) {
  return !!text.trim() && Array.from(text).length <= MAX_MESSAGE &&
    !/\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(text);
}
export function validId(id: string) { return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id); }
export function cursorFilter(column: 'created_at' | 'updated_at', cursor: Cursor) {
  if (!validId(cursor.id) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|\+00:00)$/.test(cursor.at))
    throw new Error('invalid_cursor');
  return `or(${column}.lt.${cursor.at},and(${column}.eq.${cursor.at},id.lt.${cursor.id}))`;
}
function timestampKey(at: string) {
  const [seconds, fraction = ''] = at.replace(/(?:Z|\+00:00)$/, '').split('.');
  return seconds + '.' + fraction.padEnd(6, '0');
}
export function chronological(rows: Message[]) {
  return [...new Map(rows.map(row => [row.id, row])).values()].sort((a, b) =>
    timestampKey(a.created_at).localeCompare(timestampKey(b.created_at)) || a.id.localeCompare(b.id));
}
export function recentConversations(rows: Conversation[]) {
  return [...new Map(rows.map(row => [row.id, row])).values()].sort((a, b) =>
    timestampKey(b.updated_at).localeCompare(timestampKey(a.updated_at)) || b.id.localeCompare(a.id));
}
export function readFailure(body: unknown) {
  const b = body && typeof body === 'object' ? body as Record<string, unknown> : {};
  const state = (value: unknown): SavedState => value === 'saved' || value === 'not_saved' ? value : 'unknown';
  const limit = b.error === 'daily_limit_reached' || b.error === 'service_daily_limit_reached' ? b.error : null;
  return new ChatFailure(state(b.user_message_state), state(b.assistant_message_state), limit);
}
export function confirmedResponse(body: unknown, conversationId: string, requestId: string) {
  if (!body || typeof body !== 'object') return false;
  const b = body as Record<string, unknown>;
  const a = b.assistant as Record<string, unknown> | undefined;
  return b.conversation_id === conversationId && b.user_message_id === requestId &&
    b.used_health_context === false && b.health_measurement_count === 0 &&
    !!a && a.role === 'assistant' && typeof a.id === 'string' && validId(a.id) &&
    typeof a.content === 'string' && validMessage(a.content);
}
export type SendBody = { conversation_id: string; request_id: string; message: string; include_health_context: false };
export type ChatIO = {
  uuid: () => string;
  ensureConversation: (id: string) => Promise<Conversation>;
  conversation: (id: string) => Promise<Conversation>;
  title: (id: string, title: string) => Promise<void>;
  messages: (id: string, cursor?: Cursor) => Promise<Page<Message>>;
  invoke: (body: SendBody) => Promise<void>;
  remove: (id: string) => Promise<void>;
};
export type ChatState = {
  conversation: Conversation | null; messages: Message[]; next: Cursor | null;
  draft: string; busy: boolean; loading: boolean; error: string | null;
  recovery: boolean; refreshed: boolean; deleted: boolean; processing: boolean; arrivingIds: string[];
  /** True while quietly checking for a reply after an uncertain send. */
  checking: boolean;
  /** Optimistic copy of the message being sent, shown at once; replaced by the saved message. */
  pending: Message | null;
};
export const PENDING_ID = 'pending' as const;
const activeConversations = new Set<string>();
type Timing = { sleep: (ms: number) => Promise<void>; intervalMs: number; windowMs: number };
const realTiming: Timing = { sleep: ms => new Promise(resolve => setTimeout(resolve, ms)), ...RECOVERY };
export function createChat(io: ChatIO, existingId?: string, timing: Timing = realTiming) {
  let state: ChatState = { conversation: null, messages: [], next: null, draft: '', busy: false,
    loading: !!existingId, error: null, recovery: false, refreshed: false, deleted: false, processing: false, arrivingIds: [], checking: false, pending: null };
  let id = existingId;
  let created = !!existingId;
  let active = true;
  let working = false;
  const listeners = new Set<() => void>();
  const update = (patch: Partial<ChatState>) => {
    if (!active) return;
    state = { ...state, ...patch }; listeners.forEach(listener => listener());
  };
  async function fetchMessages(older = false, arrivalRequest?: string) {
    if (!id) return;
    const page = await io.messages(id, older ? state.next ?? undefined : undefined);
    const ordered = chronological(page.rows);
    const sentIndex = ordered.findIndex(message => message.id === arrivalRequest);
    const arriving = sentIndex < 0 ? [] : ordered.slice(sentIndex, sentIndex + 2)
      .filter((message, index) => index === 0 || message.role === 'assistant');
    update({ messages: chronological(older ? [...page.rows, ...state.messages] : page.rows), next: page.next,
      arrivingIds: arriving.map(message => message.id), pending: arrivalRequest ? null : state.pending });
  }
  // A reply can be saved by the function even when the app could not confirm it (slow network,
  // dropped connection). Re-read the conversation a few times; never resend or invent a reply.
  async function recover(conversationId: string, requestId: string) {
    update({ checking: true });
    for (let waited = 0; active && waited < timing.windowMs; waited += timing.intervalMs) {
      await timing.sleep(timing.intervalMs);
      if (!active || id !== conversationId || !state.recovery) break;
      try {
        const rows = chronological((await io.messages(conversationId)).rows);
        const sent = rows.findIndex(message => message.id === requestId);
        if (sent >= 0 && rows.slice(sent + 1).some(message => message.role === 'assistant')) {
          update({ error: null, recovery: false, refreshed: false, draft: '', checking: false });
          await fetchMessages(false, requestId);
          return;
        }
      } catch { /* Keep checking quietly until the window ends. */ }
    }
    if (!active || !state.recovery) { update({ checking: false }); return; }
    try { await fetchMessages(); } catch { /* The list stays as it was. */ }
    update({ checking: false, refreshed: true, error: tr(NO_REPLY_MESSAGE), pending: null });
  }
  return {
    snapshot: () => state,
    clearArrivals: () => update({ arrivingIds: [] }),
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    activate: () => { active = true; },
    dispose: () => { active = false; },
    draft: (draft: string) => { if (!working && !state.recovery) update({ draft }); },
    async refresh(older = false) {
      if (working || !active || (older && !state.next)) return;
      working = true; update({ loading: true });
      try {
        if (id) {
          const conversation = await io.conversation(id);
          update({ conversation });
          await fetchMessages(older);
        }
        update({ error: state.recovery ? state.error : null, refreshed: true });
      } catch { update({ error: tr('Could not load this conversation. Check your connection and refresh.') }); }
      finally { working = false; update({ loading: false }); }
    },
    continueWriting() {
      if (!working && state.recovery && state.refreshed)
        update({ recovery: false, draft: '', error: null, refreshed: false, pending: null });
    },
    async send() {
      if (working || !active || state.recovery || state.deleted || !validMessage(state.draft)) return;
      if (id && activeConversations.has(id)) {
        update({ error: tr('A message is still being sent in this conversation. Wait, then refresh.') }); return;
      }
      working = true;
      const message = state.draft.trim();
      // Optimistic: the message shows at once. The draft is kept until the send succeeds.
      update({ busy: true, error: null, refreshed: false, arrivingIds: [], pending: { id: PENDING_ID, conversation_id: id ?? '',
        role: 'user', content: message, created_at: new Date().toISOString() } });
      let invoked = false;
      let succeeded = false;
      let requestId: string | undefined;
      try {
        // Keep this ID after an ambiguous insert: ensureConversation reconciles that SAME ID.
        if (!id) id = io.uuid();
        activeConversations.add(id);
        if (!created) {
          const conversation = await io.ensureConversation(id);
          created = true;
          update({ conversation });
          if (!active) return;
          try {
            const title = titleFromMessage(message);
            await io.title(id, title);
            update({ conversation: { ...conversation, title } });
          } catch { /* Title is optional; a failed title write never blocks chat. */ }
        }
        if (!active) return;
        invoked = true;
        update({ processing: true });
        requestId = io.uuid();
        await io.invoke({ conversation_id: id, request_id: requestId, message, include_health_context: false });
        succeeded = true;
        update({ draft: '', processing: false });
        await fetchMessages(false, requestId);
      } catch (error) {
        const failure = error instanceof ChatFailure ? error : new ChatFailure();
        const uncertain = invoked && (succeeded || failure.userState !== 'not_saved' || failure.assistantState !== 'not_saved');
        if (!succeeded && !uncertain && failure.limit) { update({ error: tr(LIMIT_MESSAGES[failure.limit]), recovery: false, refreshed: false, pending: null }); return; }
        const detail = succeeded
          ? tr('Your reply was saved, but could not be loaded. Refresh to see the conversation.')
          : uncertain
            ? (failure.userState === 'saved'
              ? tr('Your message was saved. The reply could not be confirmed.')
              : tr('Your message or reply may already be saved.'))
            : tr('Could not send your message. Your draft is still here. Check your connection before trying again.');
        update({ error: detail + (uncertain ? ' ' + tr('Checking for the reply… This message will not be resent.') : ''),
          recovery: uncertain, refreshed: false, pending: uncertain && !succeeded ? state.pending : null });
        if (uncertain && id && requestId) void recover(id, requestId);
        // Do not silently retry generation or invent an assistant response.
      } finally { if (id) activeConversations.delete(id); working = false; update({ busy: false, processing: false }); }
    },
    async remove(confirmed: boolean) {
      if (!confirmed || working || !id || !active || activeConversations.has(id)) return false;
      working = true; update({ busy: true });
      try { await io.remove(id); update({ deleted: true }); return true; }
      catch { update({ error: tr('Deletion could not be confirmed. Refresh to check whether the conversation still exists.') }); return false; }
      finally { working = false; update({ busy: false }); }
    },
  };
}
