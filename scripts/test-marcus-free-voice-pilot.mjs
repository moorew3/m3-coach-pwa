import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import {createMarcusFreePilot,FREE_MODEL,MARCUS_VOICE_ID,PILOT_TEXT,PILOT_URL} from './marcus-free-voice-pilot.mjs';
import {createGateway,ORIGIN} from './local-coach-gateway.mjs';
import {createLocalCoachClient} from '../src/v2/local-model-client.ts';

const samples=Buffer.from([0,0,20,0,236,255,0,0]);
const audio=()=>new Response(samples,{headers:{'content-type':'application/octet-stream','x-audio-sample-rate':'24000','x-audio-channels':'1'}});
const token='ab'.repeat(32);
const auth={'Origin':ORIGIN,'Authorization':'Bearer '+token,'Content-Type':'application/json'};

test('disabled by default and missing credentials cause zero requests',async()=>{
 let calls=0;const fetchImpl=async()=>{calls++;return audio();};
 for(const opts of [{},{enabled:true},{apiKey:'test-secret'}]){
   const p=createMarcusFreePilot({...opts,fetchImpl});assert.equal(p.available(),false);
   assert.equal((await p.render()).status,'disabled');
 }
 assert.equal(calls,0);
});
test('pins exact approved voice and free model, outputs a valid bounded WAV, caps attempts',async()=>{
 let calls=0;const p=createMarcusFreePilot({enabled:true,apiKey:'test-secret',fetchImpl:async(url,o)=>{
   calls++;assert.equal(url,PILOT_URL);assert.equal(o.redirect,'error');
   assert.equal(o.headers['X-Api-Key'],'test-secret');
   const b=JSON.parse(o.body);assert.deepEqual(b,{model:FREE_MODEL,voice_id:MARCUS_VOICE_ID,text:PILOT_TEXT,language:'en',with_timestamps:false,output_format:{encoding:'pcm',sample_rate_hertz:24000,num_channels:1,bit_depth:16}});
   return audio();
 }});
 for(let i=0;i<3;i++){const r=await p.render();assert.equal(r.status,'ready');assert.equal(r.wav.toString('ascii',0,4),'RIFF');assert.equal(r.wav.readUInt32LE(24),24000);assert.deepEqual(r.wav.subarray(44),samples);}
 assert.equal(p.available(),false);assert.equal((await p.render()).status,'exhausted');assert.equal(calls,3);
});
test('provider exhaustion/auth failure never retries or falls back to another model',async()=>{
 for(const status of [402,401,403]){
   let calls=0;const p=createMarcusFreePilot({enabled:true,apiKey:'test-secret',fetchImpl:async()=>{calls++;return new Response('',{status});}});
   assert.equal((await p.render()).status,status===402?'exhausted':'key-rejected');
   assert.equal((await p.render()).status,'exhausted');assert.equal(calls,1);
 }
});
test('failed/busy/invalid/oversized responses never substitute speech',async()=>{
 for(const [make,expected] of [
   [()=>new Response('',{status:429}),'busy'],
   [()=>new Response('',{status:500}),'unavailable'],
   [()=>new Response('{"error":"unexpected"}',{headers:{'content-type':'application/json','x-audio-sample-rate':'24000','x-audio-channels':'1'}}),'unavailable'],
   [()=>new Response(new Uint8Array(512*1024+2),{headers:{'x-audio-sample-rate':'24000','x-audio-channels':'1'}}),'unavailable'],
   [()=>{throw new Error('network');},'unavailable'],
 ]){
   let calls=0;const p=createMarcusFreePilot({enabled:true,apiKey:'test-secret',fetchImpl:async()=>{calls++;return make();}});
   assert.equal((await p.render()).status,expected);assert.equal(calls,1);
 }
});
test('concurrent render and cancellation cannot initiate another call',async()=>{
 let calls=0,finish;
 const p=createMarcusFreePilot({enabled:true,apiKey:'test-secret',fetchImpl:async()=>{calls++;return new Promise(r=>finish=r);}});
 const controller=new AbortController();const first=p.render(controller.signal);
 assert.equal((await p.render()).status,'busy');assert.equal(calls,1);
 controller.abort();finish(audio());assert.equal((await first).status,'cancelled');
 assert.equal((await p.render(controller.signal)).status,'cancelled');assert.equal(calls,1);
});
test('existing paired origin only; explicit fixed pilot rejects arbitrary text and preserves local interpretation',async t=>{
 let calls=0;const p=createMarcusFreePilot({enabled:true,apiKey:'test-secret',fetchImpl:async()=>{calls++;return audio();}});
 const {server}=createGateway({token,voicePilot:p,classify:async()=>'rest'});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
 const url='http://127.0.0.1:'+server.address().port+'/v1/';
 const post=(payload,headers=auth)=>fetch(url+'voice-pilot',{method:'POST',headers,body:JSON.stringify(payload)});
 assert.equal((await post({confirmFreeVoiceTest:true},{...auth,Origin:'https://untrusted.example'})).status,403);
 assert.equal((await post({confirmFreeVoiceTest:true},{...auth,Authorization:'Bearer wrong'})).status,401);
 assert.equal((await post({confirmFreeVoiceTest:true,text:'private health data'})).status,400);
 assert.equal((await post({confirmFreeVoiceTest:false})).status,400);
 assert.equal(calls,0);
 const health=await fetch(url+'health',{headers:auth});assert.equal((await health.json()).freeVoicePilot,true);
 const response=await post({confirmFreeVoiceTest:true});assert.equal(response.status,200);
 assert.equal(response.headers.get('cache-control'),'no-store');assert.equal(response.headers.get('content-type'),'audio/wav');
 assert.equal(Buffer.from(await response.arrayBuffer()).toString('ascii',0,4),'RIFF');
 assert.equal(calls,1);
 const local=await fetch(url+'intent',{method:'POST',headers:auth,body:JSON.stringify({question:'How long is my break?'})});
 assert.equal((await local.json()).intent,'rest');assert.equal(calls,1);
});
test('browser client only requests pilot after verified advertised capability; returns actual audio blob',async()=>{
 const requests=[];
 const p=createMarcusFreePilot({enabled:true,apiKey:'test-secret',fetchImpl:async()=>audio()});
 const wav=(await p.render()).wav;
 const c=createLocalCoachClient(async(url,opts)=>{
   requests.push([url,opts]);
   if(url.endsWith('/health'))return Response.json({version:1,reachable:true,scope:'read-only-intent',freeVoicePilot:true});
   assert.equal(url,'http://127.0.0.1:17884/v1/voice-pilot');assert.deepEqual(JSON.parse(opts.body),{confirmFreeVoiceTest:true});
   return new Response(wav,{headers:{'content-type':'audio/wav'}});
 });
 assert.equal((await c.generateVoicePilot()).status,'disabled');assert.equal(requests.length,0);
 c.pair(token);assert.equal((await c.generateVoicePilot()).status,'disabled');assert.equal(requests.length,0);
 assert.equal(await c.health(),true);assert.equal(c.hasVoicePilot(),true);
 const r=await c.generateVoicePilot();assert.equal(r.status,'ready');assert.equal(r.audio.size,wav.length);
 c.disconnect();assert.equal((await c.generateVoicePilot()).status,'disabled');assert.equal(requests.length,2);
});
test('older gateway stays compatible and never makes pilot call',async()=>{
 let calls=0;const c=createLocalCoachClient(async()=>{calls++;return Response.json({version:1,reachable:true,scope:'read-only-intent'});});
 c.pair(token);assert.equal(await c.health(),true);assert.equal(c.hasVoicePilot(),false);
 assert.equal((await c.generateVoicePilot()).status,'disabled');assert.equal(calls,1);
});
