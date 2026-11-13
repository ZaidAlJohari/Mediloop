import { router, usePathname } from 'expo-router';
import { startAccountCreation } from '@/features/auth/guest-actions';
import { EmergencyContacts } from '@/components/safety/emergency-contacts';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { LoopLoader } from '@/design/loop';

import { MotionPressable, useSuccessFeedback } from '@/design/motion';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PROFILE_SEX_OPTIONS, hasLegacySex } from '@/features/profile/profile-presentation';
import { makeStyles, useThemePreference, type ThemePreference } from '@/design/theme';
import { useLanguage } from '@/i18n/provider';
import type { LanguagePreference } from '@/i18n/language-model';
import { Card, PageHeader, SectionHeader, useUI } from '@/design/primitives';
import { HealthSources } from '@/design/health-sources';
import { ActionButton, Feedback, FormField, useAuthStyles, LegalLinks } from '@/components/auth/auth-ui';
import { useAuth } from '@/features/auth/auth-provider';
import { BLOOD_TYPE_OPTIONS } from '@/features/profile/profile-validation';
import { useProfile } from '@/features/profile/use-profile';
import { FEATURE_ICONS, LANGUAGE_ICON } from '@/design/ux-model';
import { tr, trValue } from '@/i18n';
import { DateField } from '@/design/date-picker';
import { DeleteAccountSection } from '@/features/account/delete-account-section';

export function ChoiceField({ label, value, options, onChange, disabled, error }: {
  label: string; value: string; options: readonly { value: string; label: string }[];
  onChange: (value: string) => void; disabled: boolean; error?: string;
}) {
  const styles = useAuthStyles(), local = useLocalStyles();
  return (
    <View style={local.field}>
      <Text style={styles.label}>{label}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={local.choices}>
        {options.map((option) => (
          <MotionPressable key={option.value} accessibilityRole="radio"
            accessibilityLabel={tr('{field}: {option}', { field: label, option: trValue(option.label) })}
            accessibilityState={{ checked: option.value === value, disabled }}
            disabled={disabled} onPress={() => onChange(option.value)}
            style={({ pressed }) => [local.choice, option.value === value && local.selected, (disabled || pressed) && styles.dim]}>
            <Text style={[styles.label, option.value === value && local.selectedText]}>{trValue(option.label)}</Text>
          </MotionPressable>
        ))}
      </View>
      {!!error && <Feedback message={error} error />}
    </View>
  );
}

const APPEARANCE_OPTIONS: readonly { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' },
];
// Stored on this device only. Works even while the profile is loading or offline.
function AppearanceSetting() {
  const { preference, setPreference } = useThemePreference();
  const ui = useUI(), local = useLocalStyles();
  return <View style={local.section}>
    <SectionHeader title={tr('Appearance')} icon="sun" />
    <ChoiceField label={tr('Theme')} value={preference} options={APPEARANCE_OPTIONS} disabled={false}
      onChange={value => setPreference(value as ThemePreference)} />
    <Text style={ui.caption}>{tr('System follows your phone’s light or dark setting. Saved on this device only.')}</Text>
  </View>;
}

// Language names are shown in their own script so either reader can find theirs.
const LANGUAGE_OPTIONS: readonly { value: LanguagePreference; label: string }[] = [
  { value: 'system', label: 'System' }, { value: 'en', label: 'English' }, { value: 'ar', label: 'العربية' },
];
function LanguageSetting() {
  const { preference, setPreference, restartNeeded } = useLanguage();
  const ui = useUI(), local = useLocalStyles();
  return <View style={local.section}>
    <SectionHeader title={tr('Language')} icon={LANGUAGE_ICON} />
    <ChoiceField label={tr('Language')} value={preference} options={LANGUAGE_OPTIONS} disabled={false}
      onChange={value => setPreference(value as LanguagePreference)} />
    <Text style={ui.caption}>{tr('System follows your phone’s language. Saved on this device only.')}</Text>
    {!!restartNeeded && Platform.OS !== 'web' && <Text accessibilityLiveRegion="polite" style={ui.caption}>{tr('Close and reopen MediLoop to also switch the direction of the tab bar and navigation.')}</Text>}
  </View>;
}

export function ProfileEditor() {
  const styles = useAuthStyles(), local = useLocalStyles(), ui = useUI();
  const { session, signOut, guest, exitGuest } = useAuth();
  const pathname = usePathname();
  const { state, draft, errors, edit, save, retryLoad } = useProfile();
  const [signingOut, setSigningOut] = useState(false);
  const signingOutRef = useRef(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const feedback = useSuccessFeedback();
  const previousStatus = useRef(state.status);
  useEffect(() => {
    if (state.status === 'saved' && previousStatus.current !== 'saved') feedback();
    previousStatus.current = state.status;
  }, [state.status, feedback]);
  const saving = state.status === 'saving';
  const locked = saving || signingOut;
  const loadFailed = state.status === 'error' && state.operation === 'load';

  async function handleSignOut() {
    if (saving || signingOutRef.current) return;
    signingOutRef.current = true;
    setSigningOut(true);
    setSignOutError(null);
    try {
      setSignOutError(await signOut());
    } finally {
      signingOutRef.current = false;
      setSigningOut(false);
    }
  }

  return (
    <SafeAreaView style={styles.page}>
      <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} contentContainerStyle={local.scroll}>
      <View style={local.content}>
      <PageHeader title={tr('Profile')} subtitle={tr('Your details and preferences')} icon={FEATURE_ICONS.profile} />
      {!!guest && <Card style={{ gap: 12 }}>
        <SectionHeader title={tr('Guest preview')} icon="eye" />
        <Text style={ui.body}>{tr('You are looking around without an account. Nothing you see here is saved, and nothing is sent to MediLoop. Language and appearance are kept on this device.')}</Text>
        <ActionButton title={tr('Create account')} icon="user-plus" onPress={() => void startAccountCreation(pathname)} />
        <ActionButton title={tr('Exit guest mode')} icon="log-out" secondary onPress={() => void exitGuest()} />
      </Card>}
      {!guest && state.status === 'loading' && <><LoopLoader size={40} /><Text style={styles.subtitle}>{tr('Loading your profile...')}</Text></>}
      {!guest && state.status === 'error' && <Feedback message={state.message} error />}
      {!guest && !!loadFailed && <ActionButton title={tr('Retry loading profile')} disabled={signingOut} onPress={retryLoad} />}
      {!guest && state.status !== 'loading' && !loadFailed && <>
        <Text style={ui.caption}>{tr('All fields are optional.')}</Text>
        <View style={local.section}>
        <SectionHeader title={tr('Personal')} icon="user" />
        <FormField label={tr('Full name')} value={draft.full_name} onChangeText={(value) => edit('full_name', value)}
          editable={!locked} autoComplete="name" autoCapitalize="words" autoCorrect={false} returnKeyType="done" onSubmitEditing={Keyboard.dismiss} />
        {!!errors.full_name && <Feedback message={errors.full_name} error />}
        <DateField label={tr('Date of birth')} value={draft.date_of_birth} onChange={(value) => edit('date_of_birth', value ?? '')} disabled={locked}
          optional minYear={1900} maxYear={new Date().getFullYear()} initial="1995-01-01" />
        {!!errors.date_of_birth && <Feedback message={errors.date_of_birth} error />}
        <ChoiceField label={tr('Sex')} value={draft.sex} options={PROFILE_SEX_OPTIONS}
          onChange={(value) => edit('sex', value)} disabled={locked} error={errors.sex} />
        {hasLegacySex(draft.sex) && <Text style={ui.caption}>{tr('Your saved selection is preserved unless you choose Male or Female.')}</Text>}
        </View>
        <View style={local.section}>
        <SectionHeader title={tr('Body')} icon="activity" />
        <View style={local.bodyRow}>
          <View style={local.bodyField}>
            <FormField label={tr('Height')} unit="cm" value={draft.height_cm} onChangeText={(value) => edit('height_cm', value)}
              editable={!locked} keyboardType="decimal-pad" autoComplete="off" />
            {!!errors.height_cm && <Feedback message={errors.height_cm} error />}
          </View>
          <View style={local.bodyField}>
            <FormField label={tr('Weight')} unit="kg" value={draft.weight_kg} onChangeText={(value) => edit('weight_kg', value)}
              editable={!locked} keyboardType="decimal-pad" autoComplete="off" />
            {!!errors.weight_kg && <Feedback message={errors.weight_kg} error />}
          </View>
        </View>
        <MotionPressable accessibilityRole="button" accessibilityLabel={tr('Dismiss keyboard')} onPress={Keyboard.dismiss} style={local.done}>
          <Text style={local.doneText}>{tr('Done editing')}</Text>
        </MotionPressable>
        </View>
        <View style={local.section}>
        <SectionHeader title={tr('Medical information')} icon="clipboard" />
        <ChoiceField label={tr('Blood type')} value={draft.blood_type} options={BLOOD_TYPE_OPTIONS}
          onChange={(value) => edit('blood_type', value)} disabled={locked} error={errors.blood_type} />
        </View>
        {Object.values(errors).some(Boolean) && <Feedback message={tr('Please correct the fields marked above.')} error />}
        {state.status === 'saved' && <Feedback message={tr('Changes saved.')} />}
        {!!saving && <Text accessibilityLiveRegion="polite" style={styles.subtitle}>{tr('Saving your profile...')}</Text>}
        <ActionButton title={saving ? tr('Saving...') : tr('Save Changes')} icon="check" onPress={save} loading={saving} disabled={signingOut} />
      </>}
      <LanguageSetting />
      <AppearanceSetting />
      <HealthSources />
      <View style={local.section}><SectionHeader title={tr('Your tools')} icon="folder" />
      <ActionButton title={tr('Care Circle')} icon={FEATURE_ICONS.careCircle} secondary onPress={()=>router.navigate('/care-circle')} />
      <ActionButton title={tr('Health Passport')} icon={FEATURE_ICONS.passport} secondary onPress={()=>router.navigate('/health-passport')} />
      <ActionButton title={tr('Medical Vault')} icon={FEATURE_ICONS.vault} secondary onPress={()=>router.navigate('/medical-vault')} />
      <ActionButton title={tr('Appointments')} icon={FEATURE_ICONS.appointments} secondary onPress={()=>router.navigate('/appointments')} />
      <ActionButton title={tr('Volunteer Map')} icon={FEATURE_ICONS.volunteer} secondary onPress={()=>router.navigate('/volunteer')} /></View>
      <View style={local.section}><SectionHeader title={tr('Safety & Emergency')} icon={FEATURE_ICONS.emergency} /><EmergencyContacts /></View>
      {!guest && <Card style={{ gap: 12 }}><SectionHeader title={tr('Privacy / Account')} icon={FEATURE_ICONS.privacy} /><Text style={ui.body}>{tr('Medi AI uses the text in your conversations. Your connected health records are not shared with Medi AI.')}</Text>
      <Text style={styles.subtitle}>{session?.user.email}</Text>
      {!!signOutError && <Feedback message={signOutError} error />}
      <ActionButton title={tr('Sign Out')} icon="log-out" secondary onPress={handleSignOut} loading={signingOut} disabled={saving} />
      <DeleteAccountSection disabled={saving || signingOut} />
      </Card>}
      <LegalLinks />
    </View></ScrollView></KeyboardAvoidingView></SafeAreaView>
  );
}

const useLocalStyles = makeStyles(t => ({
  scroll: { padding: t.space.xl, paddingBottom: t.space.section },
  content: { width: '100%', maxWidth: 600, alignSelf: 'center', gap: 20 },
  section: { gap: 14, borderTopWidth: 1, borderTopColor: t.color.border, paddingTop: 20 },
  bodyRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  bodyField: { flex: 1, minWidth: 130, gap: 8 },
  done: { minHeight: 48, alignSelf: 'flex-end', justifyContent: 'center', paddingHorizontal: 8 },
  doneText: { color: t.color.accent, fontSize: 15 },
  field: { gap: 8 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { flexGrow: 1, alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12, minHeight: 48, borderWidth: 1, borderColor: t.color.border, borderRadius: t.radius.sm },
  selected: { backgroundColor: t.color.accent, borderColor: t.color.accent },
  selectedText: { color: t.color.onAccent, fontWeight: '700' },
}));
