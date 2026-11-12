import { createHandler } from './handler.ts';

// Supabase Edge runtime supplies Deno. Secrets (SUPABASE_SECRET_KEYS, PASSPORT_VIEW_SALT) stay on the server.
globalThis.Deno.serve(createHandler({
  env: (name) => globalThis.Deno.env.get(name),
  fetch: globalThis.fetch.bind(globalThis),
}));
