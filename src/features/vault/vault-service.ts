import { getDataClient } from '@/lib/supabase';
import { documentFields,objectPath,validateFile,type MedicalDocument } from './vault-model';
type CleanupDocument=Pick<MedicalDocument,'id'|'object_path'>;
export function vaultService(userId:string){
 const db=getDataClient(),bucket=db.storage.from('medical-vault');
 async function transition(id:string,action:string){const{data,error}=await db.rpc('vault_document_transition',{document_id:id,action});if(error)throw new Error('Vault cleanup could not complete. Unlock and refresh to retry.');return data;}
 async function remove(d:CleanupDocument){
  const state=await transition(d.id,'delete');
  if(state!=='deleting'&&state!=='deleted')throw new Error('Deletion could not start. Refresh and retry.');
  const{error}=await bucket.remove([d.object_path]);
  if(error)throw new Error('File deletion was not confirmed. Metadata has been kept so you can retry.');
  // Server confirms object absence; durable scrubbed ownership remains for late uploads.
  if(await transition(d.id,'confirm_deleted')!=='deleted')throw new Error('File deletion needs another cleanup attempt. Refresh or retry delete.');
 }
 return {
 async status(){const{data,error}=await db.rpc('vault_status');if(error)throw new Error('Vault is unavailable. Check your connection or account setup.');return data;},
 async pin(action:string,pin='',replacement=''){const{data,error}=await db.rpc('vault_pin',{action,pin,replacement});if(error)throw new Error('Vault access could not be confirmed. Try again.');return data;},
 async list(){
  const access=await db.rpc('vault_is_unlocked');if(access.error||!access.data)throw new Error('Documents could not load. Unlock again or check your connection.');
  const work=await db.rpc('vault_cleanup_candidates');if(work.error)throw new Error('Vault cleanup could not complete. Unlock and refresh to retry.');
  for(const d of work.data??[]){
   if(d.upload_status==='pending')await transition(d.id,'finalize');
   else await remove(d);
  }
  const{data,error}=await db.from('medical_documents').select('*').eq('user_id',userId).neq('upload_status','deleted').order('created_at',{ascending:false}).limit(200);
  if(error)throw new Error('Documents could not load. Unlock again or check your connection.');return data;
 },
 async upload(id:string,fields:ReturnType<typeof documentFields>,name:string,mime:string|undefined,bytes:ArrayBuffer){
  const file=validateFile(name,mime,bytes.byteLength,new Uint8Array(bytes));const path=objectPath(userId,id,file.extension);
  const {error:meta}=await db.from('medical_documents').insert({id,user_id:userId,...fields,mime_type:file.mime_type,size_bytes:bytes.byteLength,object_path:path});
  if(meta)throw new Error('Upload was not confirmed. Refresh before trying again.');
  const{error:upload}=await bucket.upload(path,bytes,{contentType:file.mime_type,upsert:false,cacheControl:'0'});
  if(upload)throw new Error('File upload was not confirmed. A pending record may remain. Refresh and inspect it before adding again.');
  const{data:state,error:ready}=await db.rpc('vault_document_transition',{document_id:id,action:'finalize'});
  if(ready||!state||state==='locked'||state==='pending')throw new Error('File may be saved but completion was not confirmed. Refresh and inspect the pending record.');
  if(state!=='ready'){
   if(state==='deleting'||state==='deleted')await remove({id,object_path:path});
   throw new Error('Upload was cancelled by deletion. Refresh to check cleanup.');
  }
 },
 async update(d:MedicalDocument,title:string,category:string,date:string){const{error}=await db.from('medical_documents').update(documentFields(title,category,date)).eq('id',d.id).eq('user_id',userId).select('id').single();if(error)throw new Error('Document changes were not confirmed saved. Refresh to check.');},
 async open(d:MedicalDocument){if(d.upload_status!=='ready')throw new Error('File is unavailable or this Vault session expired. Unlock and retry.');const{data,error}=await bucket.createSignedUrl(d.object_path,60);if(error||!data?.signedUrl)throw new Error('File is unavailable or this Vault session expired. Unlock and retry.');return data.signedUrl;},
 remove,
 };}
