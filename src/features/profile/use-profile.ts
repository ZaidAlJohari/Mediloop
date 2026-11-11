import { useEffect, useRef, useState } from 'react';

import { profileErrorMessage } from './profile-errors';
import { fetchProfile, saveProfile } from './profile-service';
import type { ProfileState } from './profile-state';
import { isIncompleteProfile, profileToDraft, validateProfile, type ProfileDraft, type ProfileErrors } from './profile-validation';

export function useProfile() {
  const [state, setState] = useState<ProfileState>({ status: 'loading' });
  const [draft, setDraft] = useState(() => profileToDraft(null));
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [attempt, setAttempt] = useState(0);
  const mounted = useRef(false);
  const requestId = useRef(0);
  const saving = useRef(false);

  useEffect(() => {
    mounted.current = true;
    const current = ++requestId.current;
    void fetchProfile().then((profile) => {
      if (!mounted.current || requestId.current !== current) return;
      setDraft(profileToDraft(profile));
      setState(!profile || isIncompleteProfile(profile) ? { status: 'incomplete', profile } : { status: 'ready', profile });
    }).catch((error: unknown) => {
      if (mounted.current && requestId.current === current) {
        setState({ status: 'error', operation: 'load', profile: null, message: profileErrorMessage(error, 'load') });
      }
    });
    return () => {
      mounted.current = false;
      requestId.current += 1;
    };
  }, [attempt]);

  function edit(field: keyof ProfileDraft, value: string) {
    if (saving.current || state.status === 'loading' || (state.status === 'error' && state.operation === 'load')) return;
    setDraft((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => ({ ...previous, [field]: undefined }));
    if (state.status === 'saved' || state.status === 'error') {
      const profile = state.profile;
      setState(!profile || isIncompleteProfile(profile) ? { status: 'incomplete', profile } : { status: 'ready', profile });
    }
  }

  function retryLoad() {
    if (saving.current) return;
    setState({ status: 'loading' });
    setErrors({});
    setAttempt((previous) => previous + 1);
  }

  async function save() {
    if (saving.current || state.status === 'loading' || (state.status === 'error' && state.operation === 'load')) return;
    const validation = validateProfile(draft);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }
    setErrors({});
    const previousProfile = state.profile;
    saving.current = true;
    const current = ++requestId.current;
    setState({ status: 'saving', profile: previousProfile });
    try {
      const profile = await saveProfile(validation.fields);
      if (mounted.current && requestId.current === current) {
        setDraft(profileToDraft(profile));
        setState({ status: 'saved', profile });
      }
    } catch (error) {
      if (mounted.current && requestId.current === current) {
        setState({ status: 'error', operation: 'save', profile: previousProfile, message: profileErrorMessage(error, 'save') });
      }
    } finally {
      saving.current = false;
    }
  }

  return { state, draft, errors, edit, save, retryLoad };
}
