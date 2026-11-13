import { memo, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AccessibilityInfo, Platform, Pressable, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Icon, useUI } from '@/design/primitives';
import { LoopLoader } from '@/design/loop';
import { Entrance, MotionPressable, useMotion } from '@/design/motion';
import { makeStyles, useTheme } from '@/design/theme';
import { ANSWER_FOOTER, copyMessage, messageBlocks, revealDelay, type TextBlock } from './chat-presentation';
import { SLOW_NOTICE_MS, type Message } from './chat-model';
import { REPLYING_ANNOUNCEMENT } from './chat-ui-model';
import { useWaitingStatus } from './waiting-status';
import { formatTime } from '@/lib/format-date';
import { FEATURE_ICONS } from '@/design/ux-model';
import { tr, trValue } from '@/i18n';

// Text stays selectable on web; on phones a long-press shows Copy instead (it would otherwise be
// taken by text selection).
const SELECTABLE = Platform.OS === 'web';
function InlineText({ text }: { text: string }) {
  const s = useSStyles();
  return <>{text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g).map((part, index) =>
    part.startsWith('**') && part.endsWith('**') ? <Text key={index} style={{ fontWeight: '700' }}>{part.slice(2, -2)}</Text>
      : part.startsWith('`') && part.endsWith('`') ? <Text key={index} style={s.inlineCode}>{part.slice(1, -1)}</Text> : part)}</>;
}
// A reply that has fully arrived is revealed block by block (a short fade/slide, capped stagger).
// It is purely visual: the text is complete and unchanged, nothing is typed out or invented.
function Reveal({ index, animate, children }: PropsWithChildren<{ index: number; animate: boolean }>) {
  if (!animate) return <>{children}</>;
  return <Animated.View entering={FadeInDown.delay(revealDelay(index)).duration(240)}>{children}</Animated.View>;
}
function ReplyBlock({ block }: { block: TextBlock }) {
  const s = useSStyles();
  if (block.kind === 'list') return <View style={s.listRow}>
    <Text style={[s.marker, block.marker !== '•' && s.number]}>{block.marker}</Text>
    <Text selectable={SELECTABLE} style={[s.text, s.flex]}><InlineText text={block.text} /></Text>
  </View>;
  if (block.kind === 'heading') return <Text selectable={SELECTABLE} accessibilityRole="header" style={[s.text, s.heading]}><InlineText text={block.text} /></Text>;
  return <Text selectable={SELECTABLE} style={[s.text, block.kind === 'code' && s.code]}>
    {block.kind === 'code' ? block.text : <InlineText text={block.text} />}
  </Text>;
}
/**
 * Your messages: compact bubbles on the end side. Medi AI replies: full-width reading text, no card.
 * Copy appears on long-press (phones), hover or keyboard focus (web), and as a screen-reader action.
 */
export const MessageBubble = memo(function MessageBubble({ message, arriving, pending = false }: { message: Message; arriving: boolean; pending?: boolean }) {
  const s = useSStyles(), ui = useUI(), t = useTheme();
  const { animate } = useMotion();
  const [copyStatus, setCopyStatus] = useState('');
  const [copying, setCopying] = useState(false);
  const [actions, setActions] = useState(false);
  const hide = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (hide.current) clearTimeout(hide.current); }, []);
  function reveal(ms = 6000) {
    setActions(true);
    if (hide.current) clearTimeout(hide.current);
    hide.current = setTimeout(() => { setActions(false); setCopyStatus(''); }, ms);
  }
  async function copy() {
    if (copying) return;
    setCopying(true);
    setCopyStatus(await copyMessage(message.content, Clipboard.setStringAsync));
    setCopying(false);
    reveal(2500);
  }
  const assistant = message.role === 'assistant';
  if (!assistant) return <Entrance animate={arriving} style={s.userWrap}>
    <View style={s.user} accessible accessibilityLabel={tr('You: {text}', { text: message.content })}>
      <Text selectable={SELECTABLE} style={s.userText}>{message.content}</Text>
    </View>
    <Text style={[ui.caption, s.userMeta]}>{pending ? tr('Sending…') : formatTime(message.created_at)}</Text>
  </Entrance>;
  const visible = actions || !!copyStatus;
  return <Pressable style={s.assistant} onLongPress={() => reveal()} delayLongPress={350}
    onHoverIn={() => { if (hide.current) clearTimeout(hide.current); setActions(true); }} onHoverOut={() => reveal(1200)}
    accessibilityActions={[{ name: 'copy', label: tr('Copy response') }]}
    onAccessibilityAction={event => { if (event.nativeEvent.actionName === 'copy') void copy(); }}>
    <View style={s.label}><Icon name={FEATURE_ICONS.mediAI} size={14} color={t.color.accent} /><Text style={s.author}>Medi AI</Text></View>
    <View style={s.blocks}>{messageBlocks(message.content).map((block, index) =>
      <Reveal key={index} index={index} animate={arriving && animate}><ReplyBlock block={block} /></Reveal>)}</View>
    {/* One quiet row: disclaimer, time, and Copy in a fixed-height slot (showing it never moves text). */}
    {!!assistant && <View style={s.disclaimer}>
      <Text style={[ui.caption, s.flex]}>{tr(ANSWER_FOOTER)} · {formatTime(message.created_at)}</Text>
      <View style={[s.copySlot, !visible && s.hidden]} pointerEvents={visible ? 'auto' : 'none'}
        accessibilityElementsHidden={!visible} importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}>
        <MotionPressable accessibilityRole="button" accessibilityLabel={copyStatus === 'Copied' ? tr('Copied') : tr('Copy response')}
          disabled={copying} onPress={() => void copy()} onFocus={() => reveal()} style={({ pressed }) => [s.copy, pressed && { opacity: 0.7 }]}>
          <Icon name={copyStatus === 'Copied' ? 'check' : 'copy'} size={14} /><Text style={s.copyText}>{copyStatus === 'Copied' ? tr('Copied') : tr('Copy')}</Text>
        </MotionPressable>
      </View>
    </View>}
    {!!copyStatus && copyStatus !== 'Copied' && <Text accessibilityLiveRegion="polite" style={ui.caption}>{trValue(copyStatus)}</Text>}
  </Pressable>;
});
// Waiting state: the loop motif and a rotating, light-hearted status, honestly tied to the pending
// server request. Screen readers hear "Medi AI is replying" once; the rotating words are hidden.
export const SLOW_TEXT = 'Still working. Replies can take up to a minute.' as const;
export function AIProcessing() {
  const s = useSStyles(), ui = useUI();
  const { reduced } = useMotion();
  const status = useWaitingStatus(reduced);
  // A calm hint once a reply is slower than usual; tied to this waiting state only.
  const [slow, setSlow] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setSlow(true), SLOW_NOTICE_MS); return () => clearTimeout(timer); }, []);
  // iOS has no live regions: announce once.
  useEffect(() => { if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(tr(REPLYING_ANNOUNCEMENT)); }, []);
  return <View style={s.processing} accessibilityState={{ busy: true }}>
    <LoopLoader size={34} />
    <View style={s.processingText}>
      <Text style={s.status} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{tr(status)}</Text>
      <Text accessibilityLiveRegion="polite" style={ui.caption}>{tr(REPLYING_ANNOUNCEMENT)}</Text>
      {!!slow && <Text accessibilityLiveRegion="polite" style={ui.caption}>{tr(SLOW_TEXT)}</Text>}
    </View>
  </View>;
}
const useSStyles = makeStyles(t => ({
  // Your messages: compact bubbles on the end side (right in English, left in Arabic).
  userWrap: { alignSelf: 'flex-end', maxWidth: '86%', alignItems: 'flex-end', gap: 4 },
  user: { backgroundColor: t.color.accentSurface, borderColor: t.color.accentBorder, borderWidth: 1,
    borderRadius: 20, borderBottomEndRadius: 6, paddingHorizontal: 14, paddingVertical: 10 },
  userText: { color: t.color.text, fontSize: 16, lineHeight: 24 },
  userMeta: { paddingHorizontal: 6 },
  // Medi AI replies: full-width reading text, no card or bubble.
  assistant: { alignSelf: 'stretch', gap: 10, paddingVertical: 4 },
  label: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  author: { color: t.color.accent, fontSize: 12, fontWeight: '700', letterSpacing: 0.2 },
  text: { color: t.color.text, fontSize: 16, lineHeight: 27, flexShrink: 1, fontVariant: ['tabular-nums'] },
  flex: { flex: 1 },
  blocks: { gap: 12 },
  heading: { fontSize: 18, lineHeight: 26, fontWeight: '700', paddingTop: 6 },
  listRow: { flexDirection: 'row', gap: 10, paddingStart: 4 },
  marker: { color: t.color.mintInk, fontSize: 16, lineHeight: 27, fontWeight: '700', minWidth: 12, fontVariant: ['tabular-nums'] },
  number: { color: t.color.accent, minWidth: 22 },
  disclaimer: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 36 },
  copySlot: { minHeight: 36, justifyContent: 'center' }, hidden: { opacity: 0 },
  copy: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: t.radius.pill, borderWidth: 1, borderColor: t.color.border, backgroundColor: t.color.surface },
  copyText: { color: t.color.text, fontSize: 13, fontWeight: '600' },
  inlineCode: { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', backgroundColor: t.color.elevated },
  code: { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', backgroundColor: t.color.elevated, padding: 12, borderRadius: 10, fontSize: 14, lineHeight: 22 },
  processing: { paddingVertical: 8, gap: 14, flexDirection: 'row', alignItems: 'center' },
  processingText: { gap: 2, flex: 1 },
  status: { color: t.color.text, fontSize: 15, lineHeight: 22, fontWeight: '600' },
}));
