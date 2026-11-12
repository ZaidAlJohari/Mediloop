import type { Listed, OpportunityType, Point } from './volunteer-model';
export type VolunteerMapProps = { origin: Point; items: Listed[]; selected: string | null; onSelect: (id: string) => void };
export type MapColors = Record<OpportunityType | 'campaign' | 'origin' | 'selected', string>;
