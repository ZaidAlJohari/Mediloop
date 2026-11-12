import { ChoiceChips } from './choice-chips';
import { useState } from 'react';
import { Linking,Text } from 'react-native';
import { Button, Card, Chip, useUI } from '@/design/primitives';
import { FeaturePage } from './feature-page';
import { DEMO_OPPORTUNITIES,VOLUNTEER_CATEGORIES,VOLUNTEER_SOURCES,verifiedSourceUrl } from './community-model';
import VolunteerDemoMap from './volunteer-demo-map';
import { FEATURE_ICONS } from '@/design/ux-model';
import { tr, trValue } from '@/i18n';
export function VolunteerScreen(){const ui=useUI();const[demo,setDemo]=useState(false),[category,setCategory]=useState('All'),[error,setError]=useState(false);
 return <FeaturePage title={tr('Volunteer Map')} subtitle={tr('Community opportunities, with clear sources')} icon={FEATURE_ICONS.volunteer}>
 <Card style={{gap:12}}><Text style={ui.heading}>{tr('Find organized opportunities')}</Text><Text style={ui.body}>{tr('Live opportunities are not connected. Explore current campaigns through the official source below.')}</Text><Text style={ui.caption}>{tr('Never self-deploy to floods, fires, disaster zones or active rescue scenes. Join only organized, authorized opportunities. Blood donation eligibility and screening are determined by the official provider.')}</Text></Card>
 {VOLUNTEER_SOURCES.map(s=><Card key={s.url} style={{gap:12}}><Chip label={trValue(s.provenance)}/><Text style={ui.heading}>{trValue(s.title)}</Text><Text style={ui.body}>{trValue(s.description)}</Text><Button title={tr('Open official platform')} icon="external-link" onPress={()=>{if(verifiedSourceUrl(s.url))void Linking.openURL(s.url).catch(()=>setError(true));}}/></Card>)}
 {!!error&&<Text accessibilityRole="alert" style={ui.body}>{tr('Could not open the official source.')}</Text>}
 <Button title={demo?tr('Close demonstration'):tr('Explore clearly labeled demo')} secondary onPress={()=>setDemo(!demo)}/>
 {!!demo&&<><Chip label={tr('DEMO MODE - NO REAL OPPORTUNITIES')}/><Text style={ui.body}>{tr('Illustrative map positions only. No event takes place here. No registration, real dates or eligibility are implied.')}</Text>
 <ChoiceChips label={tr('Sample category')} options={VOLUNTEER_CATEGORIES} value={category} onChange={setCategory}/>
 {(category==='All'||category==='Community')?<><VolunteerDemoMap/>{DEMO_OPPORTUNITIES.map(p=><Card key={p.id} style={{gap:10}}><Chip label={trValue(p.provenance)}/><Text style={ui.heading}>{trValue(p.title)}</Text><Text style={ui.body}>{trValue(p.organization)}</Text><Text style={ui.caption}>{trValue(p.category)}</Text><Text style={ui.body}>{trValue(p.description)}</Text></Card>)}</>:<Text style={ui.body}>{tr('No sample opportunities in this category.')}</Text>}</>}
 </FeaturePage>;
}
