// Mic button for the Medi AI composer. Hidden where speech recognition is unavailable.
// First use shows a consent panel (where speech is processed); the transcript only fills the draft.
import { useEffect, useRef, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo';
import type * as SpeechRecognition from 'expo-speech-recognition';
import { Button, IconButton, useUI } from '@/design/primitives';
import { makeStyles } from '@/design/theme';
import { VOICE_ICON } from '@/design/ux-model';
import { getLanguage, tr } from '@/i18n';
import { requireAccount } from '@/lib/guest-mode';
import { recognitionLang, shouldRetryOnServer, VOICE_CONSENT_KEY } from './voice-model';

// The package calls requireNativeModule at import time, which throws where its native module is missing
// (Expo Go does not include it). Load it only when present, so voice is simply hidden there.
const speech: typeof SpeechRecognition | null = Platform.OS === 'web' || requireOptionalNativeModule('ExpoSpeechRecognition')
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ? require('expo-speech-recognition') as typeof SpeechRecognition : null;
const noEvents: typeof SpeechRecognition.useSpeechRecognitionEvent = () => {};
const useSpeechRecognitionEvent = speech?.useSpeechRecognitionEvent ?? noEvents;
function recognizer() { if (!speech) throw new Error('speech recognition unavailable'); return speech.ExpoSpeechRecognitionModule; }

function available() { try { return recognizer().isRecognitionAvailable(); } catch { return false; } }
function onDeviceSupported() { try { return Platform.OS !== 'web' && recognizer().supportsOnDeviceRecognition(); } catch { return false; } }

/** Mic button (for the composer row) and its consent/status panel (shown above the composer). */
export function useVoiceInput({ disabled, onTranscript }: { disabled: boolean; onTranscript: (text: string) => void }) {
  const ui = useUI(), s = useStyles();
  const [supported] = useState(available);
  const [consent, setConsent] = useState<'unknown' | 'yes' | 'ask'>('unknown');
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [message, setMessage] = useState('');
  const onDevice = useRef(false);
  useEffect(() => () => { try { recognizer().abort(); } catch { /* not started */ } }, []);
  useSpeechRecognitionEvent('result', e => {
    const text = e.results[0]?.transcript ?? '';
    if (e.isFinal) { setInterim(''); onTranscript(text); } else setInterim(text);
  });
  useSpeechRecognitionEvent('end', () => { setListening(false); setInterim(''); });
  useSpeechRecognitionEvent('error', e => {
    if (onDevice.current && shouldRetryOnServer(e.error)) { onDevice.current = false; begin(false); return; }
    setListening(false); setInterim('');
    if (e.error !== 'aborted' && e.error !== 'no-speech') setMessage(tr('Voice input stopped. You can type instead, or try again.'));
  });
  function begin(preferOnDevice: boolean) {
    onDevice.current = preferOnDevice;
    // No recordingOptions: the audio is never written to a file.
    recognizer().start({ lang: recognitionLang(getLanguage()), interimResults: true, continuous: false, addsPunctuation: true,
      requiresOnDeviceRecognition: preferOnDevice });
    setListening(true);
  }
  async function start() {
    if (!requireAccount()) return;
    setMessage('');
    if (consent !== 'yes') {
      let stored: string | null = null;
      try { stored = await AsyncStorage.getItem(VOICE_CONSENT_KEY); } catch { /* ask again */ }
      if (stored !== 'yes') { setConsent('ask'); return; }
      setConsent('yes');
    }
    try {
      const p = await recognizer().requestPermissionsAsync();
      if (!p.granted) { setMessage(tr('Microphone or speech permission is off. Turn it on in Settings to use voice input.')); return; }
      begin(onDeviceSupported());
    } catch { setMessage(tr('Voice input could not start. You can type instead.')); }
  }
  async function agree() {
    try { await AsyncStorage.setItem(VOICE_CONSENT_KEY, 'yes'); } catch { /* consent holds for this session */ }
    setConsent('yes'); void startAfterConsent();
  }
  async function startAfterConsent() {
    try {
      const p = await recognizer().requestPermissionsAsync();
      if (!p.granted) { setMessage(tr('Microphone or speech permission is off. Turn it on in Settings to use voice input.')); return; }
      begin(onDeviceSupported());
    } catch { setMessage(tr('Voice input could not start. You can type instead.')); }
  }
  const panel = !supported ? null : <View style={s.wrap}>
    {consent === 'ask' && <View style={s.panel} accessibilityLiveRegion="polite">
      <Text accessibilityRole="header" style={ui.heading}>{tr('Before you use voice input')}</Text>
      <Text style={ui.body}>{Platform.OS === 'web'
        ? tr('Your browser turns your speech into text. Some browsers send the audio to their own speech service to do this.')
        : tr('Your phone turns your speech into text: on the device when it supports this, otherwise through Apple’s or Google’s speech service.')}</Text>
      <Text style={ui.body}>{tr('The text goes into your draft only. You can edit it, and nothing is sent until you tap Send. MediLoop does not record or save audio, and no audio is sent to Medi AI.')}</Text>
      <View style={s.row}><Button title={tr('Agree and start')} onPress={() => void agree()} /><Button title={tr('Cancel')} secondary onPress={() => setConsent('unknown')} /></View>
    </View>}
    {!!interim && <Text style={ui.caption} accessibilityLiveRegion="polite">{interim}</Text>}
    {!!message && <Text style={ui.caption} accessibilityLiveRegion="polite">{message}</Text>}
  </View>;
  const mic = !supported ? null : <IconButton label={listening ? tr('Stop voice input') : tr('Dictate a message')} icon={listening ? 'square' : VOICE_ICON} disabled={disabled && !listening}
      onPress={() => { if (listening) { try { recognizer().stop(); } catch { setListening(false); } } else void start(); }} />;
  return { supported, panel, mic };
}
const useStyles = makeStyles(t => ({
  wrap: { gap: 6 },
  panel: { gap: 10, padding: 14, borderRadius: t.radius.sm, borderWidth: 1, borderColor: t.color.accentBorder, backgroundColor: t.color.accentSurface, alignSelf: 'stretch' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
}));
