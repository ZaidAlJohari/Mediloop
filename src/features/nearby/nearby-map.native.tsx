import { Component, Suspense, lazy, type PropsWithChildren } from 'react';
import { Text } from 'react-native';
import { ui } from '@/design/primitives';
import type { NearbyMapProps } from './nearby-map-types';
import { MapUnavailable } from './nearby-map-fallback';

// Lazy loading puts module initialization inside the error boundary.
const NativeMap = lazy(() => import('./nearby-map-view'));
class MapBoundary extends Component<PropsWithChildren<{ fallback: React.ReactNode }>, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
export default function NearbyMap(props: NearbyMapProps) {
  return <MapBoundary fallback={<MapUnavailable {...props} />}><Suspense fallback={<Text style={ui.body}>Loading map...</Text>}><NativeMap {...props} /></Suspense></MapBoundary>;
}
