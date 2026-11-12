import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Text, View } from 'react-native';

import { ActionButton, AuthPage, Feedback, FormField, useAuthStyles } from '@/components/auth/auth-ui';
import { ChoiceField } from '@/components/profile/profile-editor';
import { BrandMark } from '@/design/loop';
import { Entrance } from '@/design/motion';
import { makeStyles } from '@/design/theme';
import { useAuth } from '@/features/auth/auth-provider';
import { PROFILE_SEX_OPTIONS } from '@/features/profile/profile-presentation';
import { ageFrom, setupKey, type SetupFlag } from '@/features/profile/setup-model';
import { BLOOD_TYPE_OPTIONS } from '@/features/profile/profile-validation';
import { useProfile } from '@/features/profile/use-profile';
import { tr } from '@/i18n';
import { DateField } from '@/design/date-picker';

async function remember(userId: string | undefined, flag: SetupFlag) {
  if (!userId) return;
  try { await AsyncStorage.setItem(setupKey(userId), flag); } catch { /* not remembered: may be offered again */ }
}

export function ProfileSetup() {
  const styles = useAuthStyles(), s = useSStyles();
  const { session } = useAuth();
  const userId = session?.user.id;
  const { state, draft, errors, edit, save } = useProfile();
  const [leaving, setLeaving] = useState(false);
  const leavingRef = useRef(false);
  const saving = state.status === 'saving';
  const loading = state.status === 'loading';
  const loadFailed = state.status === 'error' && state.operation === 'load';
  const age = ageFrom(draft.date_of_birth.trim());

  async function finish(flag: SetupFlag) {
    if (leavingRef.current) return;
    leavingRef.current = true;
    setLeaving(true);
    await remember(userId, flag);
    router.replace('/');
  }
  // Leave once the save has gone through.
  useEffect(() => {
    if (state.status !== 'saved' || leavingRef.current) return;
    leavingRef.current = true;
    void remember(userId, 'done').then(() => router.replace('/'));
  }, [state.status, userId]);

  const locked = saving || leaving || loading || loadFailed;
  return (
    <AuthPage>
      <Entrance animate style={s.head}>
        <BrandMark width={64} />
        <Text accessibilityRole="header" style={[styles.title, s.center]}>{tr('Set up your profile')}</Text>
        <Text style={[styles.subtitle, s.center]}>{tr('These details stay private to your account. All are optional.')}</Text>
      </Entrance>
      {!!loadFailed && <Feedback message={tr('Your profile could not be loaded. You can set it up later in Profile.')} error />}
      <FormField label={tr('Full name')} value={draft.full_name} onChangeText={v => edit('full_name', v)} editable={!locked}
        autoComplete="name" autoCapitalize="words" autoCorrect={false} returnKeyType="done" onSubmitEditing={Keyboard.dismiss} />
      {!!errors.full_name && <Feedback message={errors.full_name} error />}
      <View style={s.gap}>
        <DateField label={tr('Date of birth')} value={draft.date_of_birth} onChange={v => edit('date_of_birth', v ?? '')} disabled={locked}
          optional minYear={1900} maxYear={new Date().getFullYear()} initial="1995-01-01" />
        {age !== null && !errors.date_of_birth && <Text style={s.hint}>{tr('Age: {age}', { age })}</Text>}
        {!!errors.date_of_birth && <Feedback message={errors.date_of_birth} error />}
      </View>
      <ChoiceField label={tr('Sex')} value={draft.sex} options={PROFILE_SEX_OPTIONS} onChange={v => edit('sex', v)} disabled={locked} error={errors.sex} />
      <View style={s.row}>
        <View style={s.cell}>
          <FormField label={tr('Height')} unit="cm" value={draft.height_cm} onChangeText={v => edit('height_cm', v)} editable={!locked} keyboardType="decimal-pad" autoComplete="off" />
          {!!errors.height_cm && <Feedback message={errors.height_cm} error />}
        </View>
        <View style={s.cell}>
          <FormField label={tr('Weight')} unit="kg" value={draft.weight_kg} onChangeText={v => edit('weight_kg', v)} editable={!locked} keyboardType="decimal-pad" autoComplete="off" />
          {!!errors.weight_kg && <Feedback message={errors.weight_kg} error />}
        </View>
      </View>
      <ChoiceField label={tr('Blood type')} value={draft.blood_type} options={BLOOD_TYPE_OPTIONS} onChange={v => edit('blood_type', v)} disabled={locked} error={errors.blood_type} />
      {state.status === 'error' && state.operation === 'save' && <Feedback message={state.message} error />}
      <View style={s.actions}>
        <ActionButton title={saving ? tr('Saving...') : tr('Save and continue')} icon="check" onPress={save} loading={saving} disabled={leaving || loading || loadFailed} />
        <ActionButton title={tr('Set up later')} secondary onPress={() => void finish('later')} disabled={saving || leaving} />
      </View>
      <Text style={[s.hint, s.center]}>{tr('You can change these any time in Profile.')}</Text>
    </AuthPage>
  );
}
const useSStyles = makeStyles(t => ({
  head: { alignItems: 'center', gap: 10, paddingBottom: 4 },
  center: { textAlign: 'center' },
  gap: { gap: 6 },
  hint: { color: t.color.muted, fontSize: t.type.caption, lineHeight: 18 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  cell: { flex: 1, minWidth: 130, gap: 8 },
  actions: { gap: 12, paddingTop: 4 },
}));
