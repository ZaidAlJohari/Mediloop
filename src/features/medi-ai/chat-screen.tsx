// Medi AI v2 chat: the conversation is the focus. Header (title, status line, History, New chat,
// privacy), messages (compact bubbles for you, full-width reading text for Medi AI), and a composer
// pinned to the bottom. Past chats live in the History panel.
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentRef } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, RefreshControl, Text, TextInput, View, type TextInputKeyPressEvent } from 'react-native';
import { LoopLoader } from '@/design/loop';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, GuestBanner, Icon, IconButton, useUI } from '@/design/primitives';
import { makeStyles, useTheme } from '@/design/theme';
import { createChat, MAX_MESSAGE, PENDING_ID, validMessage, type Message } from './chat-model';
import { createChatService } from './chat-service';
import { MotionPressable, useMotion, useSuccessFeedback } from '@/design/motion';
import { AIProcessing, MessageBubble } from './message-bubble';
import { ANSWER_FOOTER, FOLLOW_UPS, STARTER_PROMPTS, starterText } from './chat-presentation';
import { composerHeight, composerKeyAction, COMPOSER, COMPOSER_MAX, COMPOSER_MIN } from './chat-ui-model';
import { HistoryPanel } from './history-panel';
import { takeHandedOffDraft } from './draft-handoff';
import { useVoiceInput } from './voice-button';
import { appendTranscript } from './voice-model';
import { tr } from '@/i18n';
import { requireAccount } from '@/lib/guest-mode';

export const PRIVACY_NOTICE = 'Medi AI uses what you type in this conversation. Your connected MediLoop health measurements and records are not shared with Medi AI.' as const;
/** Header subtitle: the same words as under every reply; one line on a 320–375 px phone. */
export const SAFETY_NOTICE = ANSWER_FOOTER;
/** Short privacy note in the empty state (the full notice stays behind the info button). */
export const EMPTY_PRIVACY_NOTE = 'Medi AI only sees what you type here. Your MediLoop records stay private.' as const;
export const GREETING = 'Ask about a term, a result, or how to prepare for a visit' as const;
// Web only (not in React Native's style types): the pill's border shows focus instead.
const WEB_NO_OUTLINE = (Platform.OS === 'web' ? { outlineStyle: 'none' } : null) as object | null;

type Props = {
  userId: string; conversationId?: string; starter?: string;
  /** Tab mode: switch chats in place. Without these (the /ai-chat route) the screen navigates. */
  onNewChat?: () => void; onOpenConversation?: (id: string) => void;
  /** Focus the composer on open (explicit opens; always on web). */
  focus?: boolean;
};
export function ChatScreen({ userId, conversationId, starter, onNewChat, onOpenConversation, focus = false }: Props) {
  const t = useTheme(), s = useSStyles(), ui = useUI();
  const chat = useMemo(() => createChat(createChatService(userId), conversationId), [userId, conversationId]);
  const { animate } = useMotion();
  const feedback = useSuccessFeedback();
  const state = useSyncExternalStore(chat.subscribe, chat.snapshot, chat.snapshot);
  const [info, setInfo] = useState(false);
  const [history, setHistory] = useState(false);
  const [inputHeight, setInputHeight] = useState(COMPOSER_MIN);
  const [focused, setFocused] = useState(false);
  const [pulling, setPulling] = useState(false);
  const list = useRef<FlatList<Message>>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const nearBottom = useRef(true);
  const addingOlder = useRef(false);
  const [newMessages, setNewMessages] = useState(false);
  const embedded = !!onNewChat;
  useEffect(() => { chat.activate(); void chat.refresh(); return chat.dispose; }, [chat]);
  // A contextual entry (e.g. Home before an appointment) may prefill a fixed, generic draft.
  // Nothing is sent until the user reviews it and taps Send.
  const starterUsed = useRef(false);
  useEffect(() => {
    // A new conversation may receive text the user confirmed elsewhere, or a fixed starter.
    if (starterUsed.current || conversationId) return;
    const text = takeHandedOffDraft() ?? starterText(starter);
    if (text) { starterUsed.current = true; chat.draft(text); }
  }, [chat, conversationId, starter]);
  useEffect(() => {
    if (!state.arrivingIds.length) return;
    const timer = setTimeout(chat.clearArrivals, 240);
    return () => clearTimeout(timer);
  }, [chat, state.arrivingIds]);
  // Opening a chat focuses the composer quickly (on phones only for explicit opens, so the keyboard
  // doesn't cover the starters every time the tab is shown).
  useEffect(() => {
    if (!focus && Platform.OS !== 'web') return;
    const timer = setTimeout(() => input.current?.focus(), Platform.OS === 'web' ? 0 : 250);
    return () => clearTimeout(timer);
  }, [focus, chat]);
  // Land on the newest message once the conversation has loaded.
  const loaded = !state.loading && state.messages.length > 0;
  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(() => { if (nearBottom.current) list.current?.scrollToEnd({ animated: false }); }, 60);
    return () => clearTimeout(timer);
  }, [loaded]);
  // Account-keyed screen and subscriptions isolate state. Pending work may finish saving on the server.
  const count = Array.from(state.draft).length;
  const blocked = state.busy || state.loading;
  function bottom() { nearBottom.current = true; setNewMessages(false); list.current?.scrollToEnd({ animated: animate }); }
  async function send() {
    if (state.busy || state.loading || state.recovery || !validMessage(state.draft)) return;
    // Guests keep their typed text; the sheet explains that Medi AI needs an account.
    if (!requireAccount()) return;
    nearBottom.current = true; setNewMessages(false);
    await chat.send();
    if (chat.snapshot().arrivingIds.length && !chat.snapshot().error) feedback();
  }
  // Web/desktop: Enter sends, Shift+Enter is a new line; never during IME composition or a send.
  function onKeyPress(event: TextInputKeyPressEvent) {
    if (Platform.OS !== 'web') return;
    const e = event as unknown as { key?: string; shiftKey?: boolean; preventDefault?: () => void;
      nativeEvent: { key?: string; shiftKey?: boolean; isComposing?: boolean; keyCode?: number } };
    const action = composerKeyAction({ key: e.key ?? e.nativeEvent.key, shiftKey: e.shiftKey ?? e.nativeEvent.shiftKey,
      isComposing: e.nativeEvent.isComposing, keyCode: e.nativeEvent.keyCode }, state.busy || state.loading || state.recovery);
    if (action === 'send' || action === 'ignore') e.preventDefault?.();
    if (action === 'send') void send();
  }
  function back() { if (router.canGoBack()) router.back(); else router.replace('/ai'); }
  const newChat = () => { if (onNewChat) onNewChat(); else router.replace('/ai-chat'); };
  const openConversation = (id: string) => { if (onOpenConversation) onOpenConversation(id); else router.replace({ pathname: '/ai-chat', params: { id } }); };
  // Generic follow-ups under the latest reply; a tap only fills an empty draft, never sends.
  // Voice: the transcript is appended to the draft only; nothing is sent automatically.
  const voice = useVoiceInput({ disabled: blocked || state.recovery, onTranscript: text => chat.draft(appendTranscript(chat.snapshot().draft, text)) });
  const last = state.messages[state.messages.length - 1];
  const followUps = last?.role === 'assistant' && !state.busy && !state.processing && !state.error && !state.recovery && !state.draft.trim();
  // Optimistic: the message being sent is shown at once and the composer clears; on failure the
  // draft comes back (the model keeps it until the send succeeds).
  const data = state.pending ? [...state.messages, state.pending] : state.messages;
  const composerText = state.pending ? '' : state.draft;
  const canSend = !blocked && !state.recovery && validMessage(state.draft);
  // All edges in both modes: inside a native tab, SafeAreaView's bottom inset includes the tab bar,
  // so the composer sits above it (and the keyboard avoids from there).
  return <SafeAreaView style={s.safe}>
    <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}>
      <View style={s.shell}>
        <View style={s.header}>
          {!embedded && <IconButton label={tr('Back')} icon="arrow-left" onPress={back} disabled={state.busy} quiet />}
          <Text accessibilityRole="header" numberOfLines={1} style={s.brand}>Medi AI</Text>
          <IconButton label={tr('About Medi AI and privacy')} icon="info" onPress={() => setInfo(value => !value)} quiet />
          <IconButton label={tr('History')} icon="clock" onPress={() => setHistory(true)} quiet />
          <IconButton label={tr('New chat')} icon="edit" onPress={newChat} disabled={state.busy} quiet />
        </View>
        {/* Full width under the icons, so it stays on one line even on a 320 px phone. */}
        <Text numberOfLines={1} style={[ui.caption, s.subtitle]}>{tr(SAFETY_NOTICE)}</Text>
        <GuestBanner />
        {!!info && <View style={s.notice}><Text style={ui.body}>{tr(PRIVACY_NOTICE)}</Text></View>}
        <FlatList ref={list} style={s.flex} contentContainerStyle={s.messages} data={data}
          keyExtractor={item => item.id} keyboardShouldPersistTaps="handled"
          maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          onLayout={() => { if (nearBottom.current) list.current?.scrollToEnd({ animated: false }); }}
          onScroll={event => {
            const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
            nearBottom.current = contentSize.height - contentOffset.y - layoutMeasurement.height < 120;
            if (nearBottom.current) setNewMessages(false);
          }} scrollEventThrottle={100}
          // Follow new content smoothly only when already near the bottom; otherwise offer a jump.
          onContentSizeChange={() => {
            if (addingOlder.current) { addingOlder.current = false; return; }
            if (nearBottom.current) list.current?.scrollToEnd({ animated: animate && (state.arrivingIds.length > 0 || !!state.pending) });
            else setNewMessages(true);
          }}
          // Quiet refresh: when the chat opens (above) and on pull-to-refresh; no button.
          refreshControl={state.conversation ? <RefreshControl refreshing={pulling} tintColor={t.color.accent}
            onRefresh={() => { setPulling(true); void chat.refresh().finally(() => setPulling(false)); }} /> : undefined}
          ListHeaderComponent={state.next ? <View style={s.listActions}>
            <Button title={tr('Load earlier messages')} secondary disabled={blocked}
              onPress={() => { addingOlder.current = true; nearBottom.current = false; void chat.refresh(true); }} />
          </View> : undefined}
          ListEmptyComponent={state.loading ? <LoopLoader size={40} label={tr('Loading messages')} style={{ paddingVertical: 24 }} />
            : <View style={s.empty}>
              <Text style={s.greeting}>{conversationId ? tr('No messages yet') : tr(GREETING)}</Text>
              {!state.draft.trim() && <View style={s.prompts}>{STARTER_PROMPTS.map(prompt =>
                <MotionPressable key={prompt.label} accessibilityRole="button" accessibilityLabel={tr('Use prompt: {prompt}', { prompt: tr(prompt.label) })} disabled={blocked || state.recovery}
                  accessibilityState={{ disabled: blocked || state.recovery }} onPress={() => { chat.draft(tr(prompt.text)); input.current?.focus(); }} style={({ pressed }) => [s.prompt, pressed && { opacity: 0.7 }]}>
                  <Text style={s.promptText}>{tr(prompt.label)}</Text>
                </MotionPressable>)}</View>}
              <Text style={[ui.caption, s.center]}>{tr(EMPTY_PRIVACY_NOTE)}</Text>
            </View>}
          renderItem={({ item }) => <MessageBubble message={item} pending={item.id === PENDING_ID}
            // Your message animates in once (when it is sent); a reply is revealed block by block.
            arriving={item.id === PENDING_ID || (item.role === 'assistant' && state.arrivingIds.includes(item.id))} />}
          ListFooterComponent={state.processing ? <AIProcessing /> : state.busy ? <View style={s.sending} accessibilityLiveRegion="polite">
            <ActivityIndicator color={t.color.accent} /><Text style={ui.body}>{tr('Updating conversation…')}</Text></View>
            : followUps ? <View style={s.followUps} accessibilityLabel={tr('Suggested follow-ups')}>
              <View style={[s.prompts, s.start]}>{FOLLOW_UPS.map(f => <MotionPressable key={f.key} accessibilityRole="button" accessibilityLabel={tr('Put in draft: {text}', { text: tr(f.label) })}
                onPress={() => chat.draft(tr(f.text))} style={({ pressed }) => [s.prompt, pressed && { opacity: 0.7 }]}>
                <Text style={s.promptText}>{tr(f.label)}</Text>
              </MotionPressable>)}</View></View> : undefined}
        />
        {!!newMessages && <View style={s.jump}><MotionPressable accessibilityRole="button" accessibilityLabel={tr('Go to latest messages')} onPress={bottom}
          style={({ pressed }) => [s.jumpButton, pressed && { opacity: 0.7 }]}><Icon name="arrow-down" size={16} /><Text style={s.promptText}>{tr('Go to latest messages')}</Text></MotionPressable></View>}
        {!!state.error && <View style={s.error} accessibilityLiveRegion="polite">
          <Text style={s.errorText}>{state.error}</Text>
          {!!state.checking && <LoopLoader size={30} label={tr('Checking for the reply…')} style={s.checking} />}
          {!state.checking && <Button title={tr('Refresh conversation')} secondary disabled={blocked} onPress={() => void chat.refresh()} />}
          {state.recovery && state.refreshed && <Button title={tr('Write another message')} disabled={blocked} onPress={chat.continueWriting} />}
        </View>}
        <View style={s.composer}>
          {voice.panel}
          {/* The focus ring is the pill's border (the browser's own outline is drawn inside it). */}
          <View style={[s.composeRow, focused && s.composeFocused]}>
            <TextInput ref={input} accessibilityLabel={tr('Message Medi AI')} multiline value={composerText} onChangeText={chat.draft}
              placeholder={tr('Message Medi AI…')} placeholderTextColor={t.color.muted} style={[s.input, WEB_NO_OUTLINE, { height: Platform.OS === 'web' ? (composerText ? inputHeight : COMPOSER_MIN) : undefined }]}
              onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
              editable={!blocked && !state.recovery} maxLength={MAX_MESSAGE * 2} textAlignVertical="top"
              // Phones: the return key says Send and sends. Web: see onKeyPress.
              submitBehavior={Platform.OS === 'web' ? undefined : 'submit'} returnKeyType={Platform.OS === 'web' ? undefined : 'send'}
              onSubmitEditing={Platform.OS === 'web' ? undefined : () => void send()} onKeyPress={onKeyPress}
              onContentSizeChange={event => setInputHeight(composerHeight(event.nativeEvent.contentSize.height))} />
            {voice.mic}
            <MotionPressable accessibilityRole="button" accessibilityLabel={state.busy ? tr('Sending message') : tr('Send message')}
              accessibilityState={{ disabled: !canSend, busy: state.busy }} disabled={!canSend} onPress={() => void send()}
              style={({ pressed }) => [s.send, !canSend && s.sendOff, pressed && { opacity: 0.8 }]}>
              <Icon name="arrow-up" size={20} color={canSend ? t.color.onAccent : t.color.muted} />
            </MotionPressable>
          </View>
          {count > 30000 && <Text style={[ui.caption, count > MAX_MESSAGE && s.errorText]}>
            {tr('{count} / {max} characters', { count: count.toLocaleString('en-US'), max: MAX_MESSAGE.toLocaleString('en-US') })}</Text>}
        </View>
      </View>
    </KeyboardAvoidingView>
    <HistoryPanel userId={userId} visible={history} onClose={() => setHistory(false)} currentId={state.conversation?.id ?? null}
      currentBusy={state.busy || state.processing || state.recovery} onSelect={id => { if (id !== state.conversation?.id) openConversation(id); }}
      onDeletedCurrent={() => { feedback(); newChat(); }} />
  </SafeAreaView>;
}
const useSStyles = makeStyles(t => ({
  flex: { flex: 1 }, safe: { flex: 1, backgroundColor: t.color.background },
  shell: { flex: 1, width: '100%', maxWidth: 820, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8 },
  brand: { flex: 1, minWidth: 0, paddingHorizontal: 4, color: t.color.text, fontSize: 18, lineHeight: 24, fontWeight: '700' },
  subtitle: { paddingHorizontal: 16, marginTop: -4, paddingBottom: 6 },
  notice: { marginHorizontal: 16, marginBottom: 8, padding: 14, gap: 6, borderRadius: 14, backgroundColor: t.color.surface, borderWidth: 1, borderColor: t.color.border },
  messages: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, gap: 18, flexGrow: 1 },
  listActions: { gap: 8, alignItems: 'center', marginBottom: 4 },
  empty: { flex: 1, justifyContent: 'center', gap: 18, paddingVertical: 32, paddingHorizontal: 8 },
  greeting: { color: t.color.text, fontSize: 20, lineHeight: 28, fontWeight: '600', textAlign: 'center' },
  prompts: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  prompt: { minHeight: 44, borderWidth: 1, borderColor: t.color.border, borderRadius: 22, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: t.color.surface },
  promptText: { color: t.color.text, fontSize: 14, lineHeight: 20, flexShrink: 1 },
  followUps: { paddingTop: 2 }, start: { justifyContent: 'flex-start' },
  center: { textAlign: 'center' },
  sending: { flexDirection: 'row', gap: 12, padding: 12, alignItems: 'center' },
  jump: { position: 'absolute', alignSelf: 'center', bottom: 96 },
  jumpButton: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: 20,
    backgroundColor: t.color.surface, borderWidth: 1, borderColor: t.color.border },
  composer: { paddingHorizontal: 12, paddingTop: 6, paddingBottom: 10, gap: 6 },
  composeRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 5, borderRadius: 26, borderWidth: 1,
    borderColor: t.color.border, backgroundColor: t.color.surface },
  composeFocused: { borderColor: t.color.accent, borderWidth: 2, padding: 4 },
  input: { flex: 1, minHeight: COMPOSER_MIN, maxHeight: COMPOSER_MAX, color: t.color.text, paddingHorizontal: 12,
    paddingVertical: COMPOSER.paddingVertical, fontSize: 16, lineHeight: COMPOSER.lineHeight },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: t.color.ink },
  sendOff: { backgroundColor: t.color.elevated },
  error: { marginHorizontal: 12, padding: 12, gap: 8, borderRadius: 14, backgroundColor: t.color.surface },
  errorText: { color: t.color.error, fontSize: 14, lineHeight: 20 },
  checking: { alignItems: 'flex-start', flexDirection: 'row' },
}));
