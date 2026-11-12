import type { Theme } from '@/design/tokens';
import type { Listed } from './volunteer-model';
// One colour per kind of pin, matching the legend under the map.
export function pinColor(t: Theme, o: Listed, selected: boolean) {
  if (selected) return t.color.ink;
  if (o.kind === 'campaign') return t.color.mintInk;
  return o.type === 'blood_donation' ? t.color.error : o.type === 'red_crescent' ? t.metric.body_temperature.accent : t.color.accent;
}
