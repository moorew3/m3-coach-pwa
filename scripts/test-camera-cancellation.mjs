import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const target = path.resolve(process.argv[2]);
const data = text => 'data:text/javascript,' + encodeURIComponent(text);
registerHooks({ resolve(spec, ctx, next) {
  if (ctx.parentURL?.includes('/camera.ts')) {
    const stubs = {
      './analysis': 'export class MoveAnalyzer { constructor(pattern) { this.pattern=pattern } push() { return null } }; export const emptyMetrics=pattern=>({pattern,confidence:0});',
      './gestures': 'export class GestureReader { reset(){} read(){return null} }',
      'react': 'export const useSyncExternalStore=(subscribe,getSnapshot)=>getSnapshot();',
      '@mediapipe/tasks-vision': 'export const FilesetResolver={forVisionTasks:(...a)=>globalThis.__mock.fileset(...a)}; export const PoseLandmarker={createFromOptions:(...a)=>globalThis.__mock.pose(...a)}; export const GestureRecognizer={createFromOptions:(...a)=>globalThis.__mock.hands(...a)};',
    };
    if (Object.hasOwn(stubs,spec)) return {url:data(stubs[spec]),shortCircuit:true};
  }
  return next(spec,ctx);
}});
const camera = await import(pathToFileURL(target));
const deferred = () => { let resolve,reject; const promise = new Promise((a,b)=>{resolve=a;reject=b}); return {promise,resolve,reject} };
const track = id => ({id, stopped:0, stop(){this.stopped++}, getSettings(){return {deviceId:id}}, readyState:'live', enabled:true, muted:false});
const media = id => { const t=track(id); return {id,t,getTracks:()=>[t],getVideoTracks:()=>[t]} };
const model = () => ({closed:0,close(){this.closed++}});
const nextTick = () => new Promise(resolve=>setImmediate(resolve));
async function until(predicate) { for(let i=0;i<100;i++){ if(predicate())return; await nextTick() } throw Error('fixture did not advance') }
function fixture(){
  const models=[],streams=[], calls=[]; let rafRequests=0, canceled=[];
  globalThis.requestAnimationFrame=()=>++rafRequests;
  globalThis.cancelAnimationFrame=id=>canceled.push(id);
  const v={srcObject:null,play:async()=>{},paused:false,readyState:4,currentTime:0};
  const defaultOpen=async()=>{const s=media('camera-'+streams.length);streams.push(s);return s};
  let open=defaultOpen;
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{
    getUserMedia:(...a)=>{calls.push('open');return open(...a)},
    enumerateDevices:async()=>[],
  }}});
  globalThis.window={localStorage:{getItem:()=>null,setItem(){},removeItem(){}}};
  globalThis.__mock={
    fileset:async()=>{calls.push('fileset');return {}},
    pose:async(_opts,{baseOptions:{delegate}})=>{calls.push('pose-'+delegate);const m=model();models.push(m);return m},
    hands:async(_opts,{baseOptions:{delegate}})=>{calls.push('hands-'+delegate);const m=model();models.push(m);return m},
  };
  camera.stopCamera();
  camera.attachVideo(v);
  return {v,models,streams,calls,open:fn=>open=fn,raf:()=>rafRequests,state:()=>camera.useCamera().status};
}
const tests=[
 ['late permission grant stops stream',async()=>{const f=fixture(), d=deferred(), s=media('old'); f.open(()=>d.promise); const p=camera.startCamera(null,'');camera.stopCamera();d.resolve(s);await p;assert.equal(f.state(),'off');assert.equal(s.t.stopped,1);assert.equal(f.v.srcObject,null);assert.equal(f.calls.includes('fileset'),false);assert.equal(f.raf(),0)}],
 ['late permission denial does not override off state',async()=>{const f=fixture(), d=deferred();f.open(()=>d.promise);const p=camera.startCamera(null,'');camera.stopCamera();d.reject(Object.assign(Error('denied'),{name:'NotAllowedError'}));await p;assert.equal(f.state(),'off');assert.equal(f.calls.length,1)}],
 ['cancelled remembered device does not launch fallback',async()=>{const f=fixture(), d=deferred();f.open(()=>d.promise);const p=camera.startCamera(null,'removable');camera.stopCamera();d.reject(Object.assign(Error('missing'),{name:'NotFoundError'}));await p;assert.equal(f.state(),'off');assert.equal(f.calls.filter(x=>x==='open').length,1)}],
 ['late grant cannot replace newer stream',async()=>{const f=fixture(), old=deferred(), a=media('old'),b=media('new');let n=0;f.open(()=>++n===1?old.promise:Promise.resolve(b));const p=camera.startCamera(null,'');camera.stopCamera();await camera.startCamera(null,'');assert.equal(f.state(),'live');old.resolve(a);await p;assert.equal(f.state(),'live');assert.equal(f.v.srcObject,b);assert.equal(a.t.stopped,1);assert.equal(b.t.stopped,0);assert.equal(f.raf(),1)}],
 ['stop during native video play does not load models',async()=>{const f=fixture(), d=deferred();f.v.play=()=>d.promise;const p=camera.startCamera(null,'');await until(()=>f.v.srcObject!==null);camera.stopCamera();d.resolve();await p;assert.equal(f.state(),'off');assert.equal(f.calls.includes('fileset'),false);assert.equal(f.raf(),0)}],
 ['late pose model closes and hands never load',async()=>{const f=fixture(),d=deferred(),m=model();__mock.pose=()=>{f.calls.push('pending-pose');return d.promise};const p=camera.startCamera(null,'');await until(()=>f.calls.includes('pending-pose'));camera.stopCamera();d.resolve(m);await p;assert.equal(f.state(),'off');assert.equal(m.closed,1);assert.equal(f.calls.some(x=>x.startsWith('hands-')),false);assert.equal(f.raf(),0)}],
 ['late hands model closes both resources',async()=>{const f=fixture(),d=deferred(),m=model();__mock.hands=()=>{f.calls.push('pending-hands');return d.promise};const p=camera.startCamera(null,'');await until(()=>f.calls.includes('pending-hands'));camera.stopCamera();d.resolve(m);await p;assert.equal(f.state(),'off');assert.equal(f.models[0].closed,1);assert.equal(m.closed,1);assert.equal(f.raf(),0)}],
 ['GPU partial failure cleans pose before CPU fallback',async()=>{const f=fixture(),orig=__mock.hands;__mock.hands=async(a,b)=>{if(b.baseOptions.delegate==='GPU')throw Error('GPU unavailable');return orig(a,b)};await camera.startCamera(null,'');assert.equal(f.state(),'live');assert.equal(f.models[0].closed,1);assert.equal(f.models.length,3);assert.equal(f.models[1].closed,0);camera.stopCamera();assert.equal(f.models[1].closed,1);assert.equal(f.models[2].closed,1)}],
 ['stale hands completion cannot replace newer model or loop',async()=>{const f=fixture(),d=deferred(),late=model(),orig=__mock.hands;let n=0;__mock.hands=(a,b)=>{if(++n===1){f.calls.push('pending-hands');return d.promise}return orig(a,b)};const p=camera.startCamera(null,'');await until(()=>f.calls.includes('pending-hands'));camera.stopCamera();await camera.startCamera(null,'');assert.equal(f.state(),'live');const newStream=f.v.srcObject;d.resolve(late);await p;assert.equal(f.state(),'live');assert.equal(f.models[0].closed,1);assert.equal(late.closed,1);assert.equal(f.models[1].closed,0);assert.equal(f.models[2].closed,0);assert.equal(f.v.srcObject,newStream);assert.equal(f.raf(),1)}],
 ['normal start/stop cleans stream and both models',async()=>{const f=fixture();await camera.startCamera(null,'');assert.equal(f.state(),'live');assert.equal(f.raf(),1);assert.equal(f.v.srcObject,f.streams[0]);camera.stopCamera();assert.equal(f.state(),'off');assert.equal(f.v.srcObject,null);assert.equal(f.streams[0].t.stopped,1);assert.deepEqual(f.models.map(m=>m.closed),[1,1])}],
];
let failed=0;for(const [name,fn] of tests){try{await fn();console.log('PASS',name)}catch(e){failed++;console.log('FAIL',name, '—',e.message.split('\n')[0])}finally{camera.stopCamera();camera.attachVideo(null)}}
console.log(tests.length-failed+'/'+tests.length+' passed');process.exitCode=failed?1:0;
