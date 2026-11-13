import { getDataClient } from '@/lib/supabase';
import { createPassportService } from './passport-api';
export { PassportUnavailable } from './passport-api';
export function passportService(userId: string) { return createPassportService(userId, getDataClient()); }
