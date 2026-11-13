import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, EmptyState } from '@/design/primitives';
import { useTheme } from '@/design/theme';
import { useAuth } from '@/features/auth/auth-provider';
import { ChatScreen } from '@/features/medi-ai/chat-screen';
import { validId } from '@/features/medi-ai/chat-model';
import { FEATURE_ICONS } from '@/design/ux-model';
import { tr } from '@/i18n';

export default function AIChatScreen() {
  const { session } = useAuth();
  const theme = useTheme();
  const { id, starter } = useLocalSearchParams<{ id?: string | string[]; starter?: string | string[] }>();
  if (!session) return null;
  if (id !== undefined && (typeof id !== 'string' || !validId(id))) return <SafeAreaView style={{ flex: 1, backgroundColor: theme.color.background, padding: 24 }}>
    <EmptyState title={tr('Conversation unavailable')} detail={tr('Open a conversation from your Medi AI history.')} icon={FEATURE_ICONS.mediAI} />
    <Button title={tr('Back to Medi AI')} onPress={() => router.replace('/ai')} />
  </SafeAreaView>;
  // Entry points outside the tab (Home starter, appointment prep hand-off): focus the composer at once.
  return <ChatScreen key={session.user.id + (id || 'draft')} userId={session.user.id} conversationId={id} starter={typeof starter === 'string' ? starter : undefined} focus />;
}
