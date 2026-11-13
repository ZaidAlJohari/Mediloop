import { randomUUID } from 'expo-crypto';
import { getDataClient } from '@/lib/supabase';
import { appointmentFields,type AppointmentDraft } from './appointment-model';
import { tr } from '@/i18n';
export function appointmentService(userId:string){const db=getDataClient();return {
 async list(){const {data,error}=await db.from('appointments').select('*').eq('user_id',userId).order('starts_at',{ascending:false}).limit(500);if(error)throw new Error(tr('Appointments could not load. Check your connection or account setup.'));return data;},
 async get(id:string){const {data,error}=await db.from('appointments').select('*').eq('id',id).eq('user_id',userId).maybeSingle();if(error)throw new Error(tr('Appointment could not load. Check your connection.'));return data;},
 async save(draft:AppointmentDraft,id=randomUUID()){const fields=appointmentFields(draft);const{data,error}=await db.from('appointments').insert({id,user_id:userId,...fields}).select().single();if(error)throw new Error(tr('Appointment was not confirmed saved. Refresh before retrying.'));return data;},
 async update(id:string,draft:AppointmentDraft){const{data,error}=await db.from('appointments').update(appointmentFields(draft)).eq('id',id).eq('user_id',userId).select().single();if(error)throw new Error(tr('Changes were not confirmed saved. Refresh before retrying.'));return data;},
 async remove(id:string){const{data,error}=await db.from('appointments').delete().eq('id',id).eq('user_id',userId).select('id');if(error||data.length!==1)throw new Error(tr('Deletion was not confirmed. Refresh to check the saved record.'));},
};}
