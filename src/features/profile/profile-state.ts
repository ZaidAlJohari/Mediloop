import type { Profile } from '@/types/database';

export type ProfileState =
  | { status: 'loading' }
  | { status: 'incomplete'; profile: Profile | null }
  | { status: 'ready'; profile: Profile }
  | { status: 'saving'; profile: Profile | null }
  | { status: 'saved'; profile: Profile }
  | { status: 'error'; operation: 'load' | 'save'; message: string; profile: Profile | null };
