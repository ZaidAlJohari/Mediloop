import { router, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, PageHeader, useUI, type IconName } from '@/design/primitives';
import { useMotion } from '@/design/motion';
import { makeStyles, useTheme } from '@/design/theme';
import { onAccountRequired } from '@/lib/guest-mode';
import { tr } from '@/i18n';
import { startAccountCreation } from './guest-actions';

export const ACCOUNT_SHEET_TITLE = 'Create a free account to use this';
export const ACCOUNT_SHEET_BODY = 'You are looking around as a guest. With a free account you can save readings, appointments and notes, and use Medi AI. Nothing is saved in guest preview.';

/** Shown for any blocked guest action (requireAccount() or a refused write). One per app, in the root layout. */
export function AccountSheet() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const ui = useUI(), s = useS();
  const { reduced } = useMotion();
  useEffect(() => onAccountRequired(() => setOpen(true)), []);
  const close = () => setOpen(false);
  return <Modal visible={open} transparent animationType={reduced ? 'none' : 'slide'} onRequestClose={close}>
    <Pressable style={s.overlay} onPress={close} accessibilityRole="button" accessibilityLabel={tr('Not now')}>
      <SafeAreaView edges={['bottom']} style={s.sheetWrap}>
        <Pressable onPress={() => {}} accessible={false}>
          <Card style={s.sheet}>
            <View style={s.handle} />
            <Text accessibilityRole="header" style={ui.heading}>{tr(ACCOUNT_SHEET_TITLE)}</Text>
            <Text style={ui.body}>{tr(ACCOUNT_SHEET_BODY)}</Text>
            <Button title={tr('Create account')} icon="user-plus" onPress={() => { close(); void startAccountCreation(pathname); }} />
            <Button title={tr('Not now')} secondary onPress={close} />
          </Card>
        </Pressable>
      </SafeAreaView>
    </Pressable>
  </Modal>;
}

/** A whole feature that guests cannot preview (Vault, Care Circle): explains why, offers an account. */
export function GuestLocked({ title, detail, icon }: { title: string; detail: string; icon: IconName }) {
  const t = useTheme(), ui = useUI(), s = useS();
  const pathname = usePathname();
  return <SafeAreaView style={{ flex: 1, backgroundColor: t.color.background }}>
    <ScrollView contentContainerStyle={s.page}>
      <View style={s.content}>
        <Button title={tr('Back')} icon="arrow-left" secondary onPress={() => router.canGoBack() ? router.back() : router.replace('/')} />
        <PageHeader title={title} subtitle={tr(ACCOUNT_SHEET_TITLE)} icon={icon} />
        <Card style={s.card}>
          <Text style={ui.body}>{detail}</Text>
          <Button title={tr('Create account')} icon="user-plus" onPress={() => void startAccountCreation(pathname)} />
        </Card>
      </View>
    </ScrollView>
  </SafeAreaView>;
}

const useS = makeStyles(t => ({
  overlay: { flex: 1, backgroundColor: '#000000AA', justifyContent: 'flex-end' },
  sheetWrap: { width: '100%', maxWidth: 560, alignSelf: 'center' },
  sheet: { gap: 14, margin: 12, paddingTop: 10 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: t.color.border },
  page: { padding: 24, paddingBottom: 40 },
  content: { width: '100%', maxWidth: 850, alignSelf: 'center', gap: 20 },
  card: { gap: 14 },
}));
