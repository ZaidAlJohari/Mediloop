import { createHandler } from './handler.ts';

// Supabase Edge runtime supplies Deno. Secrets (SUPABASE_SECRET_KEYS) stay on the server. Nothing is logged.
globalThis.Deno.serve(createHandler({
  env: (name) => globalThis.Deno.env.get(name),
  fetch: globalThis.fetch.bind(globalThis),
}));
