begin;

create table public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint ai_conversations_title_check check (
    title is null or (
      char_length(title) between 1 and 160
      and title ~ '[^[:space:]]'
    )
  )
);

create table public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null
    references public.ai_conversations(id) on delete cascade,
  role text not null,
  content text not null,
  created_at timestamptz not null default clock_timestamp(),
  constraint ai_messages_role_check check (role in ('user', 'assistant')),
  constraint ai_messages_content_check check (
    char_length(content) between 1 and 32000
    and content ~ '[^[:space:]]'
  )
);

-- These are storage limits in characters, not token limits.
-- Preserve submitted text verbatim; reject blank content instead of trimming it.
comment on column public.ai_conversations.title is
  'Optional title: 1-160 characters, non-whitespace; null until explicitly titled.';
comment on column public.ai_messages.content is
  'Verbatim non-whitespace text, 1-32000 characters; no seeded responses.';
comment on table public.ai_messages is
  'Append-only transcript. Clients insert user messages only; trusted server inserts assistant messages.';

create function public.guard_ai_conversation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if TG_OP = 'UPDATE' then
    if new.id is distinct from old.id
       or new.user_id is distinct from old.user_id then
      raise exception 'Conversation identity and ownership are immutable';
    end if;
    new.created_at := old.created_at;
  else
    new.created_at := clock_timestamp();
  end if;
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

create function public.guard_ai_message()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if TG_OP = 'UPDATE' then
    raise exception 'AI messages are append-only';
  end if;
  new.created_at := clock_timestamp();
  return new;
end;
$$;

-- Invoker privileges and parent RLS still apply. No SECURITY DEFINER bypass.
create function public.touch_ai_conversation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.ai_conversations
  set updated_at = clock_timestamp()
  where id = new.conversation_id;
  if not found then
    raise exception 'Message requires an accessible conversation';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_ai_conversation()
  from public, anon, authenticated, service_role;
revoke all on function public.guard_ai_message()
  from public, anon, authenticated, service_role;
revoke all on function public.touch_ai_conversation()
  from public, anon, authenticated, service_role;

create trigger guard_ai_conversation
before insert or update on public.ai_conversations
for each row execute function public.guard_ai_conversation();

create trigger guard_ai_message
before insert or update on public.ai_messages
for each row execute function public.guard_ai_message();

create trigger touch_ai_conversation
after insert on public.ai_messages
for each row execute function public.touch_ai_conversation();

-- UUID breaks timestamp ties deterministically; it does not imply causal order.
create index ai_conversations_user_recent_idx
  on public.ai_conversations (user_id, updated_at desc, id desc);
create index ai_messages_conversation_chronological_idx
  on public.ai_messages (conversation_id, created_at, id);

alter table public.ai_conversations enable row level security;
alter table public.ai_conversations force row level security;
alter table public.ai_messages enable row level security;
alter table public.ai_messages force row level security;

-- Reset inherited/default grants before granting the required operations.
revoke all on table public.ai_conversations, public.ai_messages
  from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.ai_conversations to authenticated;
grant select, insert on public.ai_messages to authenticated;
-- Trusted server needs history, assistant insertion, and parent timestamp/title update.
-- service_role bypasses RLS: future Edge code MUST verify caller ownership first.
grant select, update on public.ai_conversations to service_role;
grant select, insert on public.ai_messages to service_role;

create policy ai_conversations_select_own
on public.ai_conversations for select to authenticated
using (user_id = (select auth.uid()));

create policy ai_conversations_insert_own
on public.ai_conversations for insert to authenticated
with check (user_id = (select auth.uid()));

create policy ai_conversations_update_own
on public.ai_conversations for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy ai_conversations_delete_own
on public.ai_conversations for delete to authenticated
using (user_id = (select auth.uid()));

create policy ai_messages_select_own
on public.ai_messages for select to authenticated
using (
  exists (
    select 1 from public.ai_conversations as conversation
    where conversation.id = ai_messages.conversation_id
      and conversation.user_id = (select auth.uid())
  )
);

create policy ai_messages_insert_user_own
on public.ai_messages for insert to authenticated
with check (
  role = 'user'
  and exists (
    select 1 from public.ai_conversations as conversation
    where conversation.id = ai_messages.conversation_id
      and conversation.user_id = (select auth.uid())
  )
);

-- No message UPDATE/DELETE policies or grants. Deleting an owned conversation
-- deliberately cascades its transcript; deleting an auth user cascades both.
commit;