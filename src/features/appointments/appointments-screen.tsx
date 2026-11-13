import { useCallback,useMemo,useRef,useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '@/design/theme';
import { prepProgress } from './prep-model';
import { usePrepCounts } from './use-prep-counts';
import { reconcileReminders } from './reminder-service';
import { randomUUID } from 'expo-crypto';
import { Linking,Text,View } from 'react-native';
import { Button, Card, Chip, useUI } from '@/design/primitives';
import { FormField } from '@/components/auth/auth-ui';
import { useDataUserId } from '@/features/auth/auth-provider';
import { FeaturePage } from '@/features/community/feature-page';
import { safePhone } from '@/features/nearby/nearby-data';
import { appointmentService } from './appointment-service';
import { EMPTY_APPOINTMENT,STATUSES,appointmentDraft,isUpcoming,type Appointment,type AppointmentDraft } from './appointment-model';
import { formatDateTime } from '@/lib/format-date';
import { FEATURE_ICONS } from '@/design/ux-model';
import { tr, trValue } from '@/i18n';
import { requireAccount } from '@/lib/guest-mode';
import { DateField, TimeField } from '@/design/date-picker';
export function AppointmentsScreen(){const userId=useDataUserId();return userId?<AppointmentContent key={userId} userId={userId}/>:null;}
function AppointmentContent({userId}:{userId:string}){
 const ui=useUI(),t=useTheme();const service=useMemo(()=>appointmentService(userId),[userId]);const[rows,setRows]=useState<Appointment[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[filter,setFilter]=useState('Upcoming');
 const[cancelSave,setCancelSave]=useState(false);
 const[form,setForm]=useState<{id:string;existing:boolean;draft:AppointmentDraft}|null>(null),[confirm,setConfirm]=useState<{id:string;action:'delete'|'cancel'}|null>(null);const guard=useRef(false),epoch=useRef(0);
 const load=useCallback(async()=>{const v=++epoch.current;setLoading(true);try{const data=await service.list();if(v===epoch.current){setRows(data);setError('');void reconcileReminders(userId,data).catch(()=>{});}}catch{if(v===epoch.current)setError(tr('Appointments could not load. Check your connection or database setup.'));}finally{if(v===epoch.current)setLoading(false);}},[service,userId]);
 useFocusEffect(useCallback(()=>{void load();return()=>{epoch.current++;};},[load]));
 async function run(action:()=>Promise<unknown>){if(guard.current)return;guard.current=true;setBusy(true);setError('');try{await action();setForm(null);setConfirm(null);await load();}catch(e){setError(e instanceof Error?e.message:tr('The change was not confirmed. Refresh to check.'));}finally{guard.current=false;setBusy(false);}}
 function edit(key:keyof AppointmentDraft,value:string){setCancelSave(false);setForm(f=>f?{...f,draft:{...f.draft,[key]:value}}:f);}
 const counts=usePrepCounts(useMemo(()=>rows.slice(0,50).map(r=>r.id),[rows]));
 const visible=rows.filter(a=>filter==='Upcoming'?isUpcoming(a):!isUpcoming(a)).sort((a,b)=>filter==='Upcoming'?a.starts_at.localeCompare(b.starts_at):b.starts_at.localeCompare(a.starts_at));
 return <FeaturePage title={tr('Appointments')} subtitle={tr('Your records, not a booking service')} icon={FEATURE_ICONS.appointments}>
 <Text style={ui.caption}>{tr('Add an appointment you arranged yourself. MediLoop does not book providers or send doctor messages. Set a reminder from an appointment’s Prepare screen; reminders stay on this phone.')}</Text>
 {!!error&&<Text accessibilityRole="alert" style={ui.body}>{error}</Text>}
 {form?<Card style={{gap:14}}><Text style={ui.heading}>{form.existing?tr('Edit appointment'):tr('Add appointment')}</Text>
 {(['provider','specialty','facility','date','time','address','phone','notes'] as const).map(key=>key==='date'?<DateField key={key} label={tr('Date')} value={form.draft.date} onChange={v=>edit('date',v??'')} disabled={busy} minYear={new Date().getFullYear()-10} maxYear={new Date().getFullYear()+5}/>:key==='time'?<TimeField key={key} label={tr('Time')} value={form.draft.time} onChange={v=>edit('time',v??'')} disabled={busy}/>:<FormField key={key} label={{provider:tr('Doctor / provider'),specialty:tr('Specialty (optional)'),facility:tr('Facility (optional)'),date:tr('Date (YYYY-MM-DD)'),time:tr('Time (HH:MM, local)'),address:tr('Address (optional)'),phone:tr('Phone (optional)'),notes:tr('Notes (optional)')}[key]} value={form.draft[key]} onChangeText={v=>edit(key,v)} editable={!busy} multiline={key==='notes'} keyboardType={key==='phone'?'phone-pad':'default'} maxLength={key==='notes'?2000:key==='address'?300:key==='phone'?40:key==='facility'?160:120}/>) }
 <Text style={ui.caption}>{tr('Date and time use the current device time zone.')}</Text><View style={{gap:8}}>{STATUSES.map(status=><Button key={status} title={trValue(status[0].toUpperCase()+status.slice(1))} secondary={form.draft.status!==status} disabled={busy} onPress={()=>edit('status',status)}/>)}</View>
 <Button title={tr('Save appointment')} loading={busy} onPress={()=>{if(form.draft.status==='cancelled'){setCancelSave(true);return;}void run(()=>form.existing?service.update(form.id,form.draft):service.save(form.draft,form.id));}}/>
 {cancelSave&&form.draft.status==='cancelled'&&<><Text accessibilityRole="alert" style={ui.body}>{tr('Save this record as cancelled? This does not cancel with the provider.')}</Text><Button title={tr('Confirm cancelled status')} destructive disabled={busy} onPress={()=>void run(()=>form.existing?service.update(form.id,form.draft):service.save(form.draft,form.id))}/><Button title={tr('Keep editing')} secondary onPress={()=>setCancelSave(false)}/></>}<Button title={tr('Discard changes')} secondary disabled={busy} onPress={()=>setForm(null)}/></Card>:<Button title={tr('Add Appointment')} icon="plus" disabled={busy} onPress={()=>{if(!requireAccount())return;setForm({id:randomUUID(),existing:false,draft:{...EMPTY_APPOINTMENT}});}}/>}
 <View style={{flexDirection:'row',gap:8}}>{(['Upcoming','Past / closed'] as const).map(f=><Button key={f} title={tr(f)} secondary={filter!==f} onPress={()=>setFilter(f)}/>)}</View>
 <Button title={loading?tr('Loading appointments'):tr('Refresh')} secondary disabled={loading||busy} onPress={()=>void load()}/>
 {!loading&&!error&&!visible.length&&<Card><Text style={ui.body}>{filter==='Upcoming'?tr('No upcoming appointments.'):tr('No past or closed appointments.')}</Text></Card>}
 {visible.map(a=><Card key={a.id} style={{gap:10}}><Text style={ui.heading}>{a.provider}</Text>{counts!==null&&<Text style={{color:t.color.mintInk,fontSize:13,fontWeight:'600'}}>{prepProgress(counts?.[a.id])??tr('Not prepared yet')}</Text>}<Button title={tr('Prepare')} icon="list" onPress={()=>router.push({pathname:'/appointment-prep',params:{id:a.id}})}/>{!!a.specialty&&<Text style={ui.body}>{a.specialty}</Text>}{!!a.facility&&<Text style={ui.body}>{a.facility}</Text>}<Text style={ui.body}>{formatDateTime(a.starts_at)}</Text><Chip label={trValue(a.status[0].toUpperCase()+a.status.slice(1)).toUpperCase()}/>{!!a.address&&<Text style={ui.body}>{a.address}</Text>}{!!a.notes&&<Text style={ui.body}>{a.notes}</Text>}
 <Button title={tr('Edit')} secondary disabled={busy} onPress={()=>setForm({id:a.id,existing:true,draft:appointmentDraft(a)})}/>
 {safePhone(a.phone)&&<Button title={tr('Call provider externally')} secondary onPress={()=>void Linking.openURL('tel:'+safePhone(a.phone)).catch(()=>setError(tr('The dialer could not open.')))}/>}
 {a.status==='upcoming'&&<Button title={tr('Mark cancelled')} secondary disabled={busy} onPress={()=>setConfirm({id:a.id,action:'cancel'})}/>}
 <Button title={tr('Delete record')} destructive disabled={busy} onPress={()=>setConfirm({id:a.id,action:'delete'})}/>
 {confirm?.id===a.id&&<><Text accessibilityRole="alert" style={ui.body}>{confirm.action==='delete'?tr('Delete this saved record?'):tr('Mark this record cancelled? This does not cancel with the provider.')}</Text><Button title={tr('Confirm')} destructive loading={busy} onPress={()=>void run(()=>confirm.action==='delete'?service.remove(a.id):service.update(a.id,{...appointmentDraft(a),status:'cancelled'}))}/><Button title={tr('Keep record')} secondary disabled={busy} onPress={()=>setConfirm(null)}/></>}</Card>)}
 {rows.length===500&&<Text style={ui.caption}>{tr('Showing the most recent 500 records.')}</Text>}
 </FeaturePage>;
}
