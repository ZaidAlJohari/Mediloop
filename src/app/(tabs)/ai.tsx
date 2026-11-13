// Medi AI tab (v2): opens straight into a chat, never a list. It resumes the latest conversation if
// it was active in the last 12 hours, otherwise starts a fresh one. History and New chat switch the
// conversation in place.
import { useEffect, useState } from 'react';
import { LoopLoader } from '@/design/loop';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/design/theme';
import { useAuth } from '@/features/auth/auth-provider';
import { ChatScreen } from '@/features/medi-ai/chat-screen';
import { createChatService } from '@/features/medi-ai/chat-service';
import { conversationToResume } from '@/features/medi-ai/chat-ui-model';
import { tr } from '@/i18n';

type Open = { id: string | null; nonce: number; focus: boolean };

export default function AIScreen() {
  const { session } = useAuth();
  return session ? <MediAITab key={session.user.id} userId={session.user.id} /> : null;
}

function MediAITab({ userId }: { userId: string }) {
  const t = useTheme();
  const [open, setOpen] = useState<Open | null>(null);
  useEffect(() => {
    let active = true;
    // Any failure (offline) simply opens a fresh chat; History can still be retried from there.
    createChatService(userId).conversations()
      .then(page => { if (active) setOpen(current => current ?? { id: conversationToResume(page.rows), nonce: 0, focus: false }); })
      .catch(() => { if (active) setOpen(current => current ?? { id: null, nonce: 0, focus: false }); });
    return () => { active = false; };
  }, [userId]);
  if (!open) return <SafeAreaView style={{ flex: 1, backgroundColor: t.color.background, justifyContent: 'center' }}>
    <LoopLoader size={40} label={tr('Loading conversations…')} />
  </SafeAreaView>;
  return <ChatScreen key={(open.id ?? 'new') + ':' + open.nonce} userId={userId} conversationId={open.id ?? undefined} focus={open.focus}
    onNewChat={() => setOpen(current => ({ id: null, nonce: (current?.nonce ?? 0) + 1, focus: true }))}
    onOpenConversation={id => setOpen(current => ({ id, nonce: (current?.nonce ?? 0) + 1, focus: true }))} />;
}
