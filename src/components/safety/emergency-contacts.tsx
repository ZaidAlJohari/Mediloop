import { useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { Button, Card, ui } from '@/design/primitives';
import { UAE_CONTACTS, UAE_EMERGENCY_SOURCE, emergencyTel } from '@/features/community/community-model';
export function EmergencyContacts(){const[expanded,setExpanded]=useState(false),[selected,setSelected]=useState<string|null>(null),[error,setError]=useState(false);
 const open=async(url:string)=>{try{await Linking.openURL(url);}catch{setError(true);}};
 return <Card style={{gap:12,padding:16}}><Button title="UAE Emergency Contacts" icon="shield" secondary onPress={()=>{setExpanded(!expanded);setSelected(null);}} />
 {expanded&&<><Text style={ui.caption}>UAE ONLY. Outside the UAE, contact your local emergency services. Calls require confirmation.</Text>
 {UAE_CONTACTS.map(c=><View key={c.number} style={{gap:8}}><Button title={`${c.label} - ${c.number}`} secondary onPress={()=>setSelected(c.number)}/>
 {selected===c.number&&<><Text accessibilityRole="alert" style={ui.body}>Call {c.label} on {c.number}? Use only for a real emergency in the UAE.</Text><Button title={`Confirm call ${c.number}`} onPress={()=>{setSelected(null);void open(emergencyTel(c.number));}}/><Button title="Cancel" secondary onPress={()=>setSelected(null)}/></>}</View>)}
 <Button title="UAE Government emergency contacts" secondary onPress={()=>void open(UAE_EMERGENCY_SOURCE)}/></>}{error&&<Text accessibilityRole="alert" style={ui.body}>Could not open the dialer or browser.</Text>}</Card>;
}
