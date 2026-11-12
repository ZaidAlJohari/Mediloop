// Web map: Leaflet + OpenStreetMap tiles, loaded only when this screen opens (pinned version with
// Subresource Integrity). If it can't load (offline, blocked), the list below still works.
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Text, View } from 'react-native';
import { makeStyles, useTheme } from '@/design/theme';
import { useUI } from '@/design/primitives';
import { tr } from '@/i18n';
import type { VolunteerMapProps } from './volunteer-map-types';
import { pinColor } from './volunteer-map-colors';

/* eslint-disable @typescript-eslint/no-explicit-any */
let loading: Promise<any> | null = null;
function loadLeaflet(): Promise<any> {
  const w = window as any;
  if (w.L) return Promise.resolve(w.L);
  loading ??= new Promise((resolve, reject) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    css.integrity = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='; css.crossOrigin = '';
    const js = document.createElement('script');
    js.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    js.integrity = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo='; js.crossOrigin = '';
    js.onload = () => (w.L ? resolve(w.L) : reject(new Error('leaflet')));
    js.onerror = () => { loading = null; reject(new Error('leaflet')); };
    document.head.appendChild(css); document.head.appendChild(js);
  });
  return loading;
}

export default function VolunteerMap({ origin, items, selected, onSelect }: VolunteerMapProps) {
  const t = useTheme(), s = useS(), ui = useUI();
  const host = useRef<ComponentRef<typeof View>>(null);
  const map = useRef<any>(null), layer = useRef<any>(null), leaflet = useRef<any>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    loadLeaflet().then(L => {
      const el = host.current as unknown as HTMLElement | null;
      if (!alive || !el) return;
      leaflet.current = L;
      map.current = L.map(el, { zoomControl: true, attributionControl: true, scrollWheelZoom: false });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors' }).addTo(map.current);
      layer.current = L.layerGroup().addTo(map.current);
      setReady(true);
    }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; map.current?.remove(); map.current = null; };
  }, []);
  useEffect(() => {
    const L = leaflet.current;
    if (!ready || !L || !map.current) return;
    layer.current.clearLayers();
    const points: [number, number][] = [[origin.latitude, origin.longitude]];
    L.circleMarker([origin.latitude, origin.longitude], { radius: 6, color: '#FFFFFF', weight: 2, fillColor: t.color.ink, fillOpacity: 1 })
      .bindTooltip(tr('Search origin')).addTo(layer.current);
    for (const o of items) {
      if (o.latitude === null || o.longitude === null) continue;
      const on = o.id === selected;
      points.push([o.latitude, o.longitude]);
      L.circleMarker([o.latitude, o.longitude], { radius: on ? 10 : 7, color: '#FFFFFF', weight: 2, fillColor: pinColor(t, o, on), fillOpacity: 0.95 })
        .bindTooltip(o.title || tr('Unnamed place')).on('click', () => onSelect(o.id)).addTo(layer.current);
    }
    const focus = items.find(o => o.id === selected && o.latitude !== null);
    if (focus) map.current.setView([focus.latitude, focus.longitude], 15);
    else if (points.length > 1) map.current.fitBounds(points, { padding: [28, 28], maxZoom: 14 });
    else map.current.setView(points[0], 11);
  }, [ready, items, selected, origin.latitude, origin.longitude, t, onSelect]);
  if (failed) return <View style={[s.frame, s.center]}><Text style={ui.body}>{tr('The map could not load. All opportunities are listed below.')}</Text></View>;
  return <View ref={host} style={s.frame} accessibilityLabel={tr('Volunteer map. All opportunities are also listed below.')} />;
}
const useS = makeStyles(t => ({
  frame: { height: 320, overflow: 'hidden', borderRadius: t.radius.card, borderWidth: 1, borderColor: t.color.border, backgroundColor: t.color.elevated, zIndex: 0 },
  center: { alignItems: 'center', justifyContent: 'center', padding: 24 },
}));
