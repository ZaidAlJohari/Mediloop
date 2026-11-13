import type { Theme } from '@/design/tokens';
import type { Listed } from './volunteer-model';
// One colour per kind of pin, matching the legend under the map.
export function pinColor(t: Theme, o: Listed, selected: boolean) {
  if (selected) return t.color.ink;
  if (o.kind === 'campaign') return t.color.mintInk;
  return o.type === 'blood_donation' ? t.color.error : o.type === 'red_crescent' ? t.metric.body_temperature.accent
    : o.type === 'donation_dropoff' ? t.metric.blood_glucose.accent : t.color.accent;
}
