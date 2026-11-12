// Shared PGlite setup for the M7 SQL checks: minimal auth/storage schemas plus the real migrations.
import { readFileSync } from 'node:fs';
export const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222';
export const SA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', SB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
export const migration = name => readFileSync(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8').replace(/^﻿/, '');
export async function baseSchema(pg) {
  await pg.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create schema storage;create schema extensions;
create table auth.users(id uuid primary key, email text);create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('session_id',current_setting('request.jwt.claim.session_id',true),'is_anonymous',nullif(current_setting('request.jwt.claim.is_anonymous',true),''))$$;
grant usage on schema auth,storage to anon,authenticated;grant execute on function auth.uid(),auth.jwt() to anon,authenticated;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,metadata jsonb,unique(bucket_id,name));
alter table storage.buckets enable row level security;alter table storage.objects enable row level security;
insert into auth.users values('${A}'),('${B}');insert into auth.sessions(id,user_id) values('${SA}','${A}'),('${SB}','${B}');`);
  await pg.exec(migration('20261003000200_community_vault_appointments.sql'));
  await pg.exec(migration('20261112000100_medi_ai_daily_caps.sql'));
}
