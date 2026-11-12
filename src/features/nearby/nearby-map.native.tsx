import { Component, Suspense, lazy, type PropsWithChildren } from 'react';
import { UIText } from '@/design/primitives';
import type { NearbyMapProps } from './nearby-map-types';
import { MapUnavailable } from './nearby-map-fallback';
import { tr } from '@/i18n';

// Lazy loading puts module initialization inside the error boundary.
const NativeMap = lazy(() => import('./nearby-map-view'));
class MapBoundary extends Component<PropsWithChildren<{ fallback: React.ReactNode }>, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
export default function NearbyMap(props: NearbyMapProps) {
  return <MapBoundary fallback={<MapUnavailable {...props} />}><Suspense fallback={<UIText>{tr('Loading map...')}</UIText>}><NativeMap {...props} /></Suspense></MapBoundary>;
}
