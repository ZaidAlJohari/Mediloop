import { ProfileRequestError, reportProfileFailure } from './profile-errors';
import { profileToDraft, validateProfile } from './profile-validation';

import { getDataClient } from '@/lib/supabase';
import type { ProfileFields } from '@/types/database';
import { tr } from '@/i18n';

async function currentUserId() {
  const { data, error } = await getDataClient().auth.getUser();
  if (error) {
    if (error.status === 401 || error.status === 403) {
      throw new ProfileRequestError(tr('Please log in again to access your profile.'));
    }
    throw error;
  }
  if (!data.user) throw new ProfileRequestError(tr('Please log in again to access your profile.'));
  return data.user.id;
}

export async function fetchProfile() {
  try {
    const id = await currentUserId();
    const { data, error } = await getDataClient().from('profiles').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    return data;
  } catch (error) {
    reportProfileFailure('load', error);
    throw error;
  }
}

export async function saveProfile(fields: ProfileFields) {
  // Validate at the service boundary as well as in the form.
  const validation = validateProfile(profileToDraft(fields));
  if (!validation.valid) throw new ProfileRequestError(tr('Check the profile fields and try again.'));
  try {
    // No caller-supplied UUID is accepted. RLS independently enforces ownership.
    const id = await currentUserId();
    const { data, error } = await getDataClient().from('profiles')
      .upsert({ ...validation.fields, id }, { onConflict: 'id' }).select('*').single();
    if (error) throw error;
    return data;
  } catch (error) {
    reportProfileFailure('save', error);
    throw error;
  }
}
