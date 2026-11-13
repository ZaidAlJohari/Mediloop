import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import { typeScriptUri } from './load-typescript.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const uri=s=>'data:text/javascript;base64,'+Buffer.from(ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64');
const model=await typeScriptUri(new URL('../src/features/vault/vault-model.ts',import.meta.url));
const serviceSource=read('src/features/vault/vault-service.ts').replace("import { getDataClient } from '@/lib/supabase';",'const getDataClient=()=>globalThis.__vaultDb;').replace("from './vault-model'",`from '${model}'`);
const {vaultService}=await import(uri(serviceSource));
const calls=[];let responses=[];
function chain(root){const c={then(resolve,reject){return Promise.resolve(responses.shift()??{data:[],error:null}).then(resolve,reject);}};for(const k of ['select','insert','update','delete','eq','neq','order','limit','single'])c[k]=(...args)=>{calls.push([root+'.'+k,...args]);return c;};return c;}
function db(){return{from(t){calls.push(['from',t]);return chain(t);},rpc(...args){calls.push(['rpc',...args]);return Promise.resolve(responses.shift());},storage:{from(bucket){assert.equal(bucket,'medical-vault');return Object.fromEntries(['upload','remove','createSignedUrl'].map(k=>[k,(...args)=>{calls.push([k,...args]);return Promise.resolve(responses.shift());}]));}}};}
const U='11111111-1111-4111-8111-111111111111',D='dddddddd-dddd-4ddd-8ddd-dddddddddddd',bytes=new Uint8Array([37,80,68,70,45]).buffer;
const fields={title:'Private fixture',category:'Other',document_date:null};
const doc={id:D,user_id:U,object_path:`${U}/${D}/original.pdf`,upload_status:'ready'};
function setup(result){calls.length=0;responses=result;globalThis.__vaultDb=db();return vaultService(U);}
test('Vault upload persists metadata, then actual bytes, then completion',async()=>{const s=setup([{error:null},{error:null},{error:null,data:'ready'}]);await s.upload(D,fields,'sensitive-original-name.pdf','application/pdf',bytes);const insert=calls.find(c=>c[0]==='medical_documents.insert')[1];assert.equal(insert.object_path,doc.object_path);assert.equal(JSON.stringify(insert).includes('sensitive-original-name'),false);assert.equal(calls.find(c=>c[0]==='upload')[2],bytes);assert.ok(calls.findIndex(c=>c[0]==='upload')>calls.findIndex(c=>c[0]==='medical_documents.insert'));assert.ok(calls.findIndex(c=>c[0]==='rpc'&&c[1]==='vault_document_transition'&&c[2].action==='finalize')>calls.findIndex(c=>c[0]==='upload'));});
test('Vault metadata failure never uploads or pretends success',async()=>{const s=setup([{error:{message:'private backend diagnostic'}}]);await assert.rejects(s.upload(D,fields,'a.pdf','application/pdf',bytes),/not confirmed/);assert.equal(calls.some(c=>c[0]==='upload'),false);});
test('Vault upload failure keeps pending metadata for review instead of deleting uncertain state',async()=>{const s=setup([{error:null},{error:{message:'upstream'}}]);await assert.rejects(s.upload(D,fields,'a.pdf','application/pdf',bytes),/pending record/);assert.equal(calls.some(c=>c[0]==='medical_documents.delete'),false);assert.equal(calls.some(c=>c[0]==='medical_documents.update'),false);});
test('Vault completion failure reports file may be saved',async()=>{const s=setup([{error:null},{error:null},{error:{message:'offline'}}]);await assert.rejects(s.upload(D,fields,'a.pdf','application/pdf',bytes),/File may be saved/);});
test('Vault deletion never drops metadata when Storage removal fails',async()=>{const s=setup([{error:null,data:'deleting'},{error:{message:'offline'}}]);await assert.rejects(s.remove(doc),/Metadata has been kept/);assert.equal(calls.some(c=>c[0]==='medical_documents.delete'),false);});
test('Vault marks deleting before Storage removal and confirms absence before finalization',async()=>{
 const s=setup([{error:null,data:'deleting'},{error:null},{error:null,data:'deleted'}]);await s.remove(doc);
 assert.deepEqual(calls.filter(c=>c[0]==='rpc').map(c=>c[2].action),['delete','confirm_deleted']);
 assert.ok(calls.findIndex(c=>c[0]==='remove')>calls.findIndex(c=>c[0]==='rpc'));
 assert.equal(calls.some(c=>c[0]==='medical_documents.delete'),false);
});
test('Vault opens only a short-lived owned-path link and does not invent fallback',async()=>{const s=setup([{error:null,data:{signedUrl:'https://example.invalid/private-test'}}]);assert.equal(await s.open(doc),'https://example.invalid/private-test');assert.deepEqual(calls.find(c=>c[0]==='createSignedUrl'),['createSignedUrl',doc.object_path,60]);const failed=setup([{error:{message:'denied'},data:null}]);await assert.rejects(failed.open(doc),/unavailable/);});
test('Vault metadata list is account-filtered and bounded',async()=>{const s=setup([{error:null,data:true},{error:null,data:[]},{error:null,data:[doc]}]);assert.deepEqual(await s.list(),[doc]);assert.ok(calls.some(c=>c[0]==='medical_documents.eq'&&c[1]==='user_id'&&c[2]===U));assert.ok(calls.some(c=>c[0]==='medical_documents.limit'&&c[1]===200));});

test('Vault does not delete a file unless the owned lifecycle transition succeeds',async()=>{
 const s=setup([{error:null,data:'not_found'}]);await assert.rejects(s.remove(doc),/could not start/);assert.equal(calls.some(c=>c[0]==='remove'),false);
});
test('Vault never reports deletion success if server still sees the object',async()=>{
 const s=setup([{error:null,data:'deleting'},{error:null},{error:null,data:'deleting'}]);await assert.rejects(s.remove(doc),/another cleanup attempt/);
});
test('Vault reconciles a late deleted-object upload through Storage API before listing',async()=>{
 const s=setup([{error:null,data:true},{error:null,data:[{...doc,upload_status:'deleted'}]},{error:null,data:'deleted'},{error:null},{error:null,data:'deleted'},{error:null,data:[]}]);
 assert.deepEqual(await s.list(),[]);assert.ok(calls.some(c=>c[0]==='remove'));assert.ok(calls.some(c=>c[0]==='medical_documents.neq'&&c[1]==='upload_status'&&c[2]==='deleted'));
});
test('Vault recovers pending metadata after upload succeeded but app interrupted',async()=>{
 const s=setup([{error:null,data:true},{error:null,data:[{...doc,upload_status:'pending'}]},{error:null,data:'ready'},{error:null,data:[doc]}]);
 assert.deepEqual(await s.list(),[doc]);assert.ok(calls.some(c=>c[0]==='rpc'&&c[2]?.action==='finalize'));assert.equal(calls.some(c=>c[0]==='upload'),false);
});
test('Vault late completion never resurrects a deleting document',async()=>{
 const s=setup([{error:null},{error:null},{error:null,data:'deleting'},{error:null,data:'deleting'},{error:null},{error:null,data:'deleted'}]);
 await assert.rejects(s.upload(D,fields,'a.pdf','application/pdf',bytes),/cancelled by deletion/);assert.ok(calls.some(c=>c[0]==='remove'));
});
test('Vault reconciliation failure is visible and does not erase ownership',async()=>{
 const s=setup([{error:null,data:true},{error:{message:'offline'}}]);await assert.rejects(s.list(),/cleanup could not complete/);assert.equal(calls.some(c=>c[0]==='medical_documents.delete'),false);
});
test('Vault cannot open a pending or deleting document as ready',async()=>{
 for(const state of ['pending','deleting','deleted']){const s=setup([]);await assert.rejects(s.open({...doc,upload_status:state}),/unavailable/);assert.equal(calls.length,0);}
});
