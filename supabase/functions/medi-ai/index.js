import { createHandler } from './backend.ts';

// Supabase Edge runtime supplies Deno; secrets are read only on the server.
globalThis.Deno.serve(createHandler({
  env: (name) => globalThis.Deno.env.get(name),
  fetch: globalThis.fetch.bind(globalThis),
  // TEMPORARY: two allowlisted diagnostic fields only; no request/response objects.
  diagnostic: ({ upstream_http_status, category }) => {
    console.warn(JSON.stringify({ upstream_http_status, category }));
  },
}));