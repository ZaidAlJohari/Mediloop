// Medi AI v2: optimistic send, waiting status, Enter to send, History grouping/search, resume rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTypeScript } from './load-typescript.mjs';
const m = await loadTypeScript(new URL('../src/features/medi-ai/chat-model.ts', import.meta.url));
const ui = await loadTypeScript(new URL('../src/features/medi-ai/chat-ui-model.ts', import.meta.url));
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const conv = (n, updated_at, title = 'Chat ' + n) => ({ id: uuid(n), user_id: uuid(90), title, created_at: updated_at, updated_at });

function fixture(overrides = {}) {
  let n = 0, release;
  const gate = new Promise(r => { release = r; });
  const conversation = { id: uuid(1), user_id: uuid(90), title: null, created_at: '2026-11-13T10:00:00Z', updated_at: '2026-11-13T10:00:00Z' };
  const io = {
    uuid: () => uuid(++n),
    ensureConversation: async id => ({ ...conversation, id }), conversation: async id => ({ ...conversation, id }), title: async () => {},
    messages: async () => ({ rows: [
      { id: uuid(2), conversation_id: uuid(1), role: 'user', content: 'Hello there', created_at: '2026-11-13T10:00:00.000001+00:00' },
      { id: uuid(3), conversation_id: uuid(1), role: 'assistant', content: 'Reply', created_at: '2026-11-13T10:00:01.000001+00:00' }], next: null }),
    invoke: async () => { await gate; }, remove: async () => {}, ...overrides,
  };
  return { chat: m.createChat(io), release };
}

test('Optimistic send: the message shows at once, then is replaced by the saved one (no duplicate)', async () => {
  const { chat, release } = fixture();
  chat.draft('  Hello there  ');
  const sending = chat.send();
  await new Promise(r => setTimeout(r, 0));
  const during = chat.snapshot();
  assert.equal(during.pending?.content, 'Hello there'); assert.equal(during.pending?.role, 'user'); assert.equal(during.pending?.id, m.PENDING_ID);
  assert.equal(during.draft, '  Hello there  ', 'the draft is kept until the send succeeds');
  assert.equal(during.busy, true);
  release(); await sending;
  const after = chat.snapshot();
  assert.equal(after.pending, null); assert.equal(after.draft, '');
  assert.deepEqual(after.messages.map(x => x.content), ['Hello there', 'Reply']);
});
test('Optimistic send: a message that was not saved disappears and the draft comes back', async () => {
  const fail = async () => { throw new m.ChatFailure('not_saved', 'not_saved'); };
  const { chat } = fixture({ invoke: fail });
  chat.draft('Keep me'); await chat.send();
  assert.equal(chat.snapshot().pending, null); assert.equal(chat.snapshot().draft, 'Keep me');
  const limited = fixture({ invoke: async () => { throw new m.ChatFailure('not_saved', 'not_saved', 'daily_limit_reached'); } }).chat;
  limited.draft('Over the limit'); await limited.send();
  assert.equal(limited.snapshot().pending, null); assert.match(limited.snapshot().error, /30 Medi AI messages/);
});
test('Optimistic send: an uncertain send keeps showing the message while it checks, and never resends', async () => {
  let invokes = 0;
  const { chat } = fixture({ invoke: async () => { invokes++; throw new m.ChatFailure('saved', 'unknown'); } });
  chat.draft('Maybe saved'); await chat.send();
  assert.equal(chat.snapshot().recovery, true); assert.equal(chat.snapshot().pending?.content, 'Maybe saved');
  chat.dispose(); assert.equal(invokes, 1);
});

test('Waiting status rotates every 2 s through the fixed list; Reduce Motion shows one static status', () => {
  assert.equal(ui.STATUS_INTERVAL_MS, 2000);
  assert.deepEqual([...ui.WAITING_STATUSES], ['Taking a pulse…', 'Scrubbing in…', 'Connecting the dots…', 'Checking the chart…',
    'Mulling it over…', 'Looping it together…', 'Warming up the stethoscope…']);
  assert.equal(ui.waitingStatus(0, false), 'Taking a pulse…');
  assert.equal(ui.waitingStatus(1999, false), 'Taking a pulse…');
  assert.equal(ui.waitingStatus(2000, false), 'Scrubbing in…');
  assert.equal(ui.waitingStatus(14000, false), 'Taking a pulse…', 'wraps around');
  for (const t of [0, 2000, 9000, 60000]) assert.equal(ui.waitingStatus(t, true), ui.STATIC_STATUS, 'no rotation with Reduce Motion');
  assert.equal(ui.waitingStatus(-5, false), 'Taking a pulse…');
  for (const s of ui.WAITING_STATUSES) assert.doesNotMatch(s, /your (record|chart|data|reading)/i, 'a metaphor, never a claim about the user');
});
test('Enter sends, Shift+Enter is a new line, IME composition and in-flight sends are ignored', () => {
  assert.equal(ui.composerKeyAction({ key: 'Enter' }, false), 'send');
  assert.equal(ui.composerKeyAction({ key: 'Enter', shiftKey: true }, false), 'newline');
  assert.equal(ui.composerKeyAction({ key: 'Enter', isComposing: true }, false), 'none', 'Arabic/Asian IME confirming a word');
  assert.equal(ui.composerKeyAction({ key: 'Enter', keyCode: 229 }, false), 'none', 'Safari reports composition as keyCode 229');
  assert.equal(ui.composerKeyAction({ key: 'Enter' }, true), 'ignore', 'no duplicate send');
  assert.equal(ui.composerKeyAction({ key: 'a' }, false), 'none');
});
test('The composer grows to about five lines, then scrolls', () => {
  assert.equal(ui.composerHeight(10), ui.COMPOSER_MIN); assert.equal(ui.COMPOSER_MIN, 46);
  assert.equal(ui.composerHeight(90.2), 91); assert.equal(ui.composerHeight(900), ui.COMPOSER_MAX); assert.equal(ui.COMPOSER_MAX, 134);
  assert.equal(ui.composerHeight(Number.NaN), ui.COMPOSER_MIN);
});
test('The tab resumes the latest conversation only if it was active in the last 12 hours', () => {
  const now = Date.parse('2026-11-13T12:00:00Z');
  assert.equal(ui.conversationToResume([], now), null);
  assert.equal(ui.conversationToResume([conv(1, '2026-11-13T01:00:00Z'), conv(2, '2026-11-12T01:00:00Z')], now), uuid(1));
  assert.equal(ui.conversationToResume([conv(1, '2026-11-12T23:59:00Z')], now), null);
  assert.equal(ui.conversationToResume([conv(1, 'not a date')], now), null);
});
test('History groups into Today / Yesterday / Earlier and searches titles (accents, Arabic diacritics, untitled)', () => {
  const now = new Date(2026, 10, 13, 15, 0).getTime(), at = (d, h) => new Date(2026, 10, d, h).toISOString();
  const rows = [conv(1, at(13, 9), 'Blood pressure readings'), conv(2, at(13, 0), 'Café visit prep'), conv(3, at(12, 23), 'سُؤال عن التحليل'),
    conv(4, at(12, 0), null), conv(5, at(1, 8), 'Old chat')];
  const groups = ui.historyGroups(rows, '', 'New conversation', now);
  assert.deepEqual(groups.map(g => [g.key, g.rows.map(r => r.id)]), [['today', [uuid(1), uuid(2)]], ['yesterday', [uuid(3), uuid(4)]], ['earlier', [uuid(5)]]]);
  assert.deepEqual(ui.historyGroups(rows, 'cafe', 'New conversation', now).flatMap(g => g.rows.map(r => r.id)), [uuid(2)]);
  assert.deepEqual(ui.historyGroups(rows, 'سؤال', 'New conversation', now).flatMap(g => g.rows.map(r => r.id)), [uuid(3)], 'diacritics ignored');
  assert.deepEqual(ui.historyGroups(rows, 'new conv', 'New conversation', now).flatMap(g => g.rows.map(r => r.id)), [uuid(4)]);
  assert.deepEqual(ui.historyGroups(rows, 'zzz', 'New conversation', now), []);
  assert.deepEqual(Object.values(ui.HISTORY_GROUP_LABELS), ['Today', 'Yesterday', 'Earlier']);
});

// ── UI wiring (source checks; behaviour is covered above and in the browser run) ─────────────────
import { readFileSync, existsSync } from 'node:fs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('src/features/medi-ai/chat-screen.tsx'), bubble = read('src/features/medi-ai/message-bubble.tsx');
const panel = read('src/features/medi-ai/history-panel.tsx'), tab = read('src/app/(tabs)/ai.tsx');

test('The Medi AI tab opens straight into a chat (resume or fresh), never a list of past chats', () => {
  assert.equal(existsSync(new URL('../src/features/medi-ai/conversations-screen.tsx', import.meta.url)), false, 'the full-screen list is gone');
  assert.doesNotMatch(tab, /ConversationsScreen/);
  assert.match(tab, /<ChatScreen key=\{\(open\.id \?\? 'new'\) \+ ':' \+ open\.nonce\} userId=\{userId\} conversationId=\{open\.id \?\? undefined\}/);
  assert.match(tab, /\{ id: conversationToResume\(page\.rows\), nonce: 0, focus: false \}/, 'latest chat if active in the last 12 hours');
  assert.match(tab, /\.catch\(\(\) => \{ if \(active\) setOpen\(current => current \?\? \{ id: null, nonce: 0, focus: false \}\); \}\)/, 'offline: a fresh chat');
  assert.match(tab, /onNewChat=\{\(\) => setOpen\(current => \(\{ id: null, nonce: \(current\?\.nonce \?\? 0\) \+ 1, focus: true \}\)\)\}/);
});
test('Header: Medi AI + status line, with History, New chat and privacy; the /ai-chat route keeps Back', () => {
  assert.match(screen, /<Text accessibilityRole="header" numberOfLines=\{1\} style=\{s\.brand\}>Medi AI<\/Text>/);
  assert.match(screen, /<Text numberOfLines=\{1\} style=\{\[ui\.caption, s\.subtitle\]\}>\{tr\(SAFETY_NOTICE\)\}<\/Text>/);
  assert.match(screen, /export const SAFETY_NOTICE = ANSWER_FOOTER;/);
  assert.match(screen, /<IconButton label=\{tr\('History'\)\} icon="clock" onPress=\{\(\) => setHistory\(true\)\} quiet \/>/);
  assert.match(screen, /<IconButton label=\{tr\('New chat'\)\} icon="edit" onPress=\{newChat\} disabled=\{state\.busy\} quiet \/>/);
  assert.match(screen, /\{!embedded && <IconButton label=\{tr\('Back'\)\}/);
  assert.match(screen, /tr\(PRIVACY_NOTICE\)/, 'privacy notes kept');
});
test('History panel: opens from the header, selecting switches chats, delete needs a confirmation', () => {
  assert.match(screen, /<HistoryPanel userId=\{userId\} visible=\{history\} onClose=\{\(\) => setHistory\(false\)\}/);
  assert.match(panel, /onOpen=\{\(\) => \{ onSelect\(item\.row\.id\); close\(\); \}\}/);
  assert.match(panel, /onRequestClose=\{close\} onShow=\{\(\) => void load\(\)\}/, 'fresh list each time it opens');
  assert.match(panel, /<IconButton label=\{tr\('More options for \{title\}', \{ title \}\)\} icon="more-horizontal" onPress=\{onMenu\} quiet \/>/);
  assert.match(panel, /tr\('Delete this chat and all its messages\?'\)/);
  assert.match(panel, /await service\.remove\(id\);\s*setRows\(previous => previous\.filter\(row => row\.id !== id\)\); setMenu\(null\);\s*if \(id === currentId\) onDeletedCurrent\(\);/);
  assert.match(panel, /deleteBlocked=\{item\.row\.id === currentId && currentBusy\}/, 'the open chat cannot be deleted mid-reply');
  assert.match(panel, /const side = Platform\.OS === 'web' && width >= WIDE_WEB;/, 'side panel on wide web, sheet elsewhere');
  assert.match(panel, /historyGroups\(/); assert.match(panel, /tr\(HISTORY_GROUP_LABELS\[item\.key\]\)/);
  assert.match(panel, /!!next && <Button title=\{loading \? tr\('Loading…'\) : tr\('Load more conversations'\)\}/, 'pagination kept');
});
test('Composer: Enter sends on web (IME and in-flight guarded); phones send from the return key', () => {
  assert.match(screen, /if \(Platform\.OS !== 'web'\) return;/);
  assert.match(screen, /const action = composerKeyAction\(/);
  assert.match(screen, /state\.busy \|\| state\.loading \|\| state\.recovery\);\s*if \(action === 'send' \|\| action === 'ignore'\) e\.preventDefault\?\.\(\);\s*if \(action === 'send'\) void send\(\);/);
  assert.match(screen, /submitBehavior=\{Platform\.OS === 'web' \? undefined : 'submit'\} returnKeyType=\{Platform\.OS === 'web' \? undefined : 'send'\}/);
  assert.match(screen, /onSubmitEditing=\{Platform\.OS === 'web' \? undefined : \(\) => void send\(\)\}/);
  assert.match(screen, /async function send\(\) \{\s*if \(state\.busy \|\| state\.loading \|\| state\.recovery \|\| !validMessage\(state\.draft\)\) return;/, 'duplicate-send guard kept');
  assert.match(screen, /disabled=\{!canSend\}/); assert.match(screen, /const canSend = !blocked && !state\.recovery && validMessage\(state\.draft\);/);
  assert.match(screen, /onContentSizeChange=\{event => setInputHeight\(composerHeight\(event\.nativeEvent\.contentSize\.height\)\)\}/);
});
test('Optimistic UI: the pending message is listed and the composer clears; replies keep the block reveal', () => {
  assert.match(screen, /const data = state\.pending \? \[\.\.\.state\.messages, state\.pending\] : state\.messages;/);
  assert.match(screen, /const composerText = state\.pending \? '' : state\.draft;/);
  assert.match(screen, /arriving=\{item\.id === PENDING_ID \|\| \(item\.role === 'assistant' && state\.arrivingIds\.includes\(item\.id\)\)\}/);
  assert.match(screen, /if \(nearBottom\.current\) list\.current\?\.scrollToEnd\(\{ animated: animate && /, 'auto-scroll only near the bottom, smooth unless Reduce Motion');
});
test('Waiting status: rotating words hidden from screen readers, one fixed announcement, Still working after 15 s', () => {
  assert.match(bubble, /const status = useWaitingStatus\(reduced\);/);
  assert.match(bubble, /<Text style=\{s\.status\} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">\{tr\(status\)\}<\/Text>/);
  assert.match(bubble, /<Text accessibilityLiveRegion="polite" style=\{ui\.caption\}>\{tr\(REPLYING_ANNOUNCEMENT\)\}<\/Text>/);
  assert.match(bubble, /if \(Platform\.OS === 'ios'\) AccessibilityInfo\.announceForAccessibility\(tr\(REPLYING_ANNOUNCEMENT\)\);/);
  assert.doesNotMatch(bubble, /Preparing a reply/);
  const hook = read('src/features/medi-ai/waiting-status.ts');
  assert.match(hook, /if \(reduced\) return;/); assert.match(hook, /return \(\) => clearTimeout\(timer\);/); assert.doesNotMatch(hook, /setInterval/);
});
test('Replies are full-width text (no card); your messages are compact end-aligned bubbles; Copy on long-press/hover', () => {
  assert.match(bubble, /assistant: \{ alignSelf: 'stretch', gap: 10, paddingVertical: 4 \}/);
  assert.doesNotMatch(bubble.match(/assistant: \{[^}]*\}/)[0], /backgroundColor|borderWidth/, 'no card around replies');
  assert.match(bubble, /userWrap: \{ alignSelf: 'flex-end', maxWidth: '86%'/);
  assert.match(bubble, /onLongPress=\{\(\) => reveal\(\)\}/); assert.match(bubble, /onHoverIn=/);
  assert.match(bubble, /accessibilityActions=\{\[\{ name: 'copy', label: tr\('Copy response'\) \}\]\}/);
  assert.match(bubble, /fontVariant: \['tabular-nums'\]/);
  for (const f of [screen, bubble, panel]) assert.doesNotMatch(f, /violet|purple|sparkle|✨|wand|glow|shadow(Color|Radius)/i);
});

test('v2 polish: no Refresh link (pull-to-refresh + refresh on open), one-line subtitle, short empty note, quiet sending button', () => {
  assert.doesNotMatch(screen, /Refresh messages|refresh-cw/, 'no refresh link at the top');
  assert.match(screen, /refreshControl=\{state\.conversation \? <RefreshControl refreshing=\{pulling\}/);
  assert.match(screen, /onRefresh=\{\(\) => \{ setPulling\(true\); void chat\.refresh\(\)\.finally\(\(\) => setPulling\(false\)\); \}\}/);
  assert.match(screen, /useEffect\(\(\) => \{ chat\.activate\(\); void chat\.refresh\(\); return chat\.dispose; \}, \[chat\]\);/, 'refreshes when a chat opens');
  assert.match(screen, /!!state\.next && |state\.next \? <View style=\{s\.listActions\}>/, 'Load earlier messages kept');
  const text = read('src/features/medi-ai/chat-presentation.ts');
  assert.match(text, /ANSWER_FOOTER = 'General information, not a diagnosis\.'/);
  assert.match(screen, /EMPTY_PRIVACY_NOTE = 'Medi AI only sees what you type here\. Your MediLoop records stay private\.'/);
  assert.match(screen, /<Text style=\{\[ui\.caption, s\.center\]\}>\{tr\(EMPTY_PRIVACY_NOTE\)\}<\/Text>/);
  const sendButton = screen.slice(screen.indexOf("accessibilityLabel={state.busy ? tr('Sending message')"), screen.indexOf('</MotionPressable>', screen.indexOf("tr('Sending message')")));
  assert.doesNotMatch(sendButton, /ActivityIndicator/, 'no generic spinner on Send');
  assert.match(sendButton, /disabled=\{!canSend\}/); assert.match(sendButton, /color=\{canSend \? t\.color\.onAccent : t\.color\.muted\}/);
});
