import { useCallback,useMemo,useState } from 'react';
import { router,useFocusEffect } from 'expo-router';
import { ScrollView,Text,View } from 'react-native';
import { useAuth } from '@/features/auth/auth-provider';
import { getSupabase } from '@/lib/supabase';
import { Button, Card, Icon, useUI } from '@/design/primitives';
import { MotionPressable } from '@/design/motion';
import { prepProgress, type PrepCounts } from './prep-model';
import { usePrepCounts } from './use-prep-counts';
import { makeStyles, useTheme } from '@/design/theme';
import { nearbyDates } from '@/features/home/dashboard-model';
import { localDateKey,isUpcoming,type Appointment } from './appointment-model';
import { formatDateTime } from '@/lib/format-date';
import { tr } from '@/i18n';
export type UpcomingState={rows:Appointment[];phase:'loading'|'ready'|'error'};
// Caller-owned, real upcoming records only. Reloads on focus; cleared on blur.
export function useUpcomingAppointments(now:Date):UpcomingState{const {session}=useAuth();const userId=session?.user.id;const[rows,setRows]=useState<Appointment[]>([]),[phase,setPhase]=useState<UpcomingState['phase']>('loading');
 useFocusEffect(useCallback(()=>{let active=true;setRows([]);setPhase('loading');if(!userId)return;void getSupabase().from('appointments').select('*').eq('user_id',userId).eq('status','upcoming').gte('starts_at',new Date().toISOString()).order('starts_at').limit(30).then(({data,error})=>{if(active){setRows(error?[]:data);setPhase(error?'error':'ready');}});return()=>{active=false;setRows([]);};},[userId]));
 const currentRows=useMemo(()=>rows.filter(row=>isUpcoming(row,now)),[rows,now]);
 return {rows:currentRows,phase};
}
export function UpcomingAppointments({now,appointments,counts:supplied}:{now:Date;appointments:UpcomingState;counts?:Record<string,PrepCounts>|null}){const t=useTheme(),s=useSStyles(),ui=useUI();const {rows:currentRows,phase}=appointments;
 const shown=useMemo(()=>currentRows.slice(0,2),[currentRows]);const loaded=usePrepCounts(useMemo(()=>shown.map(a=>a.id),[shown]));const counts=supplied!==undefined?supplied:loaded;
 const dates=useMemo(()=>new Set(currentRows.map(r=>localDateKey(r.starts_at))),[currentRows]);
 return <Card style={{gap:12,padding:18}}><Text style={ui.heading}>{tr('Upcoming')}</Text><Text style={ui.caption}>{tr('Your saved appointments. Device calendar not connected.')}</Text>
 <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>{nearbyDates(now).map(d=><View key={d.key} accessible accessibilityLabel={dates.has(d.key)?tr('{day}, appointment scheduled', { day: d.label }):d.label} style={[s.day,d.today&&s.today]}><Text style={[ui.caption,d.today&&{color:t.color.onAccent}]}>{d.weekday}</Text><Text style={[s.date,d.today&&{color:t.color.onAccent}]}>{d.day}</Text>{dates.has(d.key)?<View style={[s.mark,d.today&&{backgroundColor:t.brand.mint}]}/>:<View style={s.empty}/>}</View>)}</ScrollView>
 {phase==='loading'?<Text style={ui.body}>{tr('Loading appointments...')}</Text>:phase==='error'?<Text style={ui.body}>{tr('Appointments unavailable. Open the manager to retry.')}</Text>:shown.length?shown.map(a=>{const progress=counts?prepProgress(counts[a.id]):null;return <MotionPressable key={a.id} accessibilityRole="button" accessibilityLabel={tr('Prepare for {provider}', { provider: a.provider })} onPress={()=>router.push({pathname:'/appointment-prep',params:{id:a.id}})} style={({pressed})=>[s.appt,pressed&&{opacity:0.7}]}><View style={{flex:1,gap:4}}><Text style={ui.heading}>{a.provider}</Text><Text style={ui.caption}>{formatDateTime(a.starts_at)}{a.facility?' · '+a.facility:''}</Text>{counts!==null&&<Text style={s.progress}>{progress??tr('Not prepared yet')}</Text>}</View><Icon name="arrow-right" size={18}/></MotionPressable>;}):<Text style={ui.body}>{tr('No upcoming appointments.')}</Text>}
 <Button title={tr('Manage appointments')} secondary onPress={()=>router.navigate('/appointments')}/></Card>;
}
const useSStyles = makeStyles(t => ({
 day:{width:46,minHeight:76,alignItems:'center',gap:4,paddingVertical:8,borderRadius:23,backgroundColor:t.color.elevated},
 today:{backgroundColor:t.color.ink},
 date:{color:t.color.text,fontSize:20,fontWeight:'700',fontVariant:['tabular-nums']},
 mark:{width:6,height:6,borderRadius:3,backgroundColor:t.color.accent},
 empty:{width:6,height:6},
 appt:{flexDirection:'row',alignItems:'center',gap:10,minHeight:48},
 progress:{color:t.color.mintInk,fontSize:13,fontWeight:'600'},
}));
