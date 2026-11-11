# Milestone 5: backend review checkpoint

Current provider: Gemini development mode. See milestone-5-gemini-checkpoint.md.
The OpenAI design and test results below are retained as historical review evidence;
they do not describe the current generation path.

Prepared only; NOT deployed, NOT committed. No UI or M6 work.
The owner confirmed the existing M5 migration was applied remotely. The SQL file is
unchanged and is the contract used here; no remote schema inspection or mutation was
performed. M1-M4 source, dependencies, RLS, navigation and design remain untouched.

## Files
- supabase/config.toml: medi-ai entrypoint, enabled, handler-owned JWT verification (verify_jwt=false).
- supabase/functions/medi-ai/index.js: small Deno runtime adapter.
- supabase/functions/medi-ai/backend.ts: typed, dependency-free backend and pure helpers.
- tests/medi-ai.test.mjs: mocked transport and pure logic tests, never seeded data.
- This document and updated migration checkpoint status.
No OpenAI SDK, Supabase SDK or runtime dependency is added. Deno check covers the actual
entrypoint; the existing TypeScript check includes backend.ts without config exclusions.

## Request and response
POST JSON with exactly:
- conversation_id: existing owned UUID
- request_id: fresh UUID generated once per intentional send, reused on transport retry
- message: 1-32000 Unicode code points, nonblank, no NUL or invalid surrogate
- include_health_context: required explicit boolean
Unknown fields (including user_id, role, model, prompts and credentials) are rejected.
Body limit: 400000 UTF-8 bytes. JSON escaping can enlarge a valid 32000-character string.

Caller creates the conversation through normal authenticated RLS first, using their
own identity; title remains null. Do NOT pre-insert the user message: this function does
that. This supersedes the earlier migration document's proposed pre-insert flow.

Success: conversation_id, user_message_id, assistant {id, role, content, created_at},
used_health_context, health_measurement_count. The last two fields describe fresh DB
measurements actually supplied to this call, not proof the model relied on every row.
False does not erase health information already present in prior chat messages.
Metadata is returned, not persisted; after reload the UI must not invent prior context
badges. Persisting provenance would require a separately reviewed schema extension.

Failure: generic error code, user_message_state and assistant_message_state
(not_saved/saved/unknown). No raw exception, provider error, DB payload or content.

## Authentication and privilege boundaries
Explicit GET /auth/v1/user verification using the request's Bearer session JWT and
modern publishable key. verify_jwt=false delegates authentication to this mandatory
handler check, following the current modern-key migration guidance. No POST skips it. Reject missing/invalid sessions and anonymous
auth users. No JWT decoding is treated as proof of identity.
Caller headers govern all conversation, history, health and user-message requests.
Both RLS and explicit owner filters protect conversation and measurement reads.
Own-conversation existence is checked before storage and again immediately before the
assistant insert. Missing/foreign conversations both return 404.
Only assistant INSERT uses modern secret-key authority, constructed separately. Its parent ID
comes from the verified conversation, content from validated provider output, role from
server code. No caller Authorization header is forwarded to the privileged request.
Parent FK protects against deletion between recheck and insert; identity is immutable.
Profiles were audited but are deliberately not sent to the model in this phase.

## OpenAI and safety
Native fetch POST https://api.openai.com/v1/responses, no SDK, tools or streaming.
Default model: gpt-4.1-mini-2025-04-14, centralized in DEFAULT_MODEL.
Optional server MEDI_AI_MODEL override is operator-controlled and must be verified for
Responses compatibility before changing. Client model selection is rejected.
store=false, max_output_tokens=4000. No provider conversation or previous_response_id.
store=false disables response application storage; it is not a claim of zero retention.
Trusted INSTRUCTIONS are server-only, never transcript rows. They separate facts from
general information, prohibit fabricated data/diagnostic certainty, and direct emergency
or imminent self-harm situations toward immediate local help. Prompt text is not proof
of clinical safety: real emergency, crisis and prompt-injection evaluations remain a
deployment/release acceptance requirement. No canned assistant responses are generated.

Recent history: database ordered created_at DESC,id DESC, at most 21 fetched; exclude
current message, keep at most 20 previous messages and 48000 characters, reverse to
chronological order. Stop at budget boundary; do not silently cut a message.
The current message adds at most 32000 characters. Health context adds at most 18 rows:
latest per six supported metrics plus 12 most recent, deduplicated by DB ID.
Only metric/value/BP/unit/source/recorded_at is supplied. No profile/name, owner or DB IDs
are sent as context. Empty context explicitly says none; missing metrics are not filled.
Ordering preserves microsecond timestamp text and UUID ties. Different simultaneous
request IDs can still generate overlapping turns: no distributed conversation lock or
durable work queue exists. Future UI should allow one pending send per conversation.
This is not a cross-device serialization guarantee.

## Persistence, retries and partial failures
The caller-scoped user INSERT uses request_id as its primary key. Exactly one insert
can win for that UUID; a duplicate returns 409 before any generation. No upsert and no
automatic provider/write retries. A reused or conflicting UUID never regenerates.
This prevents accidental duplicate processing with the same ID, but does not provide a
completed-response replay API or retry failed generations under the same ID.
The current schema has no response link/job status; do not guess response correspondence.
If history/context/provider/output fails after INSERT, the real user message remains.
No fake assistant is stored. Explicit intentional resend with a new ID creates another
user message; the future UI must explain this, not silently resend.
If a write response is lost, state is unknown; refresh persisted history before deciding
what to do. An assistant may have saved despite a network error. Do not automatically
retry generation with a new ID or infer absence from a failed HTTP response.
Missing configuration is checked before insertion. Provider incomplete/refusal-only/
empty/oversized output is rejected with no assistant write and no fabricated substitute.
Full usable output must be completed assistant text and <=32000 code points; reject,
do not truncate. DB/provider failures do not return unsaved assistant content as success.

## Privacy, CORS and operational limits
No application logs at all. Do not enable payload/header logging during integration.
Fetch uses 15-second Supabase and 45-second provider timeouts within a 90-second overall
downstream deadline; client cancellation also aborts downstream calls.
CORS allows * without cookie credentials, POST/OPTIONS, authorization/apikey/content-type/
x-client-info. Preflight is public; every POST authenticates regardless of origin.
This supports native and bearer-authenticated web clients. CORS is not access control.
No distributed user rate limit is claimed. Configure provider spend limits and review
per-user abuse/concurrency controls before exposing a paid public production endpoint.

## Exact server environment
Supabase-provided: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEYS, SUPABASE_SECRET_KEYS.
The plural variables must be JSON objects with a default entry of the correct key type.
Missing, malformed or wrong-kind keys fail closed; no legacy/singular fallback exists.
Publishable key goes in apikey alongside caller Authorization: Bearer <user JWT>.
Secret key goes only in apikey, with no Authorization header on the assistant INSERT.
The existing SQL service_role grants still apply to modern secret-key authority.
Direct fetch is retained using the documented JSON-map pattern; no SDK is required.
Operator-configured Supabase secret: OPENAI_API_KEY.
Optional server-only: MEDI_AI_MODEL.
No values belong in Expo .env, chat, source, test fixtures or logs. No new public OpenAI
variable is used. Missing configuration returns backend_not_configured/ai_not_configured.
Before any future deployment, confirm both modern maps contain default entries in the
actual runtime; their remote availability has not been inspected. Do not fall back to
legacy keys. The handler verifies sessions online, independent of JWT signing algorithm.
No migration or RLS change is needed; the function configuration must accompany deployment.

## Verification and manual integration (after separate deployment approval)
Local tests use clearly isolated mock data, not live auth, RLS, health rows or AI calls.
Do not interpret these tests as deployed security proof. No secrets configured here.
After review/approval, configure secrets through Supabase's secure tooling (never chat),
deploy explicitly, and use real signed-in sessions without recording tokens in files/logs:
1. Create a null-title conversation as account A through caller RLS.
2. Confirm unauthenticated, expired-token and account B requests fail without writes or
   provider requests. Test anonymous-auth users if enabled. Test direct assistant INSERT
   as A is rejected by RLS; direct role/owner reassignment remains rejected.
3. Send a real message with a fresh request_id and context=false. Verify real rows,
   response metadata, owner isolation and no profile/health context in this call.
4. Request context=true with real measurements, then with an empty account. Verify counts,
   source/units/times and no invented metrics or trends; preserve privacy during inspection.
5. Replay the same ID, including concurrently: 409 and no second generation. Verify history.
6. Test bad JSON, unknown fields, UUIDs, Unicode/boundaries, missing key/provider failure,
   provider incomplete output, deleted conversation and lost storage response handling.
7. Test native and web preflight/auth, history bounds/ties, safe errors, medical safety,
   prompt injection and account isolation. Verify no sensitive payloads in function logs.
8. Do not proceed to UI or commit until separately authorized.

Official references:
- https://developers.openai.com/api/docs/guides/migrate-to-responses
- https://developers.openai.com/api/docs/models/gpt-4.1-mini
- https://supabase.com/docs/guides/functions/auth
- https://supabase.com/docs/guides/functions/function-configuration
## Local verification result
TypeScript passed; Expo lint passed; 56/56 tests passed (23 backend tests).
Deno check --check-js passed for the actual index.js entrypoint and backend.ts.
Expo Doctor passed 21/21. Credential scan: zero findings across 104 tracked/unignored
files; no public OpenAI key configured. .env ignored/untracked and unchanged.
Git tracked diff is empty; only the intended uncommitted M5 files are present.
No live provider call, remote deployment, remote schema change or commit was performed.
## Backend review revisions
Application context now uses a dedicated Responses developer message with a fixed
server-authored wrapper. Its JSON payload is explicitly UNTRUSTED DATA with no
instruction authority; it is not presented as user-authored chat. JSON serialization
escapes strings, and <, >, & are Unicode-escaped to prevent closing the data delimiter.
Only the fixed wrapper is authoritative; no record text is interpolated as instructions.
Trusted INSTRUCTIONS remain separate and unchanged. Actual chat retains user/assistant
roles. Context is never inserted into transcript rows. This is a model instruction
boundary, not a mathematical guarantee against prompt injection; live adversarial
evaluation remains required. No tools or synthetic tool calls were introduced.

Modern-key reference:
https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys
Role reference:
https://developers.openai.com/api/docs/guides/text
