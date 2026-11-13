import { randomUUID } from 'expo-crypto';
import { getDataClient } from '@/lib/supabase';
import { getLanguage } from '@/i18n';
import { ChatFailure, confirmedResponse, cursorFilter, INVOKE_TIMEOUT_MS, readFailure, validId,
  type ChatIO, type Conversation, type Cursor, type Message, type Page } from './chat-model';

const PAGE_SIZE = 30;
function checkedId(id: string) { if (!validId(id)) throw new Error('invalid_id'); return id; }
function page<T extends { id: string }>(rows: T[], column: keyof T): Page<T> {
  const visible = rows.slice(0, PAGE_SIZE);
  const last = visible.at(-1);
  return { rows: visible, next: rows.length > PAGE_SIZE && last ? { id: last.id, at: String(last[column]) } : null };
}
async function bounded<T>(run: (signal: AbortSignal) => PromiseLike<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try { return await run(controller.signal); } finally { clearTimeout(timer); }
}
export function createChatService(userId: string): ChatIO & {
  conversations: (cursor?: Cursor) => Promise<Page<Conversation>>;
} {
  const client = getDataClient();
  async function authenticate() {
    // Local session check prevents a stale screen from writing under a switched account.
    // Supabase validates the JWT and ownership through RLS; the function also calls getUser.
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const { data, error } = await Promise.race([
        client.auth.getSession(),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new ChatFailure('not_saved', 'not_saved')), 20000); }),
      ]);
      if (error || data.session?.user.id !== userId) throw new ChatFailure('not_saved', 'not_saved');
    } catch { throw new ChatFailure('not_saved', 'not_saved'); }
    finally { clearTimeout(timer); }
  }
  async function conversation(id: string) {
    await authenticate();
    const { data, error } = await bounded(signal => client.from('ai_conversations').select('*')
      .eq('id', checkedId(id)).eq('user_id', userId).abortSignal(signal).single());
    if (error || !data) throw new Error('conversation_unavailable');
    return data;
  }
  return {
    uuid: randomUUID, conversation,
    async conversations(cursor) {
      await authenticate();
      let query = client.from('ai_conversations').select('*').eq('user_id', userId)
        .order('updated_at', { ascending: false }).order('id', { ascending: false }).limit(PAGE_SIZE + 1);
      if (cursor) query = query.or(cursorFilter('updated_at', cursor).slice(3, -1));
      const { data, error } = await bounded(signal => query.abortSignal(signal));
      if (error || !data) throw new Error('history_unavailable');
      return page(data, 'updated_at');
    },
    async ensureConversation(id) {
      await authenticate();
      // Retry after a lost insert response looks up the same client-generated ID first.
      const { data: existing, error: lookupError } = await bounded(signal => client.from('ai_conversations')
        .select('*').eq('id', checkedId(id)).eq('user_id', userId).abortSignal(signal).maybeSingle());
      if (lookupError) throw new Error('conversation_unavailable');
      if (existing) return existing;
      const { data, error } = await bounded(signal => client.from('ai_conversations')
        .insert({ id, user_id: userId, title: null }).select('*').abortSignal(signal).single());
      if (error || !data) throw new Error('conversation_creation_not_confirmed');
      return data;
    },
    async title(id, title) {
      await authenticate();
      const { data, error } = await bounded(signal => client.from('ai_conversations').update({ title })
        .eq('id', checkedId(id)).eq('user_id', userId).select('id').abortSignal(signal).single());
      if (error || !data) throw new Error('title_not_saved');
    },
    async messages(id, cursor) {
      await authenticate();
      let query = client.from('ai_messages').select('id,conversation_id,role,content,created_at')
        .eq('conversation_id', checkedId(id)).order('created_at', { ascending: false })
        .order('id', { ascending: false }).limit(PAGE_SIZE + 1);
      if (cursor) query = query.or(cursorFilter('created_at', cursor).slice(3, -1));
      const { data, error } = await bounded(signal => query.abortSignal(signal));
      if (error || !data) throw new Error('messages_unavailable');
      return page<Message>(data, 'created_at');
    },
    async invoke(body) {
      await authenticate();
      try {
        const { data, error, response } = await client.functions.invoke('medi-ai?lang=' + getLanguage(), { body, timeout: INVOKE_TIMEOUT_MS });
        if (error) {
          let safeBody: unknown;
          try { safeBody = await response?.json(); } catch { /* Never expose raw errors. */ }
          throw readFailure(safeBody);
        }
        if (!confirmedResponse(data, body.conversation_id, body.request_id)) throw new ChatFailure();
      } catch (error) { throw error instanceof ChatFailure ? error : new ChatFailure(); }
    },
    async remove(id) {
      await authenticate();
      const { data, error } = await bounded(signal => client.from('ai_conversations').delete()
        .eq('id', checkedId(id)).eq('user_id', userId).select('id').abortSignal(signal));
      if (error || data?.length !== 1) throw new Error('delete_not_confirmed');
    },
  };
}
