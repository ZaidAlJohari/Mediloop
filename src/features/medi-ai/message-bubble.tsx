import { memo, useEffect, useState, type PropsWithChildren } from 'react';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Platform, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Icon, useUI } from '@/design/primitives';
import { LoopLoader } from '@/design/loop';
import { Entrance, MotionPressable, useMotion } from '@/design/motion';
import { makeStyles, useTheme } from '@/design/theme';
import { ANSWER_FOOTER, copyMessage, messageBlocks, revealDelay, type TextBlock } from './chat-presentation';
import { SLOW_NOTICE_MS, type Message } from './chat-model';
import { formatTime } from '@/lib/format-date';
import { FEATURE_ICONS } from '@/design/ux-model';
import { tr, trValue } from '@/i18n';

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
    <Text selectable style={[s.text, s.flex]}><InlineText text={block.text} /></Text>
  </View>;
  if (block.kind === 'heading') return <View style={s.headingWrap}>
    <Text selectable accessibilityRole="header" style={[s.text, s.heading]}><InlineText text={block.text} /></Text>
  </View>;
  return <Text selectable style={[s.text, block.kind === 'code' && s.code]}>
    {block.kind === 'code' ? block.text : <InlineText text={block.text} />}
  </Text>;
}
export const MessageBubble = memo(function MessageBubble({ message, arriving }: { message: Message; arriving: boolean }) {
  const s = useSStyles(), ui = useUI(), t = useTheme();
  const { animate } = useMotion();
  const [copyStatus, setCopyStatus] = useState('');
  const [copying, setCopying] = useState(false);
  async function copy() {
    if (copying) return;
    setCopying(true);
    setCopyStatus(await copyMessage(message.content, Clipboard.setStringAsync));
    setCopying(false);
  }
  const assistant = message.role === 'assistant';
  return <Entrance animate={arriving && !assistant} style={[s.bubble, assistant ? s.assistant : s.user]}>
    <View style={s.label}><Icon name={assistant ? FEATURE_ICONS.mediAI : FEATURE_ICONS.profile} size={14} />
      <Text style={s.author}>{assistant ? 'Medi AI' : tr('You')}</Text></View>
    {!assistant ? <Text selectable style={s.text}>{message.content}</Text>
      : <View style={s.blocks}>{messageBlocks(message.content).map((block, index) =>
        <Reveal key={index} index={index} animate={arriving && animate}><ReplyBlock block={block} /></Reveal>)}</View>}
    {!!assistant && <View style={s.disclaimer}>
      <Icon name="info" size={13} color={t.color.muted} /><Text style={[ui.caption, s.flex]}>{tr(ANSWER_FOOTER)}</Text>
    </View>}
    <View style={s.footer}>
      <Text style={ui.caption}>{formatTime(message.created_at)}</Text>
      {!!assistant && <MotionPressable accessibilityRole="button" accessibilityLabel={copyStatus === 'Copied' ? tr('Copied') : tr('Copy response')}
        disabled={copying} onPress={() => void copy()} style={({ pressed }) => [s.copy, pressed && { opacity: 0.7 }]}>
        <Icon name={copyStatus === 'Copied' ? 'check' : 'copy'} size={14} /><Text style={s.copyText}>{copyStatus === 'Copied' ? tr('Copied') : tr('Copy')}</Text>
      </MotionPressable>}
    </View>
    {!!copyStatus && copyStatus !== 'Copied' && <Text accessibilityLiveRegion="polite" style={ui.caption}>{trValue(copyStatus)}</Text>}
  </Entrance>;
});
// Waiting state: the loop motif, honestly tied to the pending server request.
export const SLOW_TEXT = 'Still working. Replies can take up to a minute.' as const;
export function AIProcessing() {
  const s = useSStyles(), ui = useUI();
  // A calm hint once a reply is slower than usual; tied to this waiting state only.
  const [slow, setSlow] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setSlow(true), SLOW_NOTICE_MS); return () => clearTimeout(timer); }, []);
  return <View style={s.processing} accessibilityLabel={tr('Medi AI is preparing a reply')}
    accessibilityState={{ busy: true }} accessibilityLiveRegion="polite">
    <LoopLoader size={34} />
    <View style={{ gap: 2, flex: 1 }}><Text style={s.author}>Medi AI</Text><Text style={ui.caption}>{tr('Preparing a reply…')}</Text>
      {!!slow && <Text accessibilityLiveRegion="polite" style={ui.caption}>{tr(SLOW_TEXT)}</Text>}</View>
  </View>;
}
const useSStyles = makeStyles(t => ({
  bubble: { padding: 16, borderRadius: 20, gap: 12, maxWidth: '94%', borderWidth: 1 },
  // Replies are full-width reading cards; your own messages stay compact bubbles.
  user: { alignSelf: 'flex-end', backgroundColor: t.color.accentSurface, borderColor: t.color.accentBorder },
  assistant: { alignSelf: 'stretch', maxWidth: '100%', padding: 18, backgroundColor: t.color.surface, borderColor: t.color.border },
  label: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  author: { color: t.color.accent, fontSize: 12, fontWeight: '700' },
  text: { color: t.color.text, fontSize: 16, lineHeight: 26, flexShrink: 1 },
  flex: { flex: 1 },
  blocks: { gap: 10 },
  headingWrap: { paddingTop: 4, paddingBottom: 2, borderBottomWidth: 1, borderColor: t.color.border },
  heading: { fontSize: 17, lineHeight: 25, fontWeight: '700' },
  listRow: { flexDirection: 'row', gap: 10, paddingStart: 2 },
  marker: { color: t.color.mintInk, fontSize: 16, lineHeight: 26, fontWeight: '700', minWidth: 12 },
  number: { color: t.color.accent, minWidth: 20 },
  disclaimer: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 10, borderTopWidth: 1, borderColor: t.color.border },
  copy: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: t.radius.pill, borderWidth: 1, borderColor: t.color.border, backgroundColor: t.color.surface },
  copyText: { color: t.color.text, fontSize: 13, fontWeight: '600' },
  inlineCode: { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', backgroundColor: t.color.elevated },
  code: { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', backgroundColor: t.color.background, padding: 12, borderRadius: 10, fontSize: 14, lineHeight: 22 },
  footer: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' },
  processing: { padding: 12, gap: 14, flexDirection: 'row', alignItems: 'center' },
  avatar: { width: 36, height: 36, borderRadius: 12, backgroundColor: t.color.accentSurface, alignItems: 'center', justifyContent: 'center' },
}));
