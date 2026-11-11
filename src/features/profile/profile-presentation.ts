// Presentation choices are deliberately narrower than the persisted database enum.
// Never normalize a stored legacy value merely because it is not selectable.
export const PROFILE_SEX_OPTIONS = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
] as const;

export function hasLegacySex(value: string): boolean {
  return value !== '' && !PROFILE_SEX_OPTIONS.some(option => option.value === value);
}
