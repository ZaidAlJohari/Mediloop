import { tr } from '@/i18n';
export const STATUSES = ['upcoming','completed','cancelled'] as const;
export type Appointment = { id:string; user_id:string; provider:string; specialty:string; facility:string; starts_at:string; address:string; phone:string; notes:string; status:typeof STATUSES[number]; created_at:string; updated_at:string };
export type AppointmentDraft = {provider:string;specialty:string;facility:string;date:string;time:string;address:string;phone:string;notes:string;status:typeof STATUSES[number]};
export const EMPTY_APPOINTMENT:AppointmentDraft={provider:'',specialty:'',facility:'',date:'',time:'',address:'',phone:'',notes:'',status:'upcoming'};
export function appointmentFields(d:AppointmentDraft) {
 if(!d.provider.trim()||d.provider.trim().length>120)throw new Error(tr('Enter a provider name of 1 to 120 characters.'));
 for(const [key,max] of [['specialty',120],['facility',160],['address',300],['phone',40],['notes',2000]] as const)if(d[key].length>max)throw new Error(`${key} is too long.`);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(d.date)||!/^\d{2}:\d{2}$/.test(d.time))throw new Error(tr('Enter date YYYY-MM-DD and time HH:MM (24-hour).'));
 const [y,m,day]=d.date.split('-').map(Number),[h,min]=d.time.split(':').map(Number);
 const dt=new Date(y,m-1,day,h,min);
 if(y<1900||y>2199||dt.getFullYear()!==y||dt.getMonth()!==m-1||dt.getDate()!==day||dt.getHours()!==h||dt.getMinutes()!==min)throw new Error(tr('Enter a valid local date and time.'));
 if(!STATUSES.includes(d.status))throw new Error(tr('Choose a valid status.'));
 return {provider:d.provider.trim(),specialty:d.specialty.trim(),facility:d.facility.trim(),starts_at:dt.toISOString(),address:d.address.trim(),phone:d.phone.trim(),notes:d.notes.trim(),status:d.status};
}
export function appointmentDraft(a:Appointment):AppointmentDraft {const d=new Date(a.starts_at);const pad=(n:number)=>String(n).padStart(2,'0');return {...a,date:`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`,time:`${pad(d.getHours())}:${pad(d.getMinutes())}`};}
export function isUpcoming(a:Appointment,now=new Date()) {return a.status==='upcoming'&&new Date(a.starts_at)>=now;}
export function upcomingAppointments(rows:Appointment[],now=new Date()) {return rows.filter(a=>isUpcoming(a,now)).sort((a,b)=>a.starts_at.localeCompare(b.starts_at));}
export function localDateKey(iso:string) {const d=new Date(iso);return [d.getFullYear(),d.getMonth()+1,d.getDate()].join('-');}
