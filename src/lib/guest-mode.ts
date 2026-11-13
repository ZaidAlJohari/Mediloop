import { useSyncExternalStore } from 'react';

// Guest mode switch and the "account required" signal. Set only by AuthProvider (from a local flag;
// no Supabase account is ever created for a guest). Screens call requireAccount() before any action
// that would save something; it opens the "Create a free account" sheet and returns false for guests.
let guest = false;
const modeListeners = new Set<() => void>();
const sheetListeners = new Set<() => void>();

// Called while AuthProvider renders: the value changes at once (so screens rendered in the same pass
// already get the right data client), listeners are told afterwards (never during another render).
export function setGuestMode(on: boolean) {
  if (guest === on) return;
  guest = on;
  void Promise.resolve().then(() => modeListeners.forEach(listener => listener()));
}
export function isGuestMode() { return guest; }
export function useGuestMode() {
  return useSyncExternalStore(listener => { modeListeners.add(listener); return () => { modeListeners.delete(listener); }; }, isGuestMode, () => false);
}
/** Opens the account sheet. Also called by the guest data client when a write slips through. */
export function notifyAccountRequired() { if (guest) sheetListeners.forEach(listener => listener()); }
export function onAccountRequired(listener: () => void) { sheetListeners.add(listener); return () => { sheetListeners.delete(listener); }; }
/** true: go ahead. false: guest; the sheet is shown instead. */
export function requireAccount() {
  if (!guest) return true;
  notifyAccountRequired();
  return false;
}
