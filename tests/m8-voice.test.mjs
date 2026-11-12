import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadTypeScript } from './load-typescript.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const v = await loadTypeScript(new URL('../src/features/medi-ai/voice-model.ts', import.meta.url));

test('Transcripts only extend the draft (spaced, trimmed, never past the message limit)', () => {
  assert.equal(v.appendTranscript('', '  what does   HbA1c mean '), 'what does HbA1c mean');
  assert.equal(v.appendTranscript('Hello', 'there'), 'Hello there'); assert.equal(v.appendTranscript('Hello  ', ''), 'Hello  ');
  assert.equal(v.appendTranscript('x'.repeat(31990), 'y'.repeat(50)).length, 32000);
  assert.equal(v.recognitionLang('ar'), 'ar-AE'); assert.equal(v.recognitionLang('en'), 'en-US');
  assert.equal(v.shouldRetryOnServer('language-not-supported'), true); assert.equal(v.shouldRetryOnServer('network'), false);
});
test('Voice: consent first, no audio kept or sent to Medi AI, nothing auto-sent, hidden where unsupported', () => {
  const b = read('src/features/medi-ai/voice-button.tsx'), chat = read('src/features/medi-ai/chat-screen.tsx');
  assert.match(b, /if \(stored !== 'yes'\) \{ setConsent\('ask'\); return; \}/, 'first use asks for consent');
  assert.match(b, /MediLoop does not record or save audio, and no audio is sent to Medi AI/);
  assert.match(b, /Apple’s or Google’s speech service/); assert.match(b, /Some browsers send the audio to their own speech service/);
  assert.doesNotMatch(b.replace(/\/\/.*$/gm, ''), /recordingOptions|persist/, 'audio is never written to a file');
  assert.match(b, /requiresOnDeviceRecognition: preferOnDevice/); assert.match(b, /begin\(onDeviceSupported\(\)\)/);
  assert.match(b, /const panel = !supported \? null/); assert.match(b, /const mic = !supported \? null/);
  assert.match(chat, /onTranscript: text => chat\.draft\(appendTranscript\(chat\.snapshot\(\)\.draft, text\)\)/);
  assert.doesNotMatch(b, /chat\.send|\.send\(|invoke\(/);
  assert.match(b, /lang: recognitionLang\(getLanguage\(\)\)/);
  const plugin = JSON.parse(read('app.json')).expo.plugins.find(p => Array.isArray(p) && p[0] === 'expo-speech-recognition')[1];
  assert.match(plugin.microphonePermission, /does not record or save the audio/); assert.match(plugin.speechRecognitionPermission, /never sent to Medi AI/);
  const deps = JSON.parse(read('package.json')).dependencies, major = v => v.replace(/^[~^]/, '').split('.')[0];
  assert.equal(major(deps['expo-speech-recognition']), major(deps.expo), 'the release line matching the Expo SDK');
});
test('Voice: the native module is optional, so the chat screen still opens in Expo Go (mic hidden there)', () => {
  const b = read('src/features/medi-ai/voice-button.tsx');
  assert.doesNotMatch(b, /^import \{[^}]*\} from 'expo-speech-recognition'/m, 'no value import: it throws at import time without the native module');
  assert.match(b, /requireOptionalNativeModule\('ExpoSpeechRecognition'\)/);
  assert.match(b, /function available\(\) \{ try \{ return recognizer\(\)\.isRecognitionAvailable\(\); \} catch \{ return false; \} \}/, 'missing module -> unsupported -> hidden');
  assert.match(b, /const useSpeechRecognitionEvent = speech\?\.useSpeechRecognitionEvent \?\? noEvents;/, 'hooks stay stable: chosen once per app run');
});
