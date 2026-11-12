import { Component,type PropsWithChildren } from 'react';
import { View } from 'react-native';
import { useThemePreference } from '@/design/theme';
import MapView,{Marker} from 'react-native-maps';
import { UIText } from '@/design/primitives';
import { DEMO_OPPORTUNITIES } from './community-model';
import { tr } from '@/i18n';
class MapBoundary extends Component<PropsWithChildren,{failed:boolean}>{state={failed:false};static getDerivedStateFromError(){return {failed:true};}render(){return this.state.failed?<UIText>{tr('Sample map unavailable. The demo card remains available.')}</UIText>:this.props.children;}}
export default function VolunteerDemoMap(){const {scheme}=useThemePreference();const p=DEMO_OPPORTUNITIES[0];return <MapBoundary><View style={{height:240,borderRadius:20,overflow:'hidden'}}><MapView style={{flex:1}} initialRegion={{latitude:p.latitude,longitude:p.longitude,latitudeDelta:0.1,longitudeDelta:0.1}} showsUserLocation={false} showsPointsOfInterests={false} userInterfaceStyle={scheme} accessibilityLabel={tr('Demonstration map. Not a real opportunity location.')}><Marker coordinate={{latitude:p.latitude,longitude:p.longitude}} title={tr('SAMPLE ONLY - no real event')} description={tr('Illustrative position; do not travel here for an event.')}/></MapView></View></MapBoundary>;}
