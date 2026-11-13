import type { BloodType, Profile, ProfileFields, Sex } from '@/types/database';
import { tr, trValue } from '@/i18n';

export const SEX_OPTIONS: readonly { value: Sex | ''; label: string }[] = [
  { value: '', label: 'Not specified' },
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
  { value: 'intersex', label: 'Intersex' },
];
export const BLOOD_TYPE_OPTIONS: readonly { value: BloodType | ''; label: string }[] = [
  { value: '', label: 'Not specified' },
  ...(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const).map((value) => ({ value, label: value })),
];

export type ProfileDraft = { [K in keyof ProfileFields]: string };
export type ProfileErrors = Partial<Record<keyof ProfileDraft, string>>;

export function profileToDraft(profile: ProfileFields | null): ProfileDraft {
  return {
    full_name: profile?.full_name ?? '',
    date_of_birth: profile?.date_of_birth ?? '',
    sex: profile?.sex ?? '',
    height_cm: profile?.height_cm?.toString() ?? '',
    weight_kg: profile?.weight_kg?.toString() ?? '',
    blood_type: profile?.blood_type ?? '',
  };
}

export function isIncompleteProfile(profile: Profile | null) {
  return !profile || Object.values(profileToDraft(profile)).some((value) => value === '');
}

/**
 * Today's calendar date on this device ("YYYY-MM-DD"). Not toISOString(): that is the UTC date, which
 * in the UAE (UTC+4) is still yesterday between 00:00 and 04:00.
 */
export function localToday(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function validateProfile(
  draft: ProfileDraft,
  today = localToday(),
): { valid: true; fields: ProfileFields } | { valid: false; errors: ProfileErrors } {
  const errors: ProfileErrors = {};
  const fullName = draft.full_name.trim();
  // PostgreSQL char_length counts Unicode code points, not UTF-16 code units.
  if ([...fullName].length > 160) errors.full_name = tr('Use at most 160 characters.');

  const dob = draft.date_of_birth.trim();
  if (dob) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
    if (!match) {
      errors.date_of_birth = tr('Use YYYY-MM-DD, or leave this blank.');
    } else {
      const [, yearText, monthText, dayText] = match;
      const year = Number(yearText), month = Number(monthText), day = Number(dayText);
      const date = new Date(0);
      date.setUTCHours(0, 0, 0, 0);
      date.setUTCFullYear(year, month - 1, day);
      if (year < 1 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
        errors.date_of_birth = tr('Enter a real calendar date.');
      } else if (dob > today) {
        errors.date_of_birth = tr('Date of birth cannot be in the future.');
      }
    }
  }

  function measurement(field: 'height_cm' | 'weight_kg', label: string, maximum: number) {
    const value = draft[field].trim().replace(',', '.');
    if (!value) return null;
    if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(value)) {
      errors[field] = tr('Enter a number with at most 2 decimal places.');
      return null;
    }
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > maximum) {
      errors[field] = tr('{field} must be greater than 0 and at most {max}.', { field: trValue(label), max: maximum });
      return null;
    }
    return parsed;
  }
  const height = measurement('height_cm', 'Height (cm)', 300);
  const weight = measurement('weight_kg', 'Weight (kg)', 1000);
  const sex = SEX_OPTIONS.find((option) => option.value === draft.sex);
  const bloodType = BLOOD_TYPE_OPTIONS.find((option) => option.value === draft.blood_type);
  if (!sex) errors.sex = tr('Choose one of the listed options.');
  if (!bloodType) errors.blood_type = tr('Choose one of the listed blood types.');
  if (Object.keys(errors).length) return { valid: false, errors };

  return { valid: true, fields: {
    full_name: fullName || null,
    date_of_birth: dob || null,
    sex: sex?.value || null,
    height_cm: height,
    weight_kg: weight,
    blood_type: bloodType?.value || null,
  } };
}
