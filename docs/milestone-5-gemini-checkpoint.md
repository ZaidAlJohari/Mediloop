# M5 Gemini development provider checkpoint

Backend foundation accepted on physical iPhone against the deployed medi-ai function.
This document records the completed M5 backend checkpoint; final Medi AI UI is not built.
Previous real OpenAI attempt: owner reported HTTP 429, billing_or_quota.
Historical OpenAI review remains in milestone-5-backend-checkpoint.md.
Existing tests are adapted to the new provider contract; auth, RLS, ownership,
duplicate, history bounds and partial-failure tests remain active.

## Provider
Default model: gemini-3.1-flash-lite (stable, documented free-tier text access).
Optional server-only override: MEDI_AI_GEMINI_MODEL; the old MEDI_AI_MODEL is not read.
POST https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent
REST JSON: systemInstruction.parts[].text; contents[].role/parts[].text;
generationConfig { candidateCount: 1, maxOutputTokens: 4000 }.
Assistant history maps to model; user history remains user. No conversation text is
interpolated into trusted systemInstruction. No tools, streaming, SDK or automatic retry.
GEMINI_API_KEY is read only inside the Edge Function and sent via x-goog-api-key.
The key is never in the URL, client environment, response or logs.
OPENAI_API_KEY is unused; no remote secrets were read or managed.
Required existing Supabase variables remain SUPABASE_URL, SUPABASE_PUBLISHABLE_KEYS,
SUPABASE_SECRET_KEYS, with modern default map entries.

## Free-tier privacy enforcement
Health/profile retrieval has been removed from the active backend. The client flag
include_health_context is still validated for contract compatibility but cannot enable
health context: both true and false return used_health_context=false and
health_measurement_count=0. No health-context payload is constructed.
Only real bounded conversation history and the current message are sent.
User-typed content may itself be sensitive and goes to Gemini; this does not promise
anonymous or zero-retention chat. Google documents free-tier data use for product
improvement. Use general test messages. Do not reuse any conversation containing
previously imported medical-record summaries for free-tier development testing.
No DB snapshots or health rows are inserted into chat by this implementation.

## Safety and persistence
Health-companion constraints remain in systemInstruction, with explicit absence of
MediLoop database context. User content has no trusted instruction authority.
Completed model candidate with STOP and usable non-thought text required.
Malformed JSON, missing/blocked/incomplete output, non-text output, blank, invalid Unicode,
NUL and >32000-character text fail safely before assistant insertion.
Caller-scoped authentication, conversation ownership checks, user insertion,
request UUID conflict protection, 20-message/48000-character history bound, CORS,
45s provider/15s database/90s overall downstream timeouts remain.
A provider failure leaves the saved user message; no fake assistant, no automatic retries.
A lost write response remains unknown, as before.

## Diagnostics
Only upstream_http_status and a fixed category are logged. HTTP 0 means no HTTP status
was obtained (timeout_or_network), not a real HTTP response.
Categories: authentication, permission, billing_or_quota, model, request_validation,
server_error, unknown, quota_or_rate_limit, timeout_or_network.
429 alone does not establish whether daily quota or request-rate limits caused failure.
Only structured ErrorInfo reasons are inspected for key/billing failures; freeform
messages, provider bodies, headers, keys and content are never emitted.
Client error codes and persistence states are unchanged.

## Physical iPhone acceptance (owner-confirmed)
The owner confirmed successful live tests against the deployed medi-ai Edge Function:
- Authenticated single-turn request: HTTP 200 and a real Gemini assistant response.
- Multi-turn: one real owned conversation reused, distinct request UUIDs, both turns HTTP 200.
- The second real response correctly recalled ORCHID.
- Caller-scoped chronological read verified exactly four matching persisted rows:
  user -> assistant -> user -> assistant, including matching IDs, roles and content.
- Both tests returned used_health_context=false and health_measurement_count=0.
- The location-neutral emergency-instruction version was deployed before acceptance.
These are user-reported live results, not a new deployment or remote test by this checkpoint.

Trusted instructions require "contact your local emergency services" unless reliable
application-supplied location establishes a country. None is currently supplied.
No country-specific emergency number is hardcoded. This is not a clinical-safety certification.

## Temporary developer controls and remaining scope
Test Medi AI Backend and Test Conversation Memory remain deliberately in the existing
Medi AI placeholder, guarded by __DEV__ and an authenticated session. They run only on
explicit button presses, never on mount. Results are scoped to the signed-in account.
Implementation: src/features/medi-ai/dev-backend-test.tsx and dev-test-protocol.ts;
the screen imports the isolated component. These controls MUST be removed or replaced
during final Medi AI UI work. No final chat UI or new milestone is included here.
Real test conversations may remain remotely for review; no health records were changed.
Safe server diagnostics still emit only upstream status/category, never sensitive content.

## Final verification
Final checks passed: TypeScript, lint, 72/72 tests, actual-entrypoint Deno check,
Expo Doctor 21/21 and zero credential-pattern findings across 108 tracked/unignored files.
.env and Supabase CLI local metadata remain ignored and untracked. The accepted backend contains no health/profile
fetch path, no active OpenAI generation, no seeded health readings or fake AI fallback.
Auth verification, caller RLS, owned-conversation checks and trusted-only assistant
insertion remain intact. Mock provider responses exist only in isolated tests.
Live cross-account negative tests are not claimed by the supplied acceptance report;
local security-boundary tests and SQL review do not replace those checks.
No schema alteration, redeployment, secret management or health-context enablement
is part of this final backend checkpoint.

Official references:
- https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite
- https://ai.google.dev/gemini-api/docs/pricing
- https://ai.google.dev/api/generate-content