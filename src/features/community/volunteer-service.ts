import { getDataClient } from '@/lib/supabase';
import { campaignFromRow, type Opportunity } from './volunteer-model';

export type CampaignResult = { status: 'ready'; items: Opportunity[] } | { status: 'unavailable' } | { status: 'error' };
// Current campaigns only (the database hides ended ones). A missing table means the migration
// hasn't been applied yet: the map still works with the permanent places.
export async function fetchCampaigns(): Promise<CampaignResult> {
  try {
    const { data, error } = await getDataClient().from('volunteer_campaigns')
      .select('id,title,organisation,category,emirate,venue,latitude,longitude,starts_on,ends_on,source_url')
      .order('starts_on').limit(300);
    if (error) return /PGRST205|42P01|does not exist|schema cache/i.test(`${error.code} ${error.message}`) ? { status: 'unavailable' } : { status: 'error' };
    return { status: 'ready', items: (data ?? []).map(campaignFromRow).filter((o): o is Opportunity => !!o) };
  } catch { return { status: 'error' }; }
}
