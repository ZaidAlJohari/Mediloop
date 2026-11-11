import { useCallback,useMemo,useState } from 'react';
import { router,useFocusEffect } from 'expo-router';
import { ScrollView,Text,View } from 'react-native';
import { useAuth } from '@/features/auth/auth-provider';
import { getSupabase } from '@/lib/supabase';
import { Button,Card,ui } from '@/design/primitives';
import { theme as t } from '@/design/tokens';
import { nearbyDates } from '@/features/home/dashboard-model';
import { localDateKey,isUpcoming,type Appointment } from './appointment-model';
export function UpcomingAppointments({now}:{now:Date}){const {session}=useAuth();const userId=session?.user.id;const[rows,setRows]=useState<Appointment[]>([]),[phase,setPhase]=useState('loading');
 useFocusEffect(useCallback(()=>{let active=true;setRows([]);setPhase('loading');if(!userId)return;void getSupabase().from('appointments').select('*').eq('user_id',userId).eq('status','upcoming').gte('starts_at',new Date().toISOString()).order('starts_at').limit(30).then(({data,error})=>{if(active){setRows(error?[]:data);setPhase(error?'error':'ready');}});return()=>{active=false;setRows([]);};},[userId]));
 const currentRows=useMemo(()=>rows.filter(row=>isUpcoming(row,now)),[rows,now]);
 const dates=useMemo(()=>new Set(currentRows.map(r=>localDateKey(r.starts_at))),[currentRows]);
 return <Card style={{gap:12,padding:16}}><Text style={ui.heading}>Upcoming</Text><Text style={ui.caption}>Your saved appointments. Device calendar not connected.</Text>
 <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>{nearbyDates(now).map(d=><View key={d.key} accessible accessibilityLabel={d.label+(dates.has(d.key)?', appointment scheduled':'')} style={{width:48,minHeight:72,alignItems:'center',padding:6,borderRadius:12,backgroundColor:d.today?t.color.accent:t.color.elevated}}><Text style={[ui.caption,d.today&&{color:t.color.background}]}>{d.weekday}</Text><Text style={[ui.heading,d.today&&{color:t.color.background}]}>{d.day}</Text>{dates.has(d.key)&&<Text style={{color:d.today?t.color.background:t.color.accent,fontSize:10}}>EVENT</Text>}</View>)}</ScrollView>
 {phase==='loading'?<Text style={ui.body}>Loading appointments...</Text>:phase==='error'?<Text style={ui.body}>Appointments unavailable. Open the manager to retry.</Text>:currentRows.length?currentRows.slice(0,2).map(a=><View key={a.id} style={{gap:4}}><Text style={ui.heading}>{a.provider}</Text><Text style={ui.caption}>{new Date(a.starts_at).toLocaleString()}{a.facility?' - '+a.facility:''}</Text></View>):<Text style={ui.body}>No upcoming appointments.</Text>}
 <Button title="Manage appointments" secondary onPress={()=>router.navigate('/appointments')}/></Card>;
}
