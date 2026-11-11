# Milestone 5 migration checkpoint

Status: owner confirmed remote application. Migration is included unchanged in the M5 backend checkpoint. Current accepted provider and live results are recorded in milestone-5-gemini-checkpoint.md. The original design below is historical. Backend review now documented in milestone-5-backend-checkpoint.md; its function-owned user-message insert supersedes the proposed pre-insert flow below.

## Existing architecture audit
M4 checkpoint: e82fb66. Existing authenticated Supabase client uses persisted sessions,
native AsyncStorage, and public client configuration only. Auth restoration validates
the user and fails closed. Profiles and health measurements have ownership policies,
forced RLS, server timestamps and immutable identity. Health data stays in its existing
source table. SDK 57, five-tab native/web navigation, design tokens, Home dashboard,
and the disconnected Medi AI placeholder remain unchanged. Existing Node tests cover
auth/profile/health validation and dashboard derivation; they do not execute database RLS.

## Schema and limits
ai_conversations: id UUID primary key default gen_random_uuid(); user_id UUID not null
references auth.users(id) ON DELETE CASCADE; title nullable text; created_at and
updated_at non-null timestamptz managed by triggers.
Title: null or 1-160 characters with at least one non-whitespace character.
No generated or default fabricated title.

ai_messages: id UUID primary key default gen_random_uuid(); conversation_id UUID not
null references ai_conversations(id) ON DELETE CASCADE; role non-null text limited to
user/assistant; content non-null text; created_at non-null server timestamptz.
Content: 1-32000 characters, including at least one non-whitespace character.
These are storage/input limits, not model token budgets or medical interpretation.
Text is preserved verbatim. No system/developer role, sample messages, keys, prompts,
health snapshots, model/provider metadata or speculative status fields are stored.
Chat text itself may contain sensitive information.

## Access and invariants
Both tables ENABLE and FORCE RLS. PUBLIC and anon receive no table privileges.
Authenticated users have conversation SELECT/INSERT/UPDATE/DELETE, each restricted
to their own auth.uid(). Conversation id and user_id cannot be reassigned.
Client timestamps are overwritten on insertion; created_at is preserved on update
and updated_at is assigned on the server. A user can rename their own conversation.

Authenticated message SELECT requires an owned parent. INSERT additionally requires
role=user. There is no authenticated UPDATE/DELETE grant or policy for messages.
A trigger rejects every message UPDATE, protecting id, parent, role, content and time.
Deleting a conversation intentionally deletes its entire transcript through the FK.
Deleting an auth user deletes their conversations and messages.

An AFTER INSERT invoker trigger updates the parent activity timestamp, subject to the
same parent RLS and UPDATE privilege. All trigger functions pin an empty search_path
and reference qualified tables; direct function execution grants are revoked.
No SECURITY DEFINER functions are introduced.

The trusted service_role receives only SELECT/UPDATE on conversations and SELECT/INSERT
on messages. It can insert assistant messages; the mobile authenticated role cannot.
The service role bypasses RLS even when FORCE is enabled, so ownership verification in
the future Edge Function is mandatory. This migration does not implement that function.
Administrative database roles remain trusted; RLS is not a restriction on superusers.

## Ordering
Indexes: (user_id, updated_at DESC, id DESC) for conversation lists and
(conversation_id, created_at, id) for chronological message pagination.
Primary keys provide the other indexes. UUID is a deterministic timestamp tie-breaker,
not a causal sequence. Future request orchestration must serialize conflicting turns
and decide idempotency/retry handling before implementation; timestamps alone do not
solve concurrent generation. No premature status, provider or context metadata is added.

## Future Edge flow (documentation only)
1. App persists a user message through its authenticated client, then calls the Edge
   Function with its bearer session and the conversation/message identifiers.
2. Edge verifies the authenticated user. A caller-scoped Supabase client loads the
   owned conversation and checks that the referenced user message belongs to it.
   Never trust client-supplied roles, history, user_id or an ownership assertion.
3. If appropriate and authorized, fetch only necessary profile/health context from
   the real source tables through caller-scoped RLS. Do not duplicate raw health rows
   in the transcript or trust request-provided measurements as database facts.
4. Construct trusted instructions on the server. Treat all transcript/context text
   as untrusted data. Apply token budgets, request limits, medical safety, privacy,
   retry/concurrency and error-handling requirements in the future implementation.
5. Call OpenAI with a key stored ONLY as a server-side Supabase secret.
   NEVER configure EXPO_PUBLIC_OPENAI_API_KEY or bundle a service-role key.
6. After ownership verification, use a separate trusted server client to insert the
   real assistant response into that verified conversation. Never copy the caller's
   Authorization header into the privileged client. Its only elevated write should
   be the verified assistant insert or optional title update, not arbitrary client input.
7. Return the persisted response. Provider/storage failures must not pretend success.
   No fabricated client responses or titles. A deleted conversation must fail safely.

Future Medi AI may explain general concepts/terminology, summarize real recorded data,
describe supported trends and help prepare questions for healthcare professionals.
It must not claim to be a doctor or guarantee diagnoses. Emergency/crisis handling
requires explicit Edge behavior and acceptance tests before release, not canned
client responses at this checkpoint.

## Verification and remaining database checks
Run typecheck, lint, all existing tests and Expo Doctor. Existing app source and
dependencies must remain untouched; .env remains ignored/untracked.
Static SQL review is not proof of deployed RLS. After user-approved manual application,
test with two authenticated accounts and an anonymous client: own CRUD, denied
cross-account reads/writes, rejected assistant/system/developer inserts, denied message
updates/deletes, immutable conversation identity, server timestamps, content/title
boundaries, parent activity updates and both deletion cascades. Verify trusted assistant
insertion separately in a secure server environment. Do not add secrets or infrastructure
for this checkpoint. No remote application, Edge Function, SDK install, UI work or commit.