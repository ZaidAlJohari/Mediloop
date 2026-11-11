// Presentation metadata only: no connection state is inferred or persisted here.
export const PRIMARY_TABS = [
  { name: 'index', href: '/', label: 'Home', icon: 'home', sf: 'house', selectedSf: 'house.fill', md: 'home' },
  { name: 'health', href: '/health', label: 'Health', icon: 'heart', sf: 'heart', selectedSf: 'heart.fill', md: 'favorite' },
  { name: 'ai', href: '/ai', label: 'Medi AI', icon: 'message-circle', sf: 'bubble.left', selectedSf: 'bubble.left.fill', md: 'chat_bubble' },
  { name: 'nearby', href: '/nearby', label: 'Nearby', icon: 'map-pin', sf: 'mappin.circle', selectedSf: 'mappin.circle.fill', md: 'location_on' },
  { name: 'profile', href: '/profile', label: 'Profile', icon: 'user', sf: 'person', selectedSf: 'person.fill', md: 'person' },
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

export const METRIC_ICONS = { weight: 'anchor', resting_heart_rate: 'heart', blood_pressure: 'activity', blood_oxygen: 'droplet', body_temperature: 'thermometer', blood_glucose: 'zap' } as const;
