import { memo, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Button, Icon, useUI } from '@/design/primitives';
import { Entrance, ProcessingDots } from '@/design/motion';
import { makeStyles } from '@/design/theme';
import { copyMessage, messageBlocks } from './chat-presentation';
import type { Message } from './chat-model';
import { formatTime } from '@/lib/format-date';
import { FEATURE_ICONS } from '@/design/ux-model';

function InlineText({ text }: { text: string }) {
  const s = useSStyles();
  return <>{text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g).map((part, index) =>
    part.startsWith('**') && part.endsWith('**') ? <Text key={index} style={{ fontWeight: '700' }}>{part.slice(2, -2)}</Text>
      : part.startsWith('`') && part.endsWith('`') ? <Text key={index} style={s.inlineCode}>{part.slice(1, -1)}</Text> : part)}</>;
}
export const MessageBubble = memo(function MessageBubble({ message, arriving }: { message: Message; arriving: boolean }) {
  const s = useSStyles(), ui = useUI();
  const [copyStatus, setCopyStatus] = useState('');
  const [copying, setCopying] = useState(false);
  async function copy() {
    if (copying) return;
    setCopying(true);
    setCopyStatus(await copyMessage(message.content, Clipboard.setStringAsync));
    setCopying(false);
  }
  return <Entrance animate={arriving} style={[s.bubble, message.role === 'user' ? s.user : s.assistant]}>
    <View style={s.label}><Icon name={message.role === 'assistant' ? FEATURE_ICONS.mediAI : FEATURE_ICONS.profile} size={14} />
      <Text style={s.author}>{message.role === 'user' ? 'You' : 'Medi AI'}</Text></View>
    {message.role === 'user' ? <Text selectable style={s.text}>{message.content}</Text>
      : messageBlocks(message.content).map((block, index) => <Text key={index} selectable
        accessibilityRole={block.kind === 'heading' ? 'header' : undefined}
        style={[s.text, block.kind === 'heading' && s.heading, block.kind === 'code' && s.code, block.kind === 'list' && s.list]}>
        {block.kind === 'code' ? block.text : <InlineText text={block.text} />}
      </Text>)}
    <View style={s.footer}>
      <Text style={ui.caption}>{formatTime(message.created_at)}</Text>
      {message.role === 'assistant' && <Button title={copyStatus === 'Copied' ? 'Copied' : 'Copy response'}
        icon={copyStatus === 'Copied' ? 'check' : 'copy'} secondary disabled={copying} onPress={() => void copy()} />}
    </View>
    {!!copyStatus && <Text accessibilityLiveRegion="polite" style={ui.caption}>{copyStatus}</Text>}
  </Entrance>;
});
export function AIProcessing() {
  const s = useSStyles(), ui = useUI();
  return <View style={s.processing} accessibilityLabel="Medi AI is waiting for the server response"
    accessibilityState={{ busy: true }} accessibilityLiveRegion="polite">
    <View style={s.avatar}><Icon name={FEATURE_ICONS.mediAI} size={18} /></View>
    <View style={{ gap: 6 }}><Text style={s.author}>Medi AI</Text><Text style={ui.caption}>Preparing your response</Text></View>
    <ProcessingDots />
  </View>;
}
const useSStyles = makeStyles(t => ({
  bubble: { padding: 16, borderRadius: 20, gap: 12, maxWidth: '94%', borderWidth: 1 },
  user: { alignSelf: 'flex-end', backgroundColor: t.color.accentSurface, borderColor: t.color.accentBorder },
  assistant: { alignSelf: 'flex-start', backgroundColor: t.color.surface, borderColor: t.color.border },
  label: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  author: { color: t.color.accent, fontSize: 12, fontWeight: '700' },
  text: { color: t.color.text, fontSize: 16, lineHeight: 26, flexShrink: 1 },
  heading: { fontSize: 18, lineHeight: 27, fontWeight: '700', marginTop: 4 },
  list: { paddingLeft: 6 },
  inlineCode: { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', backgroundColor: t.color.elevated },
  code: { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', backgroundColor: t.color.background, padding: 12, borderRadius: 10, fontSize: 14, lineHeight: 22 },
  footer: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' },
  processing: { padding: 12, gap: 12, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  avatar: { width: 36, height: 36, borderRadius: 12, backgroundColor: t.color.accentSurface, alignItems: 'center', justifyContent: 'center' },
}));
