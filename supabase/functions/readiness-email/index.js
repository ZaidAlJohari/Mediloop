import { createHandler } from './handler.ts';

// Supabase Edge runtime supplies Deno. Secrets (SUPABASE_SECRET_KEYS, GMAIL_USER, GMAIL_APP_PASSWORD,
// READINESS_CRON_SECRET, READINESS_UNSUBSCRIBE_SECRET) stay on the server and are never logged.
globalThis.Deno.serve(createHandler({
  env: (name) => globalThis.Deno.env.get(name),
  fetch: globalThis.fetch.bind(globalThis),
  connect: (hostname, port) => globalThis.Deno.connectTls({ hostname, port }),
}));
