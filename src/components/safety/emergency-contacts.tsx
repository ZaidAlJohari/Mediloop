import { useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Card, useUI } from '@/design/primitives';
import { UAE_CONTACTS, UAE_EMERGENCY_SOURCE, emergencyTel } from '@/features/community/community-model';
import { FEATURE_ICONS } from '@/design/ux-model';
import { tr, trValue } from '@/i18n';
export function EmergencyContacts(){const ui=useUI();const[expanded,setExpanded]=useState(false),[selected,setSelected]=useState<string|null>(null),[error,setError]=useState(false);
 const open=async(url:string)=>{try{await Linking.openURL(url);}catch{setError(true);}};
 return <Card style={{gap:12,padding:16}}><Button title={tr('UAE Emergency Contacts')} icon={FEATURE_ICONS.emergency} secondary onPress={()=>{setExpanded(!expanded);setSelected(null);}} />
 {!!expanded&&<><Text style={ui.caption}>{tr('UAE ONLY. Outside the UAE, contact your local emergency services. Calls require confirmation.')}</Text>
 {UAE_CONTACTS.map(c=><View key={c.number} style={{gap:8}}><Button title={tr('{service}: {number}', { service: trValue(c.label), number: c.number })} secondary onPress={()=>setSelected(c.number)}/>
 {selected===c.number&&<><Text accessibilityRole="alert" style={ui.body}>{tr('Call {service} on {number}? Use only for a real emergency in the UAE.', { service: trValue(c.label), number: c.number })}</Text><Button title={tr('Confirm call {number}', { number: c.number })} onPress={()=>{setSelected(null);void open(emergencyTel(c.number));}}/><Button title={tr('Cancel')} secondary onPress={()=>setSelected(null)}/></>}</View>)}
 <Button title={tr('Hospitals with emergency departments nearby')} icon={FEATURE_ICONS.nearby} secondary onPress={()=>router.navigate({pathname:'/nearby',params:{emergency:String(Date.now())}})}/>
 <Button title={tr('UAE Government emergency contacts')} secondary onPress={()=>void open(UAE_EMERGENCY_SOURCE)}/></>}{!!error&&<Text accessibilityRole="alert" style={ui.body}>{tr('Could not open the dialer or browser.')}</Text>}</Card>;
}
