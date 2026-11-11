// PostgreSQL engine checks in memory. Minimal Auth/Storage schemas model policy inputs;
// this does NOT test hosted Storage HTTP, file bytes or Supabase Auth itself.
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '../.expo/whoop-sql-check/node_modules/@electric-sql/pglite/dist/index.js';
import {pgcrypto} from '../.expo/whoop-sql-check/node_modules/@electric-sql/pglite/dist/contrib/pgcrypto.js';
const db=new PGlite({extensions:{pgcrypto}});
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',SA='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',SB='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',D='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;create schema extensions;
create table auth.users(id uuid primary key);create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('session_id',current_setting('request.jwt.claim.session_id',true),'is_anonymous',nullif(current_setting('request.jwt.claim.is_anonymous',true),''))$$;
grant usage on schema auth,storage to anon,authenticated;grant execute on function auth.uid(),auth.jwt() to anon,authenticated;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,metadata jsonb,unique(bucket_id,name));
alter table storage.buckets enable row level security;grant select,update,delete on storage.buckets to authenticated;alter table storage.objects enable row level security;grant select,insert,update,delete on storage.objects to anon,authenticated;
insert into auth.users values('${A}'),('${B}');insert into auth.sessions(id,user_id) values('${SA}','${A}'),('${SB}','${B}');`);
await db.exec(readFileSync(new URL('../supabase/migrations/20261003000200_community_vault_appointments.sql',import.meta.url),'utf8').replace(/^\uFEFF/,''));
// Test-only fixture models a bucket provisioned via Dashboard/API, never production SQL.
await db.exec("insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('medical-vault','medical-vault',false,10485760,array['application/pdf','image/jpeg','image/png'])");
after(()=>db.close());
async function as(user,fn,sid=user===A?SA:SB){await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.session_id',$2,false)",[user,sid]);await db.exec('set role authenticated');try{return await fn();}finally{await db.exec('reset role');}}
async function pin(action,value='739281',replacement=''){return (await db.query('select public.vault_pin($1,$2,$3) as result',[action,value,replacement])).rows[0].result;}
async function count(sql,args=[]){return (await db.query(sql,args)).rows.length;}
test('SQL: new tables force RLS; private bucket restricts types and 10 MB',async()=>{const r=await db.query("select relrowsecurity,relforcerowsecurity from pg_class where relname in ('appointments','medical_documents','vault_pins','vault_sessions')");assert.equal(r.rows.length,4);assert.ok(r.rows.every(r=>r.relrowsecurity&&r.relforcerowsecurity));const b=(await db.query('select * from storage.buckets')).rows[0];assert.equal(b.public,false);assert.equal(Number(b.file_size_limit),10485760);assert.deepEqual(b.allowed_mime_types,['application/pdf','image/jpeg','image/png']);});
test('SQL: anonymous cannot use new tables or PIN RPC',async()=>{await db.exec('set role anon');try{await assert.rejects(db.query('select * from public.appointments'));await assert.rejects(db.query('select * from public.medical_documents'));await assert.rejects(db.query('select public.vault_pin(\'unlock\',\'739281\')'));}finally{await db.exec('reset role');}});
test('SQL: appointments own CRUD and cross-user denial',async()=>{await as(A,async()=>{await db.query("insert into public.appointments(id,user_id,provider,starts_at) values($1,$2,'Isolated policy fixture','2030-01-01')",[D,A]);await assert.rejects(db.query("insert into public.appointments(user_id,provider,starts_at) values($1,'Other user','2030-01-01')",[B]));});await as(B,async()=>{assert.equal(await count('select * from public.appointments'),0);assert.equal((await db.query("update public.appointments set provider='Changed' where id=$1 returning id",[D])).rows.length,0);assert.equal((await db.query('delete from public.appointments where id=$1 returning id',[D])).rows.length,0);});await as(A,async()=>{await db.query("update public.appointments set status='completed' where id=$1",[D]);assert.equal((await db.query('select status from public.appointments')).rows[0].status,'completed');await assert.rejects(db.query('update public.appointments set user_id=$1',[B]));});});
test('SQL: PIN setup stores bcrypt, never plaintext; verifier inaccessible',async()=>{await as(A,async()=>{assert.equal(await pin('setup'),'unlocked');await assert.rejects(db.query('select * from mediloop_private.vault_pins'));});const v=(await db.query('select verifier from mediloop_private.vault_pins')).rows[0].verifier;assert.notEqual(v,'739281');assert.match(v,/^\$2[aby]\$12\$/);});
test('SQL: null inputs cannot bypass PIN verification',async()=>{await as(A,async()=>{assert.equal(await pin('unlock',null),'invalid');assert.equal(await pin(null,null),'invalid');assert.equal(await pin('change','739281',null),'invalid');});});
test('SQL: wrong PIN rejected and five guesses commit account throttle',async()=>{await as(A,async()=>{await pin('lock');for(let i=0;i<5;i++)assert.equal(await pin('unlock','000000'),'incorrect');assert.equal(await pin('unlock'),'throttled');assert.equal((await db.query('select public.vault_is_unlocked() as v')).rows[0].v,false);});await db.exec("update mediloop_private.vault_pins set blocked_until=now()-interval '1 second'");await as(A,async()=>assert.equal(await pin('unlock'),'unlocked'));});
test('SQL: metadata and storage own insert/read, path spoof denied',async()=>{await as(A,async()=>{await db.query("insert into public.medical_documents(id,user_id,title,category,mime_type,size_bytes,object_path) values($1,$2,'Policy test','Other','application/pdf',5,$3)",[D,A,`${A}/${D}/original.pdf`]);await db.query("insert into storage.objects(bucket_id,name) values('medical-vault',$1)",[`${A}/${D}/original.pdf`]);assert.equal(await count('select * from public.medical_documents'),1);assert.equal(await count('select * from storage.objects'),1);await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values('medical-vault',$1)",[`${B}/${D}/original.pdf`]));});});
test('SQL: another unlocked account cannot read/change/delete files or metadata',async()=>{await as(B,async()=>{await pin('setup');assert.equal(await count('select * from public.medical_documents'),0);assert.equal(await count('select * from storage.objects'),0);assert.equal((await db.query('delete from storage.objects returning id')).rows.length,0);await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values('medical-vault',$1)",[`${A}/${D}/original.pdf`]));});});
test('SQL: permissive unrelated Storage policies cannot bypass restrictive fence',async()=>{await db.exec('create policy unrelated_allow on storage.objects for all to authenticated using(true) with check(true)');await as(B,async()=>{assert.equal(await count("select * from storage.objects where bucket_id='medical-vault'"),0);await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values('medical-vault','bad/path')"));});await db.exec('drop policy unrelated_allow on storage.objects');});
test('SQL: broad policies cannot replace files or make medical bucket public',async()=>{
 await db.exec('create policy broad_bucket on storage.buckets for all to authenticated using(true) with check(true); create policy broad_object on storage.objects for all to authenticated using(true) with check(true)');
 await as(A,async()=>{
  assert.equal((await db.query("update storage.buckets set public=true where id='medical-vault' returning id")).rows.length,0);
  assert.equal((await db.query("delete from storage.buckets where id='medical-vault' returning id")).rows.length,0);
  assert.equal((await db.query("update storage.objects set metadata='{}'::jsonb where bucket_id='medical-vault' returning id")).rows.length,0);
 });
 await db.exec('drop policy broad_bucket on storage.buckets;drop policy broad_object on storage.objects');
});
test('SQL: locked and expired sessions cannot access owned documents',async()=>{await as(A,async()=>{await pin('lock');assert.equal(await count('select * from public.medical_documents'),0);assert.equal(await count('select * from storage.objects'),0);await pin('unlock');});await db.exec("update mediloop_private.vault_sessions set expires_at=now()-interval '1 second'");await as(A,async()=>assert.equal(await count('select * from public.medical_documents'),0));});
test('SQL: direct delete schedules cleanup and retains canonical ownership after confirmed removal',async()=>{await as(A,async()=>{
 await pin('unlock');await db.query('delete from public.medical_documents where id=$1',[D]);
 assert.equal((await db.query('select upload_status from public.medical_documents where id=$1',[D])).rows[0].upload_status,'deleting');
 assert.equal((await db.query("select public.vault_document_transition($1,'confirm_deleted') as s",[D])).rows[0].s,'deleting');
 await db.query('delete from storage.objects where name=$1',[A+'/'+D+'/original.pdf']);
 assert.equal((await db.query("select public.vault_document_transition($1,'confirm_deleted') as s",[D])).rows[0].s,'deleted');
 assert.equal(await count("select * from public.medical_documents where upload_status<>'deleted'"),0);
 assert.equal(await count('select * from public.medical_documents where id=$1',[D]),1);
});});
test('SQL: recovery requires freshly authenticated session, not refreshed token',async()=>{await db.exec("update auth.sessions set created_at=now()-interval '1 day'");await as(A,async()=>assert.equal(await pin('recover','876543'),'reauthenticate'));await db.query('update auth.sessions set created_at=now() where id=$1',[SA]);await as(A,async()=>{assert.equal(await pin('recover','876543'),'unlocked');await pin('lock');assert.equal(await pin('unlock','739281'),'incorrect');assert.equal(await pin('unlock','876543'),'unlocked');});});
test('SQL: change PIN requires current proof and revokes earlier grants',async()=>{await as(A,async()=>{assert.equal(await pin('change','000000','654321'),'incorrect');assert.equal(await pin('change','876543','654321'),'unlocked');assert.equal(await pin('unlock','876543'),'incorrect');assert.equal(await pin('unlock','654321'),'unlocked');});});
test('SQL: revoked Auth session cannot unlock or retain access',async()=>{await db.query('delete from auth.sessions where id=$1',[SA]);await as(A,async()=>{assert.equal((await db.query('select public.vault_is_unlocked() as v')).rows[0].v,false);assert.equal(await pin('unlock','654321'),'unauthenticated');});});

test('ADVERSARIAL: new restrictive Storage policy must not break unrelated anonymous buckets',async()=>{
 await db.exec("insert into storage.buckets(id,name,public) values('other-public','other-public',true); insert into storage.objects(bucket_id,name) values('other-public','public-file'); create policy other_public_read on storage.objects for select to anon using(bucket_id='other-public');");
 await db.query("select set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claim.session_id','',false)");await db.exec('set role anon');
 try{assert.equal(await count("select * from storage.objects where bucket_id='other-public'"),1);}finally{await db.exec('reset role');}
});

// Dedicated retained fixture for adversarial known-path attacks.
const X='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const xp=`${A}/${X}/original.pdf`;
test('ADVERSARIAL: known UUID/path does not allow B to access, overwrite or reference A data',async()=>{
 await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[SA,A]);
 await as(A,async()=>{await pin('unlock','654321');await db.query("insert into public.medical_documents(id,user_id,title,category,mime_type,size_bytes,object_path) values($1,$2,'Isolated fixture','Other','application/pdf',5,$3)",[X,A,xp]);await db.query("insert into storage.objects(bucket_id,name) values('medical-vault',$1)",[xp]);});
 await as(B,async()=>{
  await pin('unlock');
  assert.equal(await count('select * from public.medical_documents where id=$1',[X]),0);
  assert.equal(await count('select * from storage.objects where name=$1',[xp]),0);
  for(const sql of ["update storage.objects set metadata='{}' where name=$1 returning id",'delete from storage.objects where name=$1 returning id','delete from public.medical_documents where object_path=$1 returning id',"update public.medical_documents set title='Changed' where object_path=$1 returning id"])assert.equal(await count(sql,[xp]),0);
  await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values('medical-vault',$1) on conflict(bucket_id,name) do update set metadata='{}'",[xp]));
  await assert.rejects(db.query("insert into public.medical_documents(id,user_id,title,category,mime_type,size_bytes,object_path) values(gen_random_uuid(),$1,'Spoof','Other','application/pdf',5,$2)",[B,xp]));
  await assert.rejects(db.query("insert into public.medical_documents(id,user_id,title,category,mime_type,size_bytes,object_path) values(gen_random_uuid(),$1,'Spoof','Other','application/pdf',5,$2)",[A,xp]));
 });
});
test('ADVERSARIAL: ownership, paths, immutable timestamps and constrained input cannot be changed',async()=>{
 await as(A,async()=>{
  for(const column of ['user_id','id','object_path','mime_type','size_bytes','created_at','updated_at'])await assert.rejects(db.query(`update public.medical_documents set ${column}=${column} where id=$1`,[X]));
  for(const column of ['user_id','id','created_at','updated_at'])await assert.rejects(db.query(`update public.appointments set ${column}=${column} where id=$1`,[D]));
  await assert.rejects(db.query("update public.appointments set status='booked' where id=$1",[D]));
  await assert.rejects(db.query("update public.appointments set starts_at='infinity' where id=$1",[D]));
  await assert.rejects(db.query("update public.medical_documents set category='invalid' where id=$1",[X]));
  for(const [mime,size] of [['text/html',5],['application/pdf',0],['application/pdf',10485761]])await assert.rejects(db.query("insert into public.medical_documents(id,user_id,title,category,mime_type,size_bytes,object_path) values(gen_random_uuid(),$1,'Invalid','Other',$2,$3,'invalid')",[A,mime,size]));
  await db.query("update public.medical_documents set title='Updated fixture' where id=$1",[X]);
  assert.equal((await db.query('select updated_at>=created_at as valid from public.medical_documents where id=$1',[X])).rows[0].valid,true);
 });
});
test('ADVERSARIAL: clients cannot read verifiers, reset counters or forge unlock state',async()=>{
 await as(B,async()=>{for(const sql of ['select * from mediloop_private.vault_pins','select * from mediloop_private.vault_sessions','update mediloop_private.vault_pins set failures=0','delete from mediloop_private.vault_sessions',`insert into mediloop_private.vault_sessions values('${A}','${SA}',now()+interval '1 day')`])await assert.rejects(db.query(sql));});
 await as(B,async()=>assert.equal(await pin('recover'),'unauthenticated'),SA);
 await assert.rejects(db.query("update mediloop_private.vault_pins set verifier='plaintext' where user_id=$1",[B]));
 await as(B,async()=>{await db.exec('begin read only');try{await assert.rejects(db.query("select public.vault_pin('unlock','000000')"));}finally{await db.exec('rollback');}});
});
test('ADVERSARIAL: public RPC ACLs and every function search_path/definer setting are explicit',async()=>{
 for(const fn of ['public.vault_pin(text,text,text)','public.vault_status()','public.vault_is_unlocked()','public.vault_document_transition(uuid,text)','public.vault_cleanup_candidates()']){
  const r=(await db.query("select has_function_privilege('anon',$1,'EXECUTE') as anon,has_function_privilege('authenticated',$1,'EXECUTE') as member",[fn])).rows[0];assert.equal(r.anon,false);assert.equal(r.member,true);
 }
 for(const fn of ['mediloop_private.touch_updated()','mediloop_private.document_delete_guard()'])assert.equal((await db.query("select has_function_privilege('authenticated',$1,'EXECUTE') as allowed",[fn])).rows[0].allowed,false);
 const rows=(await db.query("select proname,prosecdef,proconfig from pg_proc where oid in ('public.vault_pin(text,text,text)'::regprocedure,'public.vault_status()'::regprocedure,'public.vault_is_unlocked()'::regprocedure,'public.vault_document_transition(uuid,text)'::regprocedure,'public.vault_cleanup_candidates()'::regprocedure,'mediloop_private.touch_updated()'::regprocedure,'mediloop_private.document_delete_guard()'::regprocedure)")).rows;
 assert.equal(rows.length,7);for(const r of rows){assert.ok(r.proconfig.some(x=>x==='search_path=""'));assert.equal(r.prosecdef,r.proname!=='touch_updated');}
});
test('ADVERSARIAL: broad public Storage grants do not expose Vault to unauthenticated callers',async()=>{
 await db.exec('create policy malicious_public_allow on storage.objects for all to public using(true) with check(true)');
 await db.query("select set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claim.session_id','',false)");await db.exec('set role anon');
 try{
  for(const sql of ['select * from public.appointments','select * from public.medical_documents','select * from mediloop_private.vault_pins','select * from mediloop_private.vault_sessions','select public.vault_status()','select public.vault_is_unlocked()'])await assert.rejects(db.query(sql));
  for(const sql of ['select * from storage.objects where name=$1','delete from storage.objects where name=$1 returning id',"update storage.objects set metadata='{}' where name=$1 returning id"])assert.equal(await count(sql,[xp]),0);
  await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values('medical-vault',$1)",[xp]));
 }finally{await db.exec('reset role;drop policy malicious_public_allow on storage.objects');}
});
test('ADVERSARIAL: Supabase anonymous-auth accounts cannot use new private resources',async()=>{
 await db.query("select set_config('request.jwt.claim.is_anonymous','true',false)");
 try{await as(A,async()=>{assert.equal(await pin('unlock','654321'),'unauthenticated');assert.equal(await count('select * from public.appointments'),0);assert.equal(await count('select * from public.medical_documents'),0);assert.equal(await count("select * from storage.objects where bucket_id='medical-vault'"),0);await assert.rejects(db.query("insert into public.appointments(user_id,provider,starts_at) values($1,'Denied','2030-01-01')",[A]));});}finally{await db.query("select set_config('request.jwt.claim.is_anonymous','false',false)");}
});
test('ADVERSARIAL: rerunning migration fails atomically rather than reusing existing namespace',async()=>{
 await assert.rejects(db.exec(readFileSync(new URL('../supabase/migrations/20261003000200_community_vault_appointments.sql',import.meta.url),'utf8').replace(/^\uFEFF/,'')));
 await db.exec('rollback');assert.equal(await count('select * from public.medical_documents where id=$1',[X]),1);
});
test('BLOCKER: deleting metadata during an authorized in-flight upload must not leave an orphan',async()=>{
 const id='ffffffff-ffff-4fff-8fff-ffffffffffff',path=`${B}/${id}/original.pdf`;
 await as(B,async()=>{
  await pin('unlock');await db.query("insert into public.medical_documents(id,user_id,title,category,mime_type,size_bytes,object_path) values($1,$2,'Race fixture','Other','application/pdf',5,$3)",[id,B,path]);
  // Model Storage canUpload's permission transaction, which is rolled back before uploading bytes.
  await db.exec('begin');await db.query("insert into storage.objects(bucket_id,name) values('medical-vault',$1)",[path]);await db.exec('rollback');
  await db.query('delete from public.medical_documents where id=$1',[id]);
 });
 // Model Storage completeUpload's privileged insert after the upload was already authorized.
 await db.query("insert into storage.objects(bucket_id,name) values('medical-vault',$1)",[path]);
 const orphans=await count("select o.id from storage.objects o where o.name=$1 and not exists(select 1 from public.medical_documents d where d.object_path=o.name)",[path]);
 assert.equal(orphans,0,'In-flight upload completed after metadata deletion: orphaned private medical file');
});

async function lifecycle(id,action){return (await db.query('select public.vault_document_transition($1,$2) as state',[id,action])).rows[0].state;}
test('LIFECYCLE: original late upload remains owned, discoverable and safely removable',async()=>{
 const id='ffffffff-ffff-4fff-8fff-ffffffffffff',path=B+'/'+id+'/original.pdf';
 await as(B,async()=>{
  assert.equal(await lifecycle(id,'finalize'),'deleting');
  assert.ok((await db.query('select * from public.vault_cleanup_candidates()')).rows.some(d=>d.id===id));
  assert.equal(await lifecycle(id,'confirm_deleted'),'deleting');
  await db.query('delete from storage.objects where name=$1',[path]);
  assert.equal(await lifecycle(id,'confirm_deleted'),'deleted');
  assert.equal(await lifecycle(id,'confirm_deleted'),'deleted');
  const d=(await db.query('select title,document_date,upload_status from public.medical_documents where id=$1',[id])).rows[0];
  assert.deepEqual(d,{title:'Deleted document',document_date:null,upload_status:'deleted'});
  await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values('medical-vault',$1)",[path]));
 });
 // A second already-authorized request may finish even AFTER deletion confirmation.
 await db.query("insert into storage.objects(bucket_id,name) values('medical-vault',$1)",[path]);
 await as(B,async()=>{
  assert.ok((await db.query('select * from public.vault_cleanup_candidates()')).rows.some(d=>d.id===id));
  assert.equal(await lifecycle(id,'finalize'),'deleted');
  await db.query('delete from storage.objects where name=$1',[path]);
  assert.equal(await lifecycle(id,'confirm_deleted'),'deleted');
  assert.equal((await db.query('select * from public.vault_cleanup_candidates()')).rows.some(d=>d.id===id),false);
  assert.equal(await count('select * from public.medical_documents where id=$1',[id]),1);
 });
});
test('LIFECYCLE: B cannot mutate or reconcile A documents; locked and anonymous callers fail closed',async()=>{
 await as(B,async()=>{
  for(const action of ['delete','finalize','confirm_deleted'])assert.equal(await lifecycle(X,action),'not_found');
  assert.equal((await db.query('select * from public.vault_cleanup_candidates()')).rows.some(d=>d.id===X),false);
  await assert.rejects(db.query("update public.medical_documents set upload_status='ready' where id=$1",[X]));
  await pin('lock');assert.equal(await lifecycle(X,'delete'),'locked');assert.equal(await count('select * from public.vault_cleanup_candidates()'),0);await pin('unlock');
 });
 await db.exec('set role anon');try{await assert.rejects(db.query('select public.vault_document_transition($1,$2)',[X,'delete']));await assert.rejects(db.query('select * from public.vault_cleanup_candidates()'));}finally{await db.exec('reset role');}
});
test('LIFECYCLE: finalization requires real object presence and client cannot assign ready',async()=>{
 const id='99999999-9999-4999-8999-999999999999',path=B+'/'+id+'/original.pdf';
 await as(B,async()=>{
  await db.query("insert into public.medical_documents(id,user_id,title,category,mime_type,size_bytes,object_path) values($1,$2,'Lifecycle fixture','Other','application/pdf',5,$3)",[id,B,path]);
  assert.equal(await lifecycle(id,'finalize'),'pending');
  await assert.rejects(db.query("update public.medical_documents set upload_status='ready' where id=$1",[id]));
  await db.query("insert into storage.objects(bucket_id,name) values('medical-vault',$1)",[path]);
  assert.equal(await lifecycle(id,'finalize'),'ready');assert.equal(await lifecycle(id,'finalize'),'ready');
  assert.equal(await lifecycle(id,'confirm_deleted'),'invalid');
  assert.equal(await lifecycle(id,'delete'),'deleting');assert.equal(await lifecycle(id,'delete'),'deleting');
  assert.equal(await lifecycle(id,'finalize'),'deleting');
  assert.equal(await count("update public.medical_documents set title='Changed' where id=$1 returning id",[id]),0);
 });
});
test('LIFECYCLE: broad permissive policy cannot authorize a new upload for tombstones',async()=>{
 await db.exec('create policy broad_lifecycle on storage.objects for all to authenticated using(true) with check(true)');
 try{await as(B,async()=>{await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values('medical-vault',$1)",[B+'/ffffffff-ffff-4fff-8fff-ffffffffffff/original.pdf']));});}finally{await db.exec('drop policy broad_lifecycle on storage.objects');}
});
test('LIFECYCLE: migration has no managed Storage data mutations or destructive SQL',()=>{
 const sql=readFileSync(new URL('../supabase/migrations/20261003000200_community_vault_appointments.sql',import.meta.url),'utf8');
 assert.doesNotMatch(sql,/\b(?:insert\s+into|update|delete\s+from)\s+storage\./i);assert.doesNotMatch(sql,/\b(?:drop|truncate)\s/i);
});
test('LIFECYCLE: account cascade fails safely rather than losing cleanup ownership',async()=>{
 await assert.rejects(db.query('delete from auth.users where id=$1',[B]));assert.equal(await count('select * from auth.users where id=$1',[B]),1);
 assert.ok(await count('select * from public.medical_documents where user_id=$1',[B])>0);
});
