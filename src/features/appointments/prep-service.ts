import { getDataClient } from '@/lib/supabase';
import { createPrepService } from './prep-api';
export { PrepUnavailable, type PrepBundle } from './prep-api';
export function prepService(userId: string) { return createPrepService(userId, getDataClient()); }
