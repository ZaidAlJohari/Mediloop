// Medi AI v2: past conversations in a compact History panel (bottom sheet on phones, side panel on
// wide web). Searchable by title, grouped Today / Yesterday / Earlier, one line per chat, delete via
// the row menu with a confirmation. Pages of 30 as before ("Load more").
import { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, Modal, Platform, Pressable, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Icon, IconButton, useUI } from '@/design/primitives';
import { LoopLoader } from '@/design/loop';
import { MotionPressable, useMotion } from '@/design/motion';
import { makeStyles, useTheme } from '@/design/theme';
import { formatDate, formatTime } from '@/lib/format-date';
import { tr, trValue } from '@/i18n';
import { recentConversations, type Conversation, type Cursor } from './chat-model';
import { createChatService } from './chat-service';
import { HISTORY_GROUP_LABELS, historyGroups, type HistoryGroupKey } from './chat-ui-model';

type Item = { kind: 'header'; key: HistoryGroupKey } | { kind: 'row'; row: Conversation; group: HistoryGroupKey };
export const WIDE_WEB = 900;

export function HistoryPanel({ userId, visible, onClose, currentId, currentBusy, onSelect, onDeletedCurrent }: {
  userId: string; visible: boolean; onClose: () => void; currentId: string | null; currentBusy: boolean;
  onSelect: (id: string) => void; onDeletedCurrent: () => void;
}) {
  const s = useStyles(), ui = useUI(), t = useTheme(), { reduced } = useMotion();
  const { width } = useWindowDimensions();
  const side = Platform.OS === 'web' && width >= WIDE_WEB;
  const service = useMemo(() => createChatService(userId), [userId]);
  const [rows, setRows] = useState<Conversation[]>([]);
  const [next, setNext] = useState<Cursor | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [menu, setMenu] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const generation = useRef(0);
  const load = useCallback(async (cursor?: Cursor) => {
    const version = ++generation.current;
    setLoading(true); setError(null);
    try {
      const page = await service.conversations(cursor);
      if (version !== generation.current) return;
      setRows(previous => recentConversations(cursor ? [...previous, ...page.rows] : page.rows));
      setNext(page.next);
    } catch { if (version === generation.current) setError(tr('Could not load your conversations. Check your connection and try again.')); }
    finally { if (version === generation.current) setLoading(false); }
  }, [service]);
  // Load each time the panel opens (Modal onShow); closing cancels any page still loading.
  const close = () => { generation.current++; setMenu(null); setQuery(''); onClose(); };
  async function remove(id: string) {
    if (deleting) return;
    setDeleting(id); setError(null);
    try {
      await service.remove(id);
      setRows(previous => previous.filter(row => row.id !== id)); setMenu(null);
      if (id === currentId) onDeletedCurrent();
    } catch { setError(tr('Deletion could not be confirmed. Refresh to check whether the conversation still exists.')); }
    finally { setDeleting(null); }
  }
  const untitled = tr('New conversation');
  const items: Item[] = historyGroups(rows.map(row => ({ ...row, title: row.title ? trValue(row.title) : null })), query, untitled)
    .flatMap(group => [{ kind: 'header' as const, key: group.key }, ...group.rows.map(row => ({ kind: 'row' as const, row, group: group.key }))]);

  return <Modal visible={visible} transparent animationType={reduced ? 'none' : side ? 'fade' : 'slide'} onRequestClose={close} onShow={() => void load()}>
    <View style={[s.overlay, side && s.overlaySide]}>
      <Pressable style={s.scrim} accessibilityRole="button" accessibilityLabel={tr('Close history')} onPress={close} />
      <SafeAreaView edges={side ? ['top', 'bottom'] : ['bottom']} style={[s.panel, side ? s.side : s.sheet]}
        accessibilityViewIsModal aria-modal>
        <View style={s.header}>
          <Text accessibilityRole="header" style={ui.heading}>{tr('History')}</Text>
          <IconButton label={tr('Close history')} icon="x" onPress={close} quiet />
        </View>
        <View style={s.search}>
          <Icon name="search" size={16} color={t.color.muted} />
          <TextInput value={query} onChangeText={setQuery} placeholder={tr('Search chats')} placeholderTextColor={t.color.muted}
            accessibilityLabel={tr('Search chats')} style={s.searchInput} autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing" />
        </View>
        {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
        <FlatList style={s.list} contentContainerStyle={s.listContent} data={items} keyboardShouldPersistTaps="handled"
          keyExtractor={item => item.kind === 'header' ? 'h:' + item.key : item.row.id}
          renderItem={({ item }) => item.kind === 'header'
            ? <Text accessibilityRole="header" style={s.group}>{tr(HISTORY_GROUP_LABELS[item.key])}</Text>
            : <HistoryRow row={item.row} group={item.group} current={item.row.id === currentId} untitled={untitled}
              menuOpen={menu === item.row.id} deleting={deleting === item.row.id}
              deleteBlocked={item.row.id === currentId && currentBusy}
              onOpen={() => { onSelect(item.row.id); close(); }} onMenu={() => setMenu(value => value === item.row.id ? null : item.row.id)}
              onDelete={() => void remove(item.row.id)} />}
          ListEmptyComponent={loading ? <LoopLoader size={36} label={tr('Loading conversations…')} style={s.loading} />
            : error ? undefined : <Text style={[ui.body, s.empty]}>{query.trim()
              ? tr('No chats match “{query}”.', { query: query.trim() }) : tr('No conversations yet. Your chats will appear here after you send a message.')}</Text>}
          ListFooterComponent={<View style={s.footer}>
            {!!next && <Button title={loading ? tr('Loading…') : tr('Load more conversations')} secondary disabled={loading} onPress={() => void load(next)} />}
            {!!next && !!query.trim() && <Text style={ui.caption}>{tr('Search covers the chats loaded so far. Load more to search older ones.')}</Text>}
            {!!error && <Button title={tr('Retry')} secondary disabled={loading} onPress={() => void load()} />}
          </View>} />
      </SafeAreaView>
    </View>
  </Modal>;
}

function HistoryRow({ row, group, current, untitled, menuOpen, deleting, deleteBlocked, onOpen, onMenu, onDelete }: {
  row: Conversation; group: HistoryGroupKey; current: boolean; untitled: string; menuOpen: boolean; deleting: boolean; deleteBlocked: boolean;
  onOpen: () => void; onMenu: () => void; onDelete: () => void;
}) {
  const s = useStyles(), ui = useUI();
  const title = row.title || untitled;
  const when = group === 'earlier' ? formatDate(row.updated_at) : formatTime(row.updated_at);
  return <View style={[s.row, current && s.current]}>
    <View style={s.rowMain}>
      <MotionPressable accessibilityRole="button" accessibilityLabel={tr('Open {title}, {when}', { title, when })}
        accessibilityState={{ selected: current }} onPress={onOpen} style={({ pressed }) => [s.open, pressed && { opacity: 0.7 }]}>
        <Text numberOfLines={1} style={s.title}>{title}</Text>
        <Text style={[ui.caption, s.when]}>{when}</Text>
      </MotionPressable>
      <IconButton label={tr('More options for {title}', { title })} icon="more-horizontal" onPress={onMenu} quiet />
    </View>
    {!!menuOpen && <View style={s.menu}>
      <Text style={[ui.caption, s.flex]}>{deleteBlocked ? tr('Wait for the current reply before deleting this chat.') : tr('Delete this chat and all its messages?')}</Text>
      <Button title={deleting ? tr('Deleting…') : tr('Delete')} icon="trash-2" destructive loading={deleting} disabled={deleteBlocked} onPress={onDelete} />
      <Button title={tr('Cancel')} secondary disabled={deleting} onPress={onMenu} />
    </View>}
  </View>;
}

const useStyles = makeStyles(t => ({
  overlay: { flex: 1, justifyContent: 'flex-end' }, overlaySide: { flexDirection: 'row', justifyContent: 'flex-start' },
  scrim: { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, backgroundColor: '#00000066' },
  panel: { backgroundColor: t.color.background, borderColor: t.color.border },
  sheet: { maxHeight: '86%', minHeight: '55%', borderTopStartRadius: 24, borderTopEndRadius: 24, borderTopWidth: 1 },
  side: { width: 380, maxWidth: '92%', height: '100%', borderEndWidth: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginVertical: 8, paddingHorizontal: 14,
    minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: t.color.border, backgroundColor: t.color.surface },
  searchInput: { flex: 1, minHeight: 42, color: t.color.text, fontSize: 15 },
  list: { flex: 1 }, listContent: { paddingHorizontal: 8, paddingBottom: 24 },
  group: { color: t.color.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase', paddingHorizontal: 12, paddingTop: 16, paddingBottom: 6 },
  row: { borderRadius: 14 }, current: { backgroundColor: t.color.accentSurface },
  rowMain: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingEnd: 4 },
  open: { flex: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12 },
  title: { flex: 1, color: t.color.text, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  when: { fontVariant: ['tabular-nums'] },
  menu: { gap: 8, paddingHorizontal: 12, paddingBottom: 12 },
  flex: { flexShrink: 1 },
  error: { color: t.color.error, fontSize: 14, lineHeight: 20, paddingHorizontal: 16 },
  loading: { paddingVertical: 32 }, empty: { textAlign: 'center', padding: 24 },
  footer: { gap: 10, padding: 12 },
}));
