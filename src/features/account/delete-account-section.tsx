// Profile → Delete account. Two steps: (1) what is deleted and that it cannot be undone,
// (2) type DELETE to enable the final button. The Edge Function deletes Vault files, then the account.
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Text } from 'react-native';
import { Button, Card, useUI } from '@/design/primitives';
import { useMotion } from '@/design/motion';
import { makeStyles } from '@/design/theme';
import { ActionButton, Feedback, FormField } from '@/components/auth/auth-ui';
import { useAuth } from '@/features/auth/auth-provider';
import { getSupabase } from '@/lib/supabase';
import { tr } from '@/i18n';
import { requestAccountDeletion } from './delete-account-api';
import { clearLocalAccountData } from './delete-account-local';
import { CONFIRM_PHRASE, confirmationMatches, SUPPORT_EMAIL, type DeletionOutcome } from './delete-account-model';

type Step = 'closed' | 'explain' | 'confirm' | 'deleting' | 'done';

export function failureMessage(reason: Exclude<DeletionOutcome, { ok: true }>['reason']) {
  switch (reason) {
    case 'not_available': return tr('In-app account deletion is not available yet. To delete your account, email {email} from your account’s email address.', { email: SUPPORT_EMAIL });
    case 'rate_limited': return tr('Too many attempts. Wait an hour, then try again.');
    case 'signed_out': return tr('Your session has expired. Sign in again, then try again.');
    case 'partial': return tr('Your account could not be fully deleted, and some data may already be removed. Try again. If it keeps failing, email {email}.', { email: SUPPORT_EMAIL });
    case 'files_deleted_account_kept': return tr('Your Vault files were deleted, but your account could not be removed. Try again. If it keeps failing, email {email}.', { email: SUPPORT_EMAIL });
    case 'unreachable': return tr('Account deletion could not be reached. Check your connection and try again.');
  }
}

export function DeleteAccountSection({ disabled }: { disabled?: boolean }) {
  const ui = useUI(), s = useStyles(), { reduced } = useMotion();
  const { session, signOut } = useAuth();
  const [step, setStep] = useState<Step>('closed');
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const userId = session?.user.id;
  const close = () => { if (step !== 'deleting') { setStep('closed'); setTyped(''); setError(null); } };
  async function remove() {
    if (!userId || !confirmationMatches(typed)) return;
    setStep('deleting'); setError(null);
    const outcome = await requestAccountDeletion(getSupabase());
    if (outcome.ok) { await clearLocalAccountData(userId); setStep('done'); return; }
    setError(failureMessage(outcome.reason)); setStep('confirm');
  }
  // Signing out locally (the account no longer exists) also clears reminders on this device.
  const finish = () => { setStep('closed'); void signOut(); };

  return <>
    <ActionButton title={tr('Delete account')} icon="trash-2" destructive disabled={disabled || !userId} onPress={() => setStep('explain')} />
    <Modal visible={step !== 'closed'} transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={() => { if (step === 'done') finish(); else close(); }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.overlay}>
        <ScrollView contentContainerStyle={s.center} keyboardShouldPersistTaps="handled">
          <Card style={s.dialog}>
            {step === 'explain' && <>
              <Text accessibilityRole="header" style={ui.heading}>{tr('Delete your account?')}</Text>
              <Text style={ui.body}>{tr('This permanently deletes your MediLoop account and everything in it: your profile, health readings, appointments and preparation notes, Medi AI conversations, Health Passport and its share links, Care Circle connections, and every file in your Medical Vault.')}</Text>
              <Text style={s.warning}>{tr('This cannot be undone. MediLoop cannot recover any of it afterwards.')}</Text>
              <Text style={ui.caption}>{tr('Appointment reminders on this device are removed too. If you only want to stop using MediLoop on this device, sign out instead.')}</Text>
              <Button title={tr('Continue')} destructive onPress={() => setStep('confirm')} />
              <Button title={tr('Cancel')} secondary onPress={close} />
            </>}
            {(step === 'confirm' || step === 'deleting') && <>
              <Text accessibilityRole="header" style={ui.heading}>{tr('Confirm account deletion')}</Text>
              <Text style={ui.body}>{tr('Type DELETE in capital letters to permanently delete your account and all its data, including your Vault files.')}</Text>
              <FormField label={tr('Type DELETE to confirm')} value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false}
                autoComplete="off" spellCheck={false} editable={step !== 'deleting'} placeholder={CONFIRM_PHRASE} returnKeyType="done"
                onSubmitEditing={() => void remove()} />
              {!!error && <Feedback message={error} error />}
              <Button title={step === 'deleting' ? tr('Deleting your account…') : tr('Delete my account permanently')} icon="trash-2" destructive
                loading={step === 'deleting'} disabled={!confirmationMatches(typed)} onPress={() => void remove()} />
              <Button title={tr('Cancel')} secondary disabled={step === 'deleting'} onPress={close} />
            </>}
            {step === 'done' && <>
              <Text accessibilityRole="header" style={ui.heading}>{tr('Your account has been deleted')}</Text>
              <Text accessibilityLiveRegion="polite" style={ui.body}>{tr('Your account and all its data, including your Vault files, have been permanently deleted.')}</Text>
              <Button title={tr('OK')} onPress={finish} />
            </>}
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  </>;
}

const useStyles = makeStyles(t => ({
  overlay: { flex: 1, backgroundColor: '#000000BB' },
  center: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  dialog: { gap: 14, width: '100%', maxWidth: 460, alignSelf: 'center' },
  warning: { color: t.color.error, fontSize: 15, lineHeight: 22, fontWeight: '700' },
}));
