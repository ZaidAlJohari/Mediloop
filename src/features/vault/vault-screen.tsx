import { createPendingImport } from './pending-import';
import { ChoiceChips } from '@/features/community/choice-chips';
import { useCallback,useEffect,useMemo,useRef,useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppState,Linking,Platform,Text,View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '@/features/auth/auth-provider';
import { GuestLocked } from '@/features/auth/guest-ui';
import { Button, Card, useUI } from '@/design/primitives';
import { FormField } from '@/components/auth/auth-ui';
import { FeaturePage } from '@/features/community/feature-page';
import { CATEGORIES,documentFields,pinFeedback,validPin,safeVaultFailure,type MedicalDocument } from './vault-model';
import { readPicked,releasePicked,type PickedDocument } from './picked-file';
import { vaultService } from './vault-service';
import { formatDate } from '@/lib/format-date';
import { FEATURE_ICONS } from '@/design/ux-model';
import { tr, trValue } from '@/i18n';
import { DateField } from '@/design/date-picker';
export function VaultScreen(){const{session,guest}=useAuth();if(guest)return <GuestLocked title={tr('Medical Vault')} icon={FEATURE_ICONS.vault} detail={tr('The Vault keeps your medical documents private behind a PIN. It needs an account so your files are stored safely and only you can open them.')}/>;return session?<VaultContent key={session.user.id} userId={session.user.id}/>:null;}
type DocumentForm={id:string;existing:MedicalDocument|null;title:string;category:string;date:string};
function VaultContent({userId}:{userId:string}){
 const ui=useUI();const service=useMemo(()=>vaultService(userId),[userId]),{signOut}=useAuth();
 const[status,setStatus]=useState('loading'),[mode,setMode]=useState<'unlock'|'change'|'recover'>('unlock'),[pin,setPin]=useState(''),[next,setNext]=useState(''),[confirmPin,setConfirmPin]=useState('');
 const[rows,setRows]=useState<MedicalDocument[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[term,setTerm]=useState(''),[category,setCategory]=useState('All');
 const[form,setForm]=useState<DocumentForm|null>(null),[confirm,setConfirm]=useState<{doc:MedicalDocument;action:'open'|'delete'}|null>(null);
 const pendingImport=useMemo(()=>createPendingImport<{asset:PickedDocument;draft:DocumentForm}>(value=>releasePicked(value.asset)),[]);
 const[selectedFile,setSelectedFile]=useState(false);const focusGeneration=useRef(0);
 const discardSelection=useCallback(()=>{pendingImport.clear();setSelectedFile(false);},[pendingImport]);
 const epoch=useRef(0),guard=useRef(false),unlocked=useRef(false),openedAt=useRef(0),touched=useRef(0);
 const lock=useCallback(()=>{discardSelection();epoch.current++;unlocked.current=false;setStatus('locked');setRows([]);setForm(null);setConfirm(null);setPin('');setNext('');setConfirmPin('');setTerm('');setError('');setMode('unlock');void service.pin('lock').catch(()=>{});},[service,discardSelection]);
 useFocusEffect(useCallback(()=>{let active=true;void service.pin('lock').then(()=>service.status()).then(s=>{if(active)setStatus(s);}).catch(()=>{if(active){setStatus('unavailable');setError(tr('Vault is unavailable. The reviewed database setup may not be applied yet.'));}});return()=>{active=false;focusGeneration.current++;lock();};},[service,lock]));
 useEffect(()=>{const sub=AppState.addEventListener('change',s=>{if(s==='background')lock();});const hidden=()=>{if(document.hidden)lock();};if(Platform.OS==='web')document.addEventListener('visibilitychange',hidden);
 const timer=setInterval(()=>{if(!pendingImport.has())setSelectedFile(false);if(unlocked.current&&(Date.now()-touched.current>120000||Date.now()-openedAt.current>290000))lock();},1000);
 return()=>{sub.remove();clearInterval(timer);if(Platform.OS==='web')document.removeEventListener('visibilitychange',hidden);};},[lock,pendingImport]);
 async function load(version=epoch.current){const data=await service.list();if(version===epoch.current&&unlocked.current)setRows(data);}
 async function authenticate(){if(guard.current)return;const changing=mode==='change',newPin=changing?next:pin;
 if(!validPin(pin)||(changing&&!validPin(next))){setError(tr('Use 6 to 12 digits for each PIN.'));return;}
 if((status==='setup'||mode!=='unlock')&&newPin!==confirmPin){setError(tr('The new PIN and confirmation must match.'));return;}
 guard.current=true;setBusy(true);setError('');const v=epoch.current;
 try{const result=await service.pin(status==='setup'?'setup':mode,pin,next);setPin('');setNext('');setConfirmPin('');
 if(v!==epoch.current){void service.pin('lock').catch(()=>{});return;}if(result!=='unlocked'){setError(pinFeedback(result));return;}
 unlocked.current=true;openedAt.current=touched.current=Date.now();setStatus('unlocked');setMode('unlock');const waiting=pendingImport.get();if(waiting)setForm(waiting.draft);await load(v);
 }catch{if(v===epoch.current)setError(tr('Vault access could not be confirmed. Check your connection and retry.'));}finally{guard.current=false;setBusy(false);}}
 async function run(action:()=>Promise<void|false>){if(guard.current||!unlocked.current)return;guard.current=true;setBusy(true);setError('');const v=epoch.current;try{const completed=await action();if(completed===false)return;if(v===epoch.current){setForm(null);setConfirm(null);await load(v);}}catch(e){if(v===epoch.current)setError(safeVaultFailure(e));}finally{guard.current=false;setBusy(false);}}
 async function pick(photo:boolean){
  if(!form||guard.current||!unlocked.current)return;
  const draft=form,generation=focusGeneration.current;guard.current=true;setBusy(true);setError('');
  try{
   let asset:PickedDocument;
   if(photo){const r=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],allowsEditing:false,quality:1,exif:false,base64:false});if(r.canceled)return;const p=r.assets[0];asset={uri:p.uri,name:p.fileName??p.uri.split('/').pop()??'',mimeType:p.mimeType,size:p.fileSize,file:p.file};}
   else{const r=await DocumentPicker.getDocumentAsync({type:['application/pdf','image/jpeg','image/png'],copyToCacheDirectory:true,multiple:false,base64:false});if(r.canceled)return;asset=r.assets[0];}
   if(generation!==focusGeneration.current){releasePicked(asset);return;}
   // A system picker may background and lock the app. Keep its returned handle,
   // not bytes, for an explicit PIN unlock and a separate upload confirmation.
   pendingImport.set({asset,draft});setSelectedFile(true);if(unlocked.current)setForm(draft);
  }catch{if(generation===focusGeneration.current)setError(tr('File selection could not complete. Try again.'));}
  finally{guard.current=false;setBusy(false);}
 }
 async function uploadSelected(){
  const waiting=pendingImport.get();if(!form||!waiting||!unlocked.current)return;
  let fields:ReturnType<typeof documentFields>;try{fields=documentFields(form.title,form.category,form.date);}catch(e){setError(safeVaultFailure(e));return;}
  const draft=form;await run(async()=>{
   try{const bytes=await readPicked(waiting.asset);if(!unlocked.current)throw new Error('Vault locked. Unlock and try again.');await service.upload(draft.id,fields,waiting.asset.name,waiting.asset.mimeType,bytes);}
   finally{discardSelection();}
  });
 }
 const visible=rows.filter(d=>(category==='All'||d.category===category)&&d.title.toLowerCase().includes(term.trim().toLowerCase()));
 return <FeaturePage title={tr('Medical Vault')} icon={FEATURE_ICONS.vault} subtitle={status==='unlocked'?tr('Unlocked - private account documents'):tr('Locked - private account documents')} onTouch={()=>{touched.current=Date.now();}}>
 <Text style={ui.caption}>{tr('Your PIN is an extra access layer, not a substitute for account/device security. Documents are never shared with Medi AI. Online access is required.')}</Text>
 {selectedFile&&status!=='unlocked'&&<Text style={ui.caption}>{tr('A selected file is waiting. Unlock to review and upload it within five minutes.')}</Text>}
 {!!error&&<Text accessibilityRole="alert" style={ui.body}>{error}</Text>}
 {status==='loading'?<Text style={ui.body}>{tr('Checking Vault availability...')}</Text>:status==='unavailable'?<Button title={tr('Retry setup check')} secondary onPress={()=>{void service.status().then(setStatus).catch(()=>setError(tr('Vault remains unavailable.')));}}/>:status!=='unlocked'||mode==='change'?<Card style={{gap:12}}>
 <Text style={ui.heading}>{status==='setup'?tr('Create your PIN'):mode==='recover'?tr('Reset PIN after account sign-in'):mode==='change'?tr('Change PIN'):tr('Unlock Vault')}</Text>
 {mode==='recover'&&<><Text style={ui.body}>{tr('Sign out and sign in again using your account, then return here within five minutes to set a new PIN. Existing files are preserved.')}</Text><Button title={tr('Sign out to verify my account')} secondary disabled={busy} onPress={()=>{lock();void signOut().then(e=>{if(e)setError(e);});}}/></>}
 <FormField label={mode==='change'?tr('Current PIN'):mode==='recover'?tr('New PIN'):tr('PIN (6-12 digits)')} value={pin} onChangeText={setPin} secureTextEntry keyboardType="number-pad" maxLength={12} autoComplete="off" editable={!busy}/>
 {mode==='change'&&<FormField label={tr('New PIN')} value={next} onChangeText={setNext} secureTextEntry keyboardType="number-pad" maxLength={12} autoComplete="off" editable={!busy}/>}
 {(status==='setup'||mode!=='unlock')&&<FormField label={tr('Confirm new PIN')} value={confirmPin} onChangeText={setConfirmPin} secureTextEntry keyboardType="number-pad" maxLength={12} autoComplete="off" editable={!busy}/>}
 <Button title={status==='setup'?tr('Create PIN'):mode==='unlock'?tr('Unlock'):tr('Save new PIN')} loading={busy} onPress={()=>void authenticate()}/>
 {status!=='setup'&&<Button title={mode==='unlock'?tr('Forgot PIN'):tr('Back to unlock')} secondary disabled={busy} onPress={()=>{setMode(mode==='unlock'?'recover':'unlock');setPin('');setConfirmPin('');setNext('');}}/>}
 </Card>:<>
 <View style={{gap:8}}><Button title={tr('Lock Vault')} icon={FEATURE_ICONS.vault} onPress={lock}/><Button title={tr('Change PIN')} secondary disabled={busy} onPress={()=>setMode('change')}/></View>
 <Text style={ui.caption}>{tr('Locks after two minutes of inactivity, on leaving/backgrounding, and within five minutes regardless of activity.')}</Text>
 <Button title={tr('Add document')} icon="plus" disabled={busy} onPress={()=>{discardSelection();setForm({id:randomUUID(),existing:null,title:'',category:'Other',date:''});}}/>
 {!!form&&<Card style={{gap:12}}><FormField label={tr('Title')} value={form.title} maxLength={120} editable={!busy} onChangeText={title=>{touched.current=Date.now();setForm({...form,title});}}/><DateField label={tr('Document date (optional)')} value={form.date} optional disabled={busy} minYear={1950} maxYear={new Date().getFullYear()} onChange={date=>{touched.current=Date.now();setForm({...form,date:date??''});}}/><Text style={ui.caption}>{tr('Choose a category; contents are not analyzed.')}</Text>
 <ChoiceChips label={tr('Document category')} options={CATEGORIES} value={form.category} disabled={busy} onChange={category=>setForm({...form,category})}/>
 {form.existing?<Button title={tr('Save changes')} loading={busy} onPress={()=>void run(()=>service.update(form.existing!,form.title,form.category,form.date))}/>:<><Text style={ui.caption}>{tr('PDF, JPEG or PNG. Maximum 10 MB. No OCR or AI processing.')}</Text><Button title={tr('Choose file')} loading={busy} onPress={()=>void pick(false)}/><Button title={tr('Choose photo')} secondary disabled={busy} onPress={()=>void pick(true)}/>{!!selectedFile&&<><Text style={ui.caption}>{tr('File selected, not uploaded yet.')}</Text><Button title={tr('Upload selected document')} loading={busy} onPress={()=>void uploadSelected()}/><Button title={tr('Discard selected file')} secondary disabled={busy} onPress={discardSelection}/></>}</>}
 <Button title={tr('Cancel')} secondary disabled={busy} onPress={()=>{discardSelection();setForm(null);}}/></Card>}
 <FormField label={tr('Search document titles')} value={term} onChangeText={value=>{touched.current=Date.now();setTerm(value);}} maxLength={120}/><ChoiceChips label={tr('Filter documents')} options={['All',...CATEGORIES]} value={category} onChange={setCategory}/>
 <Button title={tr('Refresh documents')} secondary disabled={busy} onPress={()=>void run(async()=>{})}/>
 {!visible.length&&<Card><Text style={ui.body}>{tr('No documents in this view.')}</Text></Card>}
 {visible.map(d=><Card key={d.id} style={{gap:10}}><Text style={ui.heading}>{d.title}</Text><Text style={ui.body}>{trValue(d.category)}</Text><Text style={ui.caption}>{d.mime_type} - {tr('{size} KB', { size: (d.size_bytes/1024).toFixed(0) })}</Text>{!!d.document_date&&<Text style={ui.caption}>{tr('Document date: {date}', { date: formatDate(d.document_date) })}</Text>}<Text style={ui.caption}>{tr('Added {date}', { date: formatDate(d.created_at) })}</Text>
 {d.upload_status==='pending'&&<Text style={ui.body}>{tr('Upload completion was not confirmed. Refresh to recover a completed upload, or delete this pending record.')}</Text>}
 {d.upload_status==='deleting'&&<Text style={ui.body}>{tr('Deletion is incomplete. Refresh or retry delete; ownership is retained for safe cleanup.')}</Text>}
 <Button title={tr('Open document')} icon="file-text" secondary disabled={busy||d.upload_status!=='ready'} onPress={()=>setConfirm({doc:d,action:'open'})}/><Button title={tr('Rename / category / date')} secondary disabled={busy||d.upload_status==='deleting'} onPress={()=>{discardSelection();setForm({id:d.id,existing:d,title:d.title,category:d.category,date:d.document_date??''});}}/><Button title={tr('Delete')} destructive disabled={busy} onPress={()=>setConfirm({doc:d,action:'delete'})}/>
 {confirm?.doc.id===d.id&&<><Text accessibilityRole="alert" style={ui.body}>{confirm.action==='delete'?tr('Delete this file? Its title and details will be cleared after removal. A private cleanup record is retained for interrupted uploads. This cannot be undone.'):tr('Open in your browser/viewer? It may retain a downloaded copy outside the Vault. The private link expires after 60 seconds. Only open documents you trust.')}</Text><Button title={confirm.action==='delete'?tr('Confirm delete'):tr('Open in viewer')} destructive={confirm.action==='delete'} loading={busy} onPress={()=>void run(async()=>{if(confirm.action==='delete')await service.remove(d);else{const url=await service.open(d);if(unlocked.current)await Linking.openURL(url);}})}/><Button title={tr('Cancel')} secondary onPress={()=>setConfirm(null)}/></>}</Card>)}
 {rows.length===200&&<Text style={ui.caption}>{tr('Showing your most recent 200 documents.')}</Text>}
 </>}
 </FeaturePage>;
}
