import type { Origin, Place, Radius } from './nearby-data';
export type NearbyMapProps = { origin: Origin; radius: Radius; places: Place[]; selected: string | null;
  onSelect: (id: string) => void; recenter: number; onExternal: (url: string) => void };
