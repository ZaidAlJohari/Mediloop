import { tr, trValue } from '@/i18n';
export const CATEGORIES = ['Lab Results','Prescriptions','Imaging / Radiology','Vaccination','Doctor Reports','Discharge Documents','Insurance','Other'] as const;
export type DocumentCategory = typeof CATEGORIES[number];
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export type MedicalDocument = { id: string; user_id: string; title: string; category: DocumentCategory; document_date: string | null; upload_status: 'pending' | 'ready' | 'deleting' | 'deleted'; mime_type: string; size_bytes: number; object_path: string; created_at: string; updated_at: string };
export function validDate(value: string) {
 if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01' || value > '2200-01-01') return false;
 const d=new Date(value+'T00:00:00Z'); return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10)===value;
}
export function documentFields(title: string, category: string, date: string) {
 if (!title.trim() || title.trim().length>120) throw new Error('Enter a title of 1 to 120 characters.');
 if (!CATEGORIES.includes(category as DocumentCategory)) throw new Error('Choose a document category.');
 if (date && !validDate(date)) throw new Error('Use a valid date in YYYY-MM-DD format.');
 return {title:title.trim(),category:category as DocumentCategory,document_date:date||null};
}
export function validateFile(name: string, mime: string | undefined, size: number, bytes: Uint8Array) {
 if (!Number.isSafeInteger(size)||size<1||size>MAX_FILE_BYTES||bytes.byteLength!==size) throw new Error('Choose a nonempty file up to 10 MB.');
 const ext=name.toLowerCase().split('.').pop();
 const pdf=bytes[0]===37&&bytes[1]===80&&bytes[2]===68&&bytes[3]===70&&bytes[4]===45;
 const jpg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 const png=[137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n);
 const type=ext==='pdf'&&pdf?'application/pdf':(ext==='jpg'||ext==='jpeg')&&jpg?'image/jpeg':ext==='png'&&png?'image/png':null;
 if(!type || (mime && mime!=='application/octet-stream' && mime!==type)) throw new Error('Only matching PDF, JPEG and PNG files are supported.');
 return {mime_type:type,extension:type==='application/pdf'?'pdf':type==='image/jpeg'?'jpg':'png'};
}
export function validPin(pin:string) { return /^\d{6,12}$/.test(pin); }
export function objectPath(userId:string,id:string,ext:string) {
 const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
 if(!uuid.test(userId)||!uuid.test(id)||!['pdf','jpg','png'].includes(ext))throw new Error('Invalid document identity.');
 return `${userId}/${id}/original.${ext}`;
}
export function pinFeedback(code:string) { return ({incorrect:tr('Incorrect PIN.'),throttled:tr('Too many attempts. Wait 15 minutes before trying again.'),reauthenticate:tr('Sign in again to your account, then reset your PIN within five minutes.'),invalid:tr('Use 6 to 12 digits.'),setup:tr('Create your Vault PIN first.'),locked:tr('Vault is locked.')} as Record<string,string>)[code]??tr('Vault could not unlock. Try again.'); }

const SAFE_FAILURES=new Set([
 'Deletion could not start. Refresh and retry.',
 'File deletion needs another cleanup attempt. Refresh or retry delete.',
 'Upload was cancelled by deletion. Refresh to check cleanup.',
 'Vault cleanup could not complete. Unlock and refresh to retry.',
 'Choose a nonempty file up to 10 MB.','Choose a file up to 10 MB.','Only matching PDF, JPEG and PNG files are supported.',
 'Upload was not confirmed. Refresh before trying again.',
 'File upload was not confirmed. A pending record may remain. Refresh and inspect it before adding again.',
 'File may be saved but completion was not confirmed. Refresh and inspect the pending record.',
 'Document changes were not confirmed saved. Refresh to check.',
 'File is unavailable or this Vault session expired. Unlock and retry.',
 'File deletion was not confirmed. Metadata has been kept so you can retry.',
 'File removal completed; metadata removal needs a retry.',
 'Documents could not load. Unlock again or check your connection.',
 'Vault locked while selecting. Unlock and choose the file again.','Vault locked. Unlock and try again.',
 'Enter a title of 1 to 120 characters.','Choose a document category.','Use a valid date in YYYY-MM-DD format.'
]);
// Errors are thrown in English (stable for this check) and translated only when shown.
export function safeVaultFailure(error:unknown){return error instanceof Error&&SAFE_FAILURES.has(error.message)?trValue(error.message):tr('The document action was not confirmed. Unlock or refresh before retrying.');}
