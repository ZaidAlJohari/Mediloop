import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Text, TextInput, View } from 'react-native';
import { LoopLoader } from '@/design/loop';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Icon, IconButton, useUI } from '@/design/primitives';
import { makeStyles, useTheme } from '@/design/theme';
import { createChat, MAX_MESSAGE, validMessage, type Message } from './chat-model';
import { createChatService } from './chat-service';
import { MotionPressable, useMotion, useSuccessFeedback } from '@/design/motion';
import { AIProcessing, MessageBubble } from './message-bubble';
import { FOLLOW_UPS, STARTER_PROMPTS, starterText } from './chat-presentation';
import { takeHandedOffDraft } from './draft-handoff';
import { useVoiceInput } from './voice-button';
import { appendTranscript } from './voice-model';
import { FEATURE_ICONS } from '@/design/ux-model';
import { tr, trValue } from '@/i18n';

export const PRIVACY_NOTICE = 'Medi AI uses what you type in this conversation. Your connected MediLoop health measurements and records are not shared with Medi AI.' as const;
export const SAFETY_NOTICE = 'Health information, not medical diagnosis.' as const;
export function ChatScreen({ userId, conversationId, starter }: { userId: string; conversationId?: string; starter?: string }) {
  const t = useTheme(), s = useSStyles(), ui = useUI();
  const chat = useMemo(() => createChat(createChatService(userId), conversationId), [userId, conversationId]);
  const { animate, reduced } = useMotion();
  const feedback = useSuccessFeedback();
  const state = useSyncExternalStore(chat.subscribe, chat.snapshot, chat.snapshot);
  const [info, setInfo] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const list = useRef<FlatList<Message>>(null);
  const nearBottom = useRef(true);
  const addingOlder = useRef(false);
  const [newMessages, setNewMessages] = useState(false);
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
  // Account-keyed screen and subscriptions isolate state. Pending work may finish saving on the server.
  const count = Array.from(state.draft).length;
  const blocked = state.busy || state.loading;
  function bottom() { nearBottom.current = true; setNewMessages(false); list.current?.scrollToEnd({ animated: animate }); }
  async function send() {
    if (state.busy || state.loading || state.recovery || !validMessage(state.draft)) return;
    nearBottom.current = true; setNewMessages(false);
    await chat.send();
    if (chat.snapshot().arrivingIds.length && !chat.snapshot().error) feedback();
  }
  function back() { if (router.canGoBack()) router.back(); else router.replace('/ai'); }
  // Generic follow-ups under the latest reply; a tap only fills an empty draft, never sends.
  // Voice: the transcript is appended to the draft only; nothing is sent automatically.
  const voice = useVoiceInput({ disabled: blocked || state.recovery, onTranscript: text => chat.draft(appendTranscript(chat.snapshot().draft, text)) });
  const last = state.messages[state.messages.length - 1];
  const followUps = last?.role === 'assistant' && !state.busy && !state.processing && !state.error && !state.recovery && !state.draft.trim();
  return <SafeAreaView style={s.safe}>
    <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}>
      <View style={s.shell}>
        <View style={s.header}>
          <IconButton label={tr('Back to conversations')} icon="arrow-left" onPress={back} disabled={state.busy} />
          <View style={s.identity}><Text numberOfLines={1} style={ui.heading}>Medi AI</Text>
            <Text numberOfLines={1} style={ui.caption}>{state.conversation?.title ? trValue(state.conversation.title) : tr('New conversation')}</Text></View>
          <IconButton label={tr('About Medi AI and privacy')} icon="info" onPress={() => setInfo(value => !value)} />
          {!!state.conversation && <IconButton label={tr('Delete conversation')} icon="trash-2"
            disabled={blocked} onPress={() => setConfirmDelete(true)} />}
        </View>
        {!!info && <View style={s.notice}><Text style={ui.body}>{tr(PRIVACY_NOTICE)}</Text></View>}
        <View style={s.noticeRow}><Icon name="info" size={13} color={t.color.muted} /><Text style={ui.caption}>{tr(SAFETY_NOTICE)}</Text></View>
        <FlatList ref={list} style={s.flex} contentContainerStyle={s.messages} data={state.messages}
          keyExtractor={item => item.id} keyboardShouldPersistTaps="handled"
          maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          onLayout={() => { if (nearBottom.current) list.current?.scrollToEnd({ animated: false }); }}
          onScroll={event => {
            const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
            nearBottom.current = contentSize.height - contentOffset.y - layoutMeasurement.height < 100;
            if (nearBottom.current) setNewMessages(false);
          }} scrollEventThrottle={100}
          onContentSizeChange={() => {
            if (addingOlder.current) { addingOlder.current = false; return; }
            if (nearBottom.current) list.current?.scrollToEnd({ animated: animate && state.arrivingIds.length > 0 });
            else setNewMessages(true);
          }}
          ListHeaderComponent={<View style={s.listActions}>
            {!!state.next && <Button title={tr('Load earlier messages')} secondary disabled={blocked}
              onPress={() => { addingOlder.current = true; nearBottom.current = false; void chat.refresh(true); }} />}
            {!!state.conversation && <Button title={state.loading ? tr('Refreshing…') : tr('Refresh messages')} secondary
              icon="refresh-cw" disabled={blocked} onPress={() => void chat.refresh()} />}
          </View>}
          ListEmptyComponent={state.loading ? <LoopLoader size={40} label={tr('Loading messages')} style={{ paddingVertical: 24 }} />
            : <View style={s.empty}><View style={s.avatar}><Icon name={FEATURE_ICONS.mediAI} size={30} /></View>
              <Text style={ui.heading}>{conversationId ? tr('No messages yet') : tr('What’s on your mind?')}</Text>
              <Text style={[ui.body, s.center]}>{tr('Ask a health question or talk through something you want to understand.')}</Text>
              <Text style={[ui.caption, s.center]}>{tr(PRIVACY_NOTICE)}</Text>
              {!state.draft.trim() && <View style={s.prompts}>{STARTER_PROMPTS.map(prompt =>
                <MotionPressable key={prompt.label} accessibilityRole="button" accessibilityLabel={tr('Use prompt: {prompt}', { prompt: tr(prompt.label) })} disabled={blocked || state.recovery}
                  accessibilityState={{ disabled: blocked || state.recovery }} onPress={() => chat.draft(tr(prompt.text))} style={({ pressed }) => [s.prompt, pressed && { opacity: 0.7 }]}>
                  <Text style={s.promptText}>{tr(prompt.label)}</Text><Icon name="arrow-up-left" size={15} />
                </MotionPressable>)}</View>}</View>}
          renderItem={({ item }) => <MessageBubble message={item} arriving={state.arrivingIds.includes(item.id)} />}
          ListFooterComponent={state.processing ? <AIProcessing /> : state.busy ? <View style={s.sending} accessibilityLiveRegion="polite">
            <ActivityIndicator color={t.color.accent} /><Text style={ui.body}>{confirmDelete ? tr('Deleting conversation…') : tr('Updating conversation…')}</Text></View>
            : followUps ? <View style={s.followUps} accessibilityLabel={tr('Suggested follow-ups')}>
              <Text style={ui.caption}>{tr('Follow up')}</Text>
              <View style={[s.prompts, s.start]}>{FOLLOW_UPS.map(f => <MotionPressable key={f.key} accessibilityRole="button" accessibilityLabel={tr('Put in draft: {text}', { text: tr(f.label) })}
                onPress={() => chat.draft(tr(f.text))} style={({ pressed }) => [s.prompt, pressed && { opacity: 0.7 }]}>
                <Text style={s.promptText}>{tr(f.label)}</Text><Icon name="corner-down-left" size={14} />
              </MotionPressable>)}</View></View> : undefined}
        />
        {!!newMessages && <Button title={tr('Go to latest messages')} secondary onPress={bottom} />}
        {!!state.error && <View style={s.error} accessibilityLiveRegion="polite">
          <Text style={s.errorText}>{state.error}</Text>
          {!!state.checking && <LoopLoader size={30} label={tr('Checking for the reply…')} style={s.checking} />}
          {!state.checking && <Button title={tr('Refresh conversation')} secondary disabled={blocked} onPress={() => void chat.refresh()} />}
          {state.recovery && state.refreshed && <Button title={tr('Write another message')} disabled={blocked} onPress={chat.continueWriting} />}
        </View>}
        <View style={s.composer}>
          {voice.panel}
          <View style={s.composeRow}>
            <TextInput accessibilityLabel={tr('Message Medi AI')} multiline value={state.draft} onChangeText={chat.draft}
              placeholder={tr('Message Medi AI…')} placeholderTextColor={t.color.muted} style={s.input}
              editable={!blocked && !state.recovery} maxLength={MAX_MESSAGE * 2}
              textAlignVertical="top" />
            {voice.mic}
            <IconButton label={state.busy ? tr('Sending message') : tr('Send message')} icon="arrow-up" loading={state.busy} onPress={() => void send()}
              disabled={blocked || state.recovery || !validMessage(state.draft)} />
          </View>
          {count > 30000 && <Text style={[ui.caption, count > MAX_MESSAGE && s.errorText]}>
            {tr('{count} / {max} characters', { count: count.toLocaleString('en-US'), max: MAX_MESSAGE.toLocaleString('en-US') })}</Text>}
        </View>
      </View>
    </KeyboardAvoidingView>
    <Modal visible={confirmDelete} transparent animationType={reduced ? "none" : "fade"} onRequestClose={() => { if (!state.busy) setConfirmDelete(false); }}>
      <View style={s.overlay}><Card style={s.dialog}><Text style={ui.heading}>{tr('Delete this conversation?')}</Text>
        <Text style={ui.body}>{tr('This permanently deletes the conversation and all its messages.')}</Text>
        <Button title={state.busy ? tr('Deleting…') : tr('Delete conversation')} destructive disabled={state.busy}
          onPress={() => void chat.remove(true).then(deleted => { setConfirmDelete(false); if (deleted) { feedback(); back(); } })} />
        <Button title={tr('Cancel')} secondary disabled={state.busy} onPress={() => setConfirmDelete(false)} />
      </Card></View>
    </Modal>
  </SafeAreaView>;
}
const useSStyles = makeStyles(t => ({
  flex: { flex: 1 }, safe: { flex: 1, backgroundColor: t.color.background },
  shell: { flex: 1, width: '100%', maxWidth: 850, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderBottomWidth: 1, borderColor: t.color.border },
  identity: { flex: 1, minWidth: 0, gap: 3 },
  notice: { padding: 16, backgroundColor: t.color.surface },
  noticeRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, padding: 8 },
  messages: { padding: 16, gap: 16, flexGrow: 1 },
  listActions: { gap: 8, marginBottom: 8 },
  empty: { alignItems: 'center', justifyContent: 'center', gap: 18, paddingVertical: 40, paddingHorizontal: 12 },
  prompts: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  prompt: { minHeight: 48, borderWidth: 1, borderColor: t.color.border, borderRadius: 24, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: t.color.surface },
  promptText: { color: t.color.text, fontSize: 13, lineHeight: 20, flexShrink: 1 },
  followUps: { gap: 8, paddingTop: 4 }, start: { justifyContent: 'flex-start' },
  center: { textAlign: 'center' }, avatar: { padding: 18, borderRadius: 24, backgroundColor: t.color.accentSurface },
  sending: { flexDirection: 'row', gap: 12, padding: 12, alignItems: 'center' },
  composer: { padding: 12, gap: 6, borderTopWidth: 1, borderColor: t.color.border },
  composeRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  input: { flex: 1, minHeight: 48, maxHeight: 140, color: t.color.text, backgroundColor: t.color.surface,
    borderWidth: 1, borderColor: t.color.border, borderRadius: 16, padding: 14, fontSize: 16, lineHeight: 22 },
  error: { padding: 12, gap: 8, backgroundColor: t.color.surface },
  errorText: { color: t.color.error, fontSize: 14, lineHeight: 20 },
  checking: { alignItems: 'flex-start', flexDirection: 'row' },
  overlay: { flex: 1, backgroundColor: '#000000BB', justifyContent: 'center', padding: 24 },
  dialog: { gap: 16, width: '100%', maxWidth: 440, alignSelf: 'center' },
}));
