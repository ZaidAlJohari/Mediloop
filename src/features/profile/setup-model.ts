// First-run profile setup (pure logic, unit-tested in tests/profile-setup.test.mjs).
// The setup page is offered once per account on this device, after sign-up or the first log-in,
// and only while the basics are missing. "Set up later" and "Save" both record a per-user flag
// so it never nags; everything stays editable in Profile.
import type { Profile } from '@/types/database';

export type SetupFlag = 'done' | 'later';
export const setupKey = (userId: string) => `mediloop.profile-setup.${userId}`;

/** The basics the setup page asks for. Blood type and sex are optional extras. */
export function missingBasics(profile: Pick<Profile, 'date_of_birth' | 'height_cm' | 'weight_kg'> | null): boolean {
  return !profile || !profile.date_of_birth || profile.height_cm == null || profile.weight_kg == null;
}
export function parseSetupFlag(value: unknown): SetupFlag | null {
  return value === 'done' || value === 'later' ? value : null;
}
/** Show setup only for a signed-in user on the main app, never twice, never over a share link. */
export function shouldOfferSetup({ flag, profile, firstSegment }: {
  flag: SetupFlag | null; profile: Pick<Profile, 'date_of_birth' | 'height_cm' | 'weight_kg'> | null; firstSegment: string | undefined;
}): boolean {
  if (flag) return false;
  if (firstSegment !== undefined && firstSegment !== '(tabs)') return false;
  return missingBasics(profile);
}
/** Whole years between a YYYY-MM-DD birth date and today (local), or null. */
export function ageFrom(dob: string, today = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  let age = today.getFullYear() - y;
  if (today.getMonth() + 1 < mo || (today.getMonth() + 1 === mo && today.getDate() < d)) age -= 1;
  return age >= 0 && age < 150 ? age : null;
}
