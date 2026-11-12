// Voice input: pure helpers (unit-tested). Speech becomes text in the DRAFT only; the user edits and
// taps Send. MediLoop never records, stores or sends audio; recognition is done by the phone
// (on-device when supported) or the platform/browser speech service, as the consent screen says.
import { MAX_MESSAGE } from './chat-model';

export const VOICE_CONSENT_KEY = 'mediloop.voice-consent.v1';
/** Recognition language follows the UI language. */
export function recognitionLang(language: 'en' | 'ar') { return language === 'ar' ? 'ar-AE' : 'en-US'; }
/** Add a finished transcript to the draft (with a separating space), never past the message limit. */
export function appendTranscript(draft: string, transcript: string) {
  const text = transcript.replace(/\s+/g, ' ').trim();
  if (!text) return draft;
  const joined = draft.trim() ? draft.replace(/\s+$/, '') + ' ' + text : text;
  return joined.slice(0, MAX_MESSAGE);
}
/** Errors that mean "try again without on-device recognition" (e.g. Arabic model not installed). */
export function shouldRetryOnServer(code: string | undefined) { return code === 'language-not-supported' || code === 'service-not-allowed'; }
