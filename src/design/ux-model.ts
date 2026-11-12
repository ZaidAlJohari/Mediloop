// Presentation metadata only: no connection state is inferred or persisted here.

// One icon per feature, used everywhere that feature appears (tabs, shortcuts, page headers,
// buttons). Feather names. tests/design-system.test.mjs checks screens use these.
export const FEATURE_ICONS = {
  home: 'home', health: 'heart', mediAI: 'message-circle', nearby: 'map-pin', profile: 'user',
  vault: 'lock', appointments: 'calendar', emergency: 'shield', volunteer: 'users', privacy: 'eye-off', passport: 'book', careCircle: 'user-check',
} as const;
export const PRIMARY_TABS = [
  { name: 'index', href: '/', label: 'Home', icon: FEATURE_ICONS.home, sf: 'house', selectedSf: 'house.fill', md: 'home' },
  { name: 'health', href: '/health', label: 'Health', icon: FEATURE_ICONS.health, sf: 'heart', selectedSf: 'heart.fill', md: 'favorite' },
  { name: 'ai', href: '/ai', label: 'Medi AI', icon: FEATURE_ICONS.mediAI, sf: 'bubble.left', selectedSf: 'bubble.left.fill', md: 'chat_bubble' },
  { name: 'nearby', href: '/nearby', label: 'Nearby', icon: FEATURE_ICONS.nearby, sf: 'mappin.circle', selectedSf: 'mappin.circle.fill', md: 'location_on' },
  { name: 'profile', href: '/profile', label: 'Profile', icon: FEATURE_ICONS.profile, sf: 'person', selectedSf: 'person.fill', md: 'person' },
] as const;
export const HEALTH_SOURCES = [
  { name: 'Manual entry', icon: 'edit-3', status: 'Available', available: true },
  { name: 'Apple Health', icon: 'heart', status: 'Not connected', available: false },
  { name: 'WHOOP', icon: 'activity', status: 'Not connected', available: false },
  { name: 'Health Connect', icon: 'link', status: 'Not connected', available: false },
] as const;
export function motionSettings(reduced: boolean, active = true) {
  return { animate: !reduced && active, duration: reduced || !active ? 0 : 180, pressedScale: reduced || !active ? 1 : 0.985 };
}

/** Medications are shown with a pill wherever they appear (Passport, preparation notes). */
export const MEDICATION_ICON = 'pill' as const;
/** Sharing a Health Passport link / QR. */
export const SHARE_ICON = 'share-2' as const;
/** Voice input (microphone). */
export const VOICE_ICON = 'mic' as const;
/** Appointment reminders. */
export const REMINDER_ICON = 'bell' as const;
/** Health trends. */
export const CHART_ICON = 'trending-up' as const;
/** Language setting (a globe). */
export const LANGUAGE_ICON = 'globe' as const;
export const METRIC_ICONS = { weight: 'scale', resting_heart_rate: 'heart', blood_pressure: 'activity', blood_oxygen: 'droplet', body_temperature: 'thermometer', blood_glucose: 'zap' } as const;
