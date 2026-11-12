// Public, read-only view of a shared Health Passport (/p#<token>; the token is read from the fragment
// in the browser and sent only in a POST body, never in a path, query string or Referer). Works signed out, no app chrome,
// noindex, both languages and themes. Shows only the sections the owner chose, clearly labelled as
// owner-entered and not verified. Unknown/expired/revoked links all look the same.
import { useEffect, useState } from 'react';
import { Platform, ScrollView, Text, View } from 'react-native';
import Head from 'expo-router/head';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { useUI } from '@/design/primitives';
import { BrandMark } from '@/design/loop';
import { LoopLoader } from '@/design/loop';
import { makeStyles } from '@/design/theme';
import { getSupabase } from '@/lib/supabase';
import { formatDateTime } from '@/lib/format-date';
import { tr } from '@/i18n';
import { PassportCard } from './passport-screen';
import { EMPTY_PASSPORT, type PassportFields } from './passport-model';
import { parseShared, tokenFromHash } from './share-model';

type State = { phase: 'loading' } | { phase: 'ok'; data: NonNullable<ReturnType<typeof parseShared>> } | { phase: 'invalid' | 'rate_limited' | 'unavailable' | 'not_yet' };

export function PublicPassport() {
  const ui = useUI(), s = useStyles();
  const [state, setState] = useState<State>({ phase: 'loading' });
  useEffect(() => {
    let active = true;
    // Read on the client only (the fragment never reaches the server or static rendering).
    const token = Platform.OS === 'web' && typeof window !== 'undefined' ? tokenFromHash(window.location.hash) : null;
    Promise.resolve().then(async () => {
      if (!token) { if (active) setState({ phase: 'invalid' }); return; }
      try {
        const { data, error } = await getSupabase().functions.invoke('passport-view', { body: { token } });
        if (!active) return;
        if (error) {
          let body: { error?: string } | null = null;
          if (error instanceof FunctionsHttpError) { try { body = await error.context.json(); } catch { body = null; } }
          const status = error instanceof FunctionsHttpError ? (error.context as Response).status : 0;
          // Our function answers {error:'not_found'}; a 404 without it means the function is not deployed yet.
          setState({ phase: status === 429 ? 'rate_limited' : body?.error === 'not_found' ? 'invalid' : status === 404 ? 'not_yet' : 'unavailable' });
          return;
        }
        const parsed = parseShared(data);
        setState(parsed ? { phase: 'ok', data: parsed } : { phase: 'invalid' });
      } catch { if (active) setState({ phase: 'unavailable' }); }
    });
    return () => { active = false; };
  }, []);
  const message = state.phase === 'invalid' ? tr('This link is not valid. It may have expired or been revoked by its owner.')
    : state.phase === 'rate_limited' ? tr('This link was opened too many times in a short period. Wait a few minutes, then try again.')
    : state.phase === 'not_yet' ? tr('Shared Health Passports are not available yet.')
    // Before the function is deployed the browser sees a CORS-less 404, indistinguishable from a network error.
    : state.phase === 'unavailable' ? tr('This page could not load. Shared Health Passports may not be available yet, or the connection dropped. Try again in a little while.') : '';
  return <SafeAreaView style={s.page}>
    <Head><meta name="robots" content="noindex, nofollow, noarchive" /><meta name="referrer" content="no-referrer" /><title>{tr('Shared Health Passport')}</title></Head>
    <ScrollView contentContainerStyle={s.scroll}>
      <View style={s.content}>
        <View style={s.brand}><BrandMark width={44} /><Text style={ui.caption}>{tr('Shared Health Passport')}</Text></View>
        {state.phase === 'loading' && <LoopLoader size={44} label={tr('Loading')} />}
        {!!message && <Text accessibilityRole="alert" style={ui.body}>{message}</Text>}
        {state.phase === 'ok' && <>
          <Text style={s.notice}>{tr('Shared by the owner · expires {date}', { date: formatDateTime(state.data.expires_at) })}</Text>
          <Text style={ui.caption}>{tr('Self-reported by the owner, not verified by MediLoop or a clinician. In an emergency in the UAE, call 998 for an ambulance.')}</Text>
          <PassportCard only={state.data.sections} updatedAt={state.data.updated_at}
            owner={{ name: state.data.passport.name ?? null, dob: state.data.passport.date_of_birth ?? null }}
            documents={state.data.passport.blood_group_documented ? [{ supports: 'blood_group' }] : []}
            passport={{ ...EMPTY_PASSPORT, blood_group: (state.data.passport.blood_group ?? null) as PassportFields['blood_group'],
              allergies: (state.data.passport.allergies ?? []) as PassportFields['allergies'], medications: (state.data.passport.medications ?? []) as PassportFields['medications'],
              conditions: (state.data.passport.conditions ?? []) as PassportFields['conditions'], contacts: (state.data.passport.contacts ?? []) as PassportFields['contacts'],
              notes: state.data.passport.notes ?? '' }} />
        </>}
      </View>
    </ScrollView>
  </SafeAreaView>;
}
const useStyles = makeStyles(t => ({
  page: { flex: 1, backgroundColor: t.color.background }, scroll: { padding: 20, paddingBottom: 40 },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: 14 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  notice: { color: t.color.text, fontSize: 15, fontWeight: '700' },
}));
