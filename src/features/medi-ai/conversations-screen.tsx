import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';
import { LoopLoader } from '@/design/loop';
import { Button, Card, EmptyState, Icon, PageHeader, PressableCard, useUI } from '@/design/primitives';
import { makeStyles, useTheme } from '@/design/theme';
import { recentConversations, type Conversation, type Cursor } from './chat-model';
import { createChatService } from './chat-service';
import { formatDateTime } from '@/lib/format-date';
import { FEATURE_ICONS } from '@/design/ux-model';
import { tr, trValue } from '@/i18n';

export function ConversationsScreen({ userId }: { userId: string }) {
  const t = useTheme(), s = useSStyles(), ui = useUI();
  const service = useMemo(() => createChatService(userId), [userId]);
  const [rows, setRows] = useState<Conversation[]>([]);
  const [next, setNext] = useState<Cursor | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const active = useRef(false);
  const generation = useRef(0);
  const load = useCallback(async (cursor?: Cursor) => {
    const version = ++generation.current;
    setLoading(true); setError(false);
    try {
      const page = await service.conversations(cursor);
      if (active.current && version === generation.current) {
        setRows(previous => recentConversations(cursor ? [...previous, ...page.rows] : page.rows));
        setNext(page.next);
      }
    } catch { if (active.current && version === generation.current) setError(true); }
    finally { if (active.current && version === generation.current) setLoading(false); }
  }, [service]);
  useFocusEffect(useCallback(() => {
    active.current = true;
    void load();
    return () => { active.current = false; generation.current++; };
  }, [load]));
  const newChat = () => router.push('/ai-chat');
  return <FlatList style={s.page} contentContainerStyle={s.content} data={rows} keyExtractor={row => row.id}
    refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={t.color.accent} />}
    ListHeaderComponent={<View style={s.intro}>
      <PageHeader title="Medi AI" subtitle={tr('Your AI health companion')} icon={FEATURE_ICONS.mediAI} />
      <Button title={tr('New Chat')} icon="plus" onPress={newChat} />
      <Card style={s.privacy}><Icon name={FEATURE_ICONS.privacy} size={18} />
        <Text style={[ui.caption, s.flex]}>{tr('A space for your questions. Connected health records are not shared with Medi AI.')}</Text></Card>
      <Text style={ui.heading}>{tr('Your conversations')}</Text>
      {!!error && <Card style={s.feedback}><Text accessibilityRole="alert" style={s.error}>
        {tr('Could not load your conversations. Check your connection and try again.')}</Text>
        <Button title={tr('Retry')} secondary disabled={loading} onPress={() => void load()} /></Card>}
    </View>}
    ListEmptyComponent={loading ? <View style={s.loading}><LoopLoader size={40} />
      <Text style={ui.body}>{tr('Loading conversations…')}</Text></View> : !error
      ? <EmptyState title={tr('Start a conversation with Medi AI')} detail={tr('Your conversations will appear here after you send a message.')}
        icon={FEATURE_ICONS.mediAI} action={tr('New Chat')} onPress={newChat} /> : undefined}
    renderItem={({ item }) => <PressableCard label={tr('Open {title}', { title: item.title ? trValue(item.title) : tr('New conversation') })}
      onPress={() => router.push({ pathname: '/ai-chat', params: { id: item.id } })} style={s.row}>
      <View style={s.smallMark}><Icon name={FEATURE_ICONS.mediAI} size={20} /></View>
      <View style={s.identity}><Text numberOfLines={2} style={s.rowTitle}>{item.title ? trValue(item.title) : tr('New conversation')}</Text>
        <Text style={ui.caption}>{formatDateTime(item.updated_at)}</Text></View><Icon name="chevron-right" size={18} color={t.color.muted} />
    </PressableCard>}
    ListFooterComponent={<View style={s.footer}>{!!next && <Button title={loading ? tr('Loading…') : tr('Load more conversations')}
      secondary disabled={loading} onPress={() => void load(next)} />}
      <Text style={[ui.caption, s.center]}>{tr('Medi AI provides health information, not medical diagnosis.')}</Text></View>}
  />;
}
const useSStyles = makeStyles(t => ({
  page: { flex: 1, backgroundColor: t.color.background },
  content: { padding: 24, paddingBottom: 110, gap: 12, width: '100%', maxWidth: 850, alignSelf: 'center' },
  intro: { gap: t.space.xl, marginBottom: 8 },
  smallMark: { width: 42, height: 42, borderRadius: 14, backgroundColor: t.color.elevated, alignItems: 'center', justifyContent: 'center' },
  identity: { flex: 1, minWidth: 0, gap: 6 }, flex: { flex: 1 },
  privacy: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 16 },
  feedback: { gap: 12 }, error: { color: t.color.error, fontSize: 15, lineHeight: 22 },
  loading: { flexDirection: 'row', justifyContent: 'center', padding: 24, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 18 },
  rowTitle: { color: t.color.text, fontSize: 16, fontWeight: '600', lineHeight: 23 },
  footer: { gap: 24, paddingVertical: 20 }, center: { textAlign: 'center' },
}));
