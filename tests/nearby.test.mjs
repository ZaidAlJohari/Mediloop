import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadTypeScript } from './load-typescript.mjs';
const data = await loadTypeScript(new URL('../src/features/nearby/nearby-data.ts',import.meta.url));
const state = await loadTypeScript(new URL('../src/features/nearby/nearby-state.ts',import.meta.url));
const read = p => readFileSync(new URL('../'+p,import.meta.url),'utf8');
// Synthetic coordinates/OSM objects are isolated test fixtures, never app fallback data.
const origin = {latitude:0,longitude:0,accuracy:20};
const element = (id=1,tags={amenity:'hospital'},extra={}) => ({type:'node',id,lat:0.001,lon:0,tags,...extra});
const normalize = elements => data.normalize({elements},origin,5000);
const response = elements => new Response(JSON.stringify({elements}),{headers:{'Content-Type':'application/json'}});

test('Nearby validates coordinates, radii and internal categories before generating query',()=>{
  for(const p of [{latitude:91,longitude:0},{latitude:0,longitude:-181},{latitude:NaN,longitude:0},{latitude:'1',longitude:0}])assert.throws(()=>data.buildQuery(p,5000));
  for(const radius of [0,-1,4999,20001,Infinity])assert.throws(()=>data.buildQuery(origin,radius));
  assert.throws(()=>data.buildQuery(origin,5000,'hospital"];out;'));
  assert.throws(()=>data.buildQuery(origin,5000,'constructor'));
  const q=data.buildQuery(origin,5000);assert.match(q,/timeout:15/);assert.match(q,/maxsize:8388608/);assert.match(q,/out body center 601/);
  assert.match(q,/hospital\|clinic\|doctors\|pharmacy/);assert.match(q,/hospital\|clinic\|doctor\|pharmacy/);
});
test('Nearby emergency query adds only explicit yes evidence',()=>{
  assert.equal((data.buildQuery(origin,10000,'emergency').match(/\["emergency"="yes"\]/g)||[]).length,2);
});
test('Nearby normalizes all four supported healthcare categories',()=>{
  assert.deepEqual(normalize(['hospital','clinic','doctors','pharmacy'].map((amenity,i)=>element(i+1,{amenity}))).places.map(p=>p.category),['hospital','clinic','doctors','pharmacy']);
  assert.equal(normalize([element(1,{healthcare:'doctor'})]).places[0].category,'doctors');
});
test('Nearby rejects broad, conflicting, prototype, private and disused tags',()=>{
  const tags=[{healthcare:'yes'},{amenity:'constructor'},{healthcare:'__proto__'},{amenity:'hospital',healthcare:'pharmacy'},{amenity:'clinic',access:'private'},{amenity:'hospital',disused:'yes'}];
  assert.equal(normalize(tags.map((t,i)=>element(i+1,t))).places.length,0);
});
test('Nearby missing names/contact/address remain null with honest category fallback',()=>{
  const p=normalize([element()]).places[0];
  for(const key of ['name','address','phone','website','openingHours'])assert.equal(p[key],null);
  assert.equal(data.placeName(p),'Unnamed hospital');assert.equal(p.emergencyCapability,'unknown');
  for(const key of ['rating','reviews','waitTime','openNow'])assert.ok(!(key in p));
});
test('Nearby reads way/relation centers and skips invalid/missing positions',()=>{
  const values=[element(1,{amenity:'clinic'},{type:'way',lat:undefined,lon:undefined,center:{lat:0.002,lon:0}}),element(2,{amenity:'hospital'},{lat:undefined}),element(3,{amenity:'hospital'},{lat:999})];
  assert.deepEqual(normalize(values).places.map(p=>p.osmId),['way/1']);
});
test('Nearby Haversine distance is geographic, finite across date line and sorted',()=>{
  assert.equal(data.distance(origin,origin),0);
  assert.ok(Math.abs(data.distance(origin,{latitude:1,longitude:0})-111195)<2);
  assert.ok(data.distance({latitude:0,longitude:179.99},{latitude:0,longitude:-179.99})<2300);
  assert.deepEqual(normalize([element(1,undefined,{lat:0.03}),element(2,undefined,{lat:0.01})]).places.map(p=>p.osmId),['node/2','node/1']);
  assert.equal(data.formatDistance(0),'<10 m');assert.equal(normalize([element(1,undefined,{lat:1})]).places.length,0);
});
test('Nearby hospital names never imply emergency capability; unknown is not no',()=>{
  const p=normalize([element(1,{amenity:'hospital',name:'Emergency Test Hospital'}),element(2,{amenity:'hospital',emergency:'no'}),element(3,{amenity:'clinic',emergency:'yes'})]).places;
  assert.deepEqual(p.map(p=>p.emergencyCapability),['unknown','no','yes']);
  assert.deepEqual(data.filterPlaces(p,'emergency').map(p=>p.osmId),['node/3']);
});
test('Nearby pharmacy emergency-hours tags cannot imply emergency medical care',()=>{
  assert.equal(normalize([element(1,{amenity:'pharmacy',emergency:'yes'})]).places[0].emergencyCapability,'unknown');
});
test('Nearby deduplicates identical objects and conservative node/way equivalents',()=>{
  const node=element(1,{amenity:'clinic',name:'Fixture clinic'});
  const way=element(2,node.tags,{type:'way',center:{lat:0.001,lon:0}});
  const p=normalize([node,node,way]).places;assert.equal(p.length,1);assert.deepEqual(p[0].osmIds,['node/1','way/2']);
});
test('Nearby dedup never transfers emergency evidence or merges different categories',()=>{
  const p=normalize([element(1,{amenity:'hospital',name:'Fixture'}),element(2,{amenity:'hospital',name:'Fixture',emergency:'yes'},{type:'way',center:{lat:0.001,lon:0}}),element(3,{amenity:'pharmacy',name:'Fixture'})]).places;
  assert.equal(p.length,3);assert.equal(data.filterPlaces(p,'emergency').length,1);
});
test('Nearby OSM markup stays literal text and control characters are removed',()=>{
  assert.equal(normalize([element(1,{amenity:'clinic',name:'<b>Literal</b>\u202e'})]).places[0].name,'<b>Literal</b>');
});
test('Nearby telephone validation rejects injected schemes, extensions and multi-numbers',()=>{
  assert.equal(data.safePhone('+44 (20) 1234-5678'),'+442012345678');
  for(const p of ['911','javascript:alert(1)','+123456789;123','#123456789','123456789?x=1','123456789\n',null])assert.equal(data.safePhone(p),null);
});
test('Nearby websites require safe http(s), no credentials or local hosts',()=>{
  assert.equal(data.safeWebsite('https://example.org/care'),'https://example.org/care');
  for(const u of ['javascript:alert(1)','file:///etc/passwd','https://name:password@example.org','http://127.0.0.1','http://10.0.0.1','https://example.org\\@evil.org','//example.org','example.org',null])assert.equal(data.safeWebsite(u),null);
});
test('Nearby directions include only validated destination coordinates, not device origin',()=>{
  assert.equal(new URL(data.directionsUrl({latitude:1,longitude:2},'ios')).searchParams.get('daddr'),'1.000000,2.000000');
  const u=new URL(data.directionsUrl({latitude:1,longitude:2},'other'));assert.equal(u.searchParams.get('destination'),'1.000000,2.000000');assert.equal(u.searchParams.has('origin'),false);
  assert.throws(()=>data.directionsUrl({latitude:'1;evil',longitude:2},'ios'));
  assert.throws(()=>data.osmUrl('node/1?evil=1'));
});
test('Nearby parser rejects upstream remarks, non-arrays and oversized object lists',()=>{
  for(const body of [{elements:[],remark:'timeout'},{elements:{}},{elements:Array(602).fill(element())}])assert.throws(()=>data.normalize(body,origin,5000));
});
test('Nearby caps results honestly and bounds markers while including selection',()=>{
  const p=normalize(Array.from({length:201},(_,i)=>element(i+1))).places;
  assert.equal(p.length,200);assert.equal(normalize(Array.from({length:201},(_,i)=>element(i+1))).limited,true);
  const marks=data.markerPlaces(p,p[199].osmId);assert.equal(marks.length,80);assert.ok(marks.some(x=>x.osmId===p[199].osmId));
});
test('Nearby name/type filtering is local and does not alter distance order',()=>{
  const places=normalize([element(1,{amenity:'hospital',name:'Alpha'}),element(2,{amenity:'pharmacy',name:'Beta'})]).places;
  assert.equal(data.filterPlaces(places,'all','PHARMACIES')[0].name,'Beta');assert.equal(data.filterPlaces(places,'hospital','Beta').length,0);
});
test('Nearby deduplicates in-flight requests and caches only within TTL',async()=>{
  let calls=0,clock=10000,release;const gate=new Promise(r=>{release=r;});
  const svc=data.createNearbyService(async()=>{calls++;await gate;return response([element()]);},()=>clock);
  const a=svc.search(origin,5000),b=svc.search(origin,5000);assert.equal(a,b);release();await a;
  await svc.search(origin,5000);assert.equal(calls,1);clock+=120001;await svc.search(origin,5000);assert.equal(calls,2);svc.clear();
});
test('Nearby alternate service requires explicit action, never an automatic retry loop',async()=>{
  const urls=[];let clock=10000;const svc=data.createNearbyService(async url=>{urls.push(url);return new Response('',{status:429});},()=>clock);
  await assert.rejects(svc.search(origin,5000),{code:'overloaded'});assert.equal(urls.length,1);
  clock+=6000;await assert.rejects(svc.search(origin,5000,true),{code:'overloaded'});assert.equal(urls[1],data.ENDPOINTS[1]);svc.clear();
});
test('Nearby caps response bytes and maps malformed input to safe errors',async()=>{
  const large=data.createNearbyService(async()=>new Response('{}',{headers:{'Content-Length':'3000000'}}));await assert.rejects(large.search(origin,5000),{code:'too_large'});large.clear();
  const bad=data.createNearbyService(async()=>new Response('<html>internal error</html>'));await assert.rejects(bad.search(origin,5000),{code:'malformed'});bad.clear();
});
test('Nearby timeout aborts once and returns no fabricated fallback',async()=>{
  let calls=0;const svc=data.createNearbyService(async(_url,init)=>{calls++;return new Promise((_,reject)=>init.signal.addEventListener('abort',()=>reject(Error('private coordinates'))));},Date.now,5);
  await assert.rejects(svc.search(origin,5000),{code:'timeout'});assert.equal(calls,1);svc.clear();
});
test('Nearby clear fences late results and prevents cache reuse',async()=>{
  let release,clock=10000,calls=0;const gate=new Promise(r=>{release=r;});
  const svc=data.createNearbyService(async()=>{calls++;if(calls===1)await gate;return response([]);},()=>clock);
  const p=svc.search(origin,5000);svc.clear();release();await assert.rejects(p,{code:'cancelled'});clock+=6000;await svc.search(origin,5000);assert.equal(calls,2);svc.clear();
});
test('Nearby rapid different-area requests respect minimum spacing',async()=>{
  const svc=data.createNearbyService(async()=>response([]),()=>10000);await svc.search(origin,5000);await assert.rejects(svc.search(origin,10000),{code:'cooldown'});svc.clear();
});
function controller(overrides={}){
  let locations=0,searches=0,cleared=0;
  const c=state.createNearbyController({locate:async()=>{locations++;return origin;},search:async()=>{searches++;return normalize([]);},clear:()=>{cleared++;},...overrides});
  return {c,counts:()=>({locations,searches,cleared})};
}
test('Nearby does not locate/search on construction, category changes or initial radius choice',async()=>{
  const {c,counts}=controller();c.category('emergency');await c.radius(10000);assert.deepEqual(counts(),{locations:0,searches:0,cleared:0});
  await c.useLocation();assert.equal(counts().locations,1);assert.equal(counts().searches,1);assert.equal(c.snapshot().phase,'ready');
});
test('Nearby denied permission never triggers search and returns safe state',async()=>{
  const {c,counts}=controller({locate:async()=>{throw{code:'denied',private:'not exposed'};}});await c.useLocation();assert.equal(counts().searches,0);assert.equal(c.snapshot().error,'denied');assert.equal(c.snapshot().origin,null);
});
test('Nearby foreground adapter handles disabled services and denied permission',async()=>{
  let positions=0;const io={available:()=>true,services:async()=>false,permission:async()=>({granted:false}),position:async()=>{positions++;return origin;}};
  await assert.rejects(state.foregroundFix(io),e=>e.code==='services_disabled');io.services=async()=>true;
  await assert.rejects(state.foregroundFix(io),e=>e.code==='denied');assert.equal(positions,0);
});
test('Nearby foreground adapter handles unavailable web, approximate fix and timeout',async()=>{
  const io={available:()=>false,services:async()=>true,permission:async()=>({granted:true}),position:async()=>({...origin,accuracy:2500})};
  await assert.rejects(state.foregroundFix(io),e=>e.code==='web_unavailable');io.available=()=>true;
  assert.equal((await state.foregroundFix(io)).accuracy,2500);io.position=()=>new Promise(()=>{});
  await assert.rejects(state.foregroundFix(io,5),e=>e.code==='location_timeout');
});
test('Nearby rapid taps cannot start duplicate location/search operations',async()=>{
  let release,calls=0;const gate=new Promise(r=>{release=r;});const {c}=controller({locate:async()=>{calls++;await gate;return origin;}});
  const a=c.useLocation();await c.useLocation();release();await a;assert.equal(calls,1);
});
test('Nearby leaving/backgrounding discards origin and ignores late permission result',async()=>{
  let release;const gate=new Promise(r=>{release=r;});const {c,counts}=controller({locate:async()=>{await gate;return origin;}});
  const p=c.useLocation();c.clear();release();await p;assert.equal(counts().searches,0);assert.equal(c.snapshot().origin,null);assert.equal(c.snapshot().phase,'idle');
});
test('Nearby category switches reuse fetched results and radius changes query explicitly',async()=>{
  const {c,counts}=controller();await c.useLocation();c.category('pharmacy');assert.equal(counts().searches,1);await c.radius(10000);assert.equal(counts().searches,2);
});
test('Nearby errors remove prior results instead of pretending a refresh succeeded',async()=>{
  let fail=false;const {c}=controller({search:async()=>{if(fail)throw{code:'timeout'};return normalize([element()]);}});
  await c.useLocation();fail=true;await c.refresh();assert.equal(c.snapshot().result,null);assert.equal(c.snapshot().error,'timeout');
});
test('Nearby production uses only explicit foreground single-fix APIs',()=>{
  const source=read('src/features/nearby/nearby-location.ts');assert.match(source,/requestForegroundPermissionsAsync/);assert.match(source,/getCurrentPositionAsync/);
  assert.doesNotMatch(source,/requestBackground|watchPosition|startLocationUpdates|reverseGeocode/);
  const config=JSON.parse(read('app.json')).expo.plugins.find(p=>Array.isArray(p)&&p[0]==='expo-location')[1];
  assert.equal(config.isIosBackgroundLocationEnabled,false);assert.equal(config.isAndroidBackgroundLocationEnabled,false);assert.equal(config.locationAlwaysPermission,false);
});
test('Nearby map failures and web fallback retain list without native web import',()=>{
  assert.match(read('src/features/nearby/nearby-map.native.tsx'),/getDerivedStateFromError/);
  assert.match(read('src/features/nearby/nearby-map-fallback.tsx'),/still available in the list/);
  assert.doesNotMatch(read('src/features/nearby/nearby-map.tsx'),/react-native-maps/);
  const map=read('src/features/nearby/nearby-map-view.tsx');assert.match(map,/showsUserLocation=\{false\}/);assert.doesNotMatch(map,/onRegionChange.*search|fetch\(/);
});
test('Nearby UI hides unsafe contact actions and uses explicit emergency evidence',()=>{
  const card=read('src/features/nearby/place-card.tsx');assert.match(card,/place.phone &&/);assert.match(card,/place.website &&/);assert.match(card,/emergencyCapability === 'yes'/);
  const hub=read('src/features/nearby/emergency-hub.tsx');assert.match(hub,/local emergency services/);assert.doesNotMatch(hub,/\b(?:911|999|998|112)\b/);
  assert.match(read('src/components/home/home-dashboard.tsx'),/<EmergencyContacts \/>/);
  assert.match(read('src/components/safety/emergency-contacts.tsx'),/pathname:'\/nearby',params:\{emergency:/);
});
test('Nearby has no persistent location, logs, analytics or Supabase/AI integration',()=>{
  const source=['nearby-data.ts','nearby-location.ts','nearby-state.ts','use-nearby.ts','nearby-screen.tsx'].map(f=>read('src/features/nearby/'+f)).join('\n');
  assert.doesNotMatch(source,/AsyncStorage|localStorage|sessionStorage|console\.|getSupabase|supabase|analytics\s*[.(]|GEMINI|functions.invoke/);
  assert.match(read('src/features/medi-ai/chat-model.ts'),/include_health_context: false/);
  assert.doesNotMatch(read('src/features/medi-ai/chat-service.ts'),/nearby|expo-location/);
});
test('WHOOP remains deferred and is not invoked from Nearby',()=>{
  assert.doesNotMatch(read('supabase/config.toml'),/functions.whoop/);
  assert.doesNotMatch(read('src/features/nearby/nearby-screen.tsx'),/whoop|functions.invoke/);
});

test('Nearby provider backoff suppresses repeated overloaded requests',async()=>{
  let calls=0,clock=10000;const svc=data.createNearbyService(async()=>{calls++;return new Response('',{status:429,headers:{'Retry-After':'120'}});},()=>clock);
  await assert.rejects(svc.search(origin,5000));clock+=6000;await assert.rejects(svc.search(origin,10000),{code:'overloaded'});assert.equal(calls,1);
  clock+=120000;await assert.rejects(svc.search(origin,10000));assert.equal(calls,2);svc.clear();
});
