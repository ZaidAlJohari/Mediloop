import { Component,type PropsWithChildren } from 'react';
import { View,Text } from 'react-native';
import MapView,{Marker} from 'react-native-maps';
import { ui } from '@/design/primitives';
import { DEMO_OPPORTUNITIES } from './community-model';
class MapBoundary extends Component<PropsWithChildren,{failed:boolean}>{state={failed:false};static getDerivedStateFromError(){return {failed:true};}render(){return this.state.failed?<Text style={ui.body}>Sample map unavailable. The demo card remains available.</Text>:this.props.children;}}
export default function VolunteerDemoMap(){const p=DEMO_OPPORTUNITIES[0];return <MapBoundary><View style={{height:240,borderRadius:20,overflow:'hidden'}}><MapView style={{flex:1}} initialRegion={{latitude:p.latitude,longitude:p.longitude,latitudeDelta:0.1,longitudeDelta:0.1}} showsUserLocation={false} showsPointsOfInterests={false} userInterfaceStyle="dark" accessibilityLabel="Demonstration map. Not a real opportunity location."><Marker coordinate={{latitude:p.latitude,longitude:p.longitude}} title="SAMPLE ONLY - no real event" description="Illustrative position; do not travel here for an event."/></MapView></View></MapBoundary>;}
