import { PublicPassport } from '@/features/passport/public-passport';

// Public share page /p#<token>: reachable signed in or out (not inside any Stack.Protected group).
// The token is in the fragment, so it is never part of this route's path or query.
export default function SharedPassportRoute() {
  return <PublicPassport />;
}
