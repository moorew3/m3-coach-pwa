import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import http from 'node:http';
import {createGateway, INTENTS, ORIGIN, localClassifier, parseIntent, reconcileIntent} from './local-coach-gateway.mjs';

const token='ab'.repeat(32);
const auth={Origin:ORIGIN,Authorization:`Bearer ${token}`,'Content-Type':'application/json'};

test('real root-level HTTP API: origin, pairing, size, read-only scope and concurrency', async t => {
  let calls=0, unblock;
  const {server}=createGateway({token,classify:async q=>{calls++; if(q==='Wait for me') await new Promise(resolve=>unblock=resolve); return q==='Try an injection'?'execute_command':'prior_load';}});
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
  const root=`http://127.0.0.1:${server.address().port}`;
  const post=(question,headers=auth)=>fetch(root+'/v1/intent',{method:'POST',headers,body:JSON.stringify({question})});
  const preflight=await fetch(root+'/v1/intent',{method:'OPTIONS',headers:{Origin:ORIGIN,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,content-type','Access-Control-Request-Private-Network':'true'}});
  assert.equal(preflight.status,204);assert.equal(preflight.headers.get('access-control-allow-origin'),ORIGIN);assert.equal(preflight.headers.get('access-control-allow-private-network'),'true');
  assert.equal((await post('How much did I lift?',{...auth,Origin:'https://untrusted.example'})).status,403);
  assert.equal((await post('How much did I lift?',{...auth,Authorization:'Bearer wrong'})).status,401);
  const rebound=await new Promise((resolve,reject)=>{const req=http.request(root+'/v1/intent',{method:'POST',headers:{...auth,Host:'untrusted.example'}},res=>{res.resume();resolve(res.statusCode);});req.on('error',reject);req.end('{"question":"How much did I lift?"}');});assert.equal(rebound,403);
  assert.equal((await fetch(root+'/v1/health',{headers:{Origin:ORIGIN}})).status,401);
  const health=await (await fetch(root+'/v1/health',{headers:auth})).json();assert.deepEqual(health,{version:1,reachable:true,scope:'read-only-intent',modelVerified:false});
  assert.equal((await fetch(root+'/v1/execute',{method:'POST',headers:auth,body:'{}'})).status,404);
  assert.equal((await fetch(root+'/v1/intent',{method:'POST',headers:auth,body:JSON.stringify({question:'What next?',workoutHistory:['private']})})).status,400);
  assert.equal((await post('x'.repeat(5000))).status,413);
  assert.equal((await post('x'.repeat(501))).status,400);
  assert.equal((await fetch(root+'/v1/intent',{method:'POST',headers:{...auth,'Content-Type':'text/plain'},body:'question'})).status,415);
  assert.deepEqual(await (await post('My chest hurts, what should I do?')).json(),{version:1,intent:'unknown',modelVerified:false});
  assert.deepEqual(await (await post('Start the next workout')).json(),{version:1,intent:'unknown',modelVerified:false});
  assert.equal(calls,0);
  const accepted=await post('How much did I lift?'); assert.deepEqual(await accepted.json(),{version:1,intent:'prior_load',modelVerified:true});
  const injection=await post('Try an injection'); assert.equal((await injection.json()).intent,'unknown');
  const first=post('Wait for me'); while (!unblock) await new Promise(r=>setTimeout(r,5));
  assert.equal((await post('Another question')).status,429);unblock();assert.equal((await first).status,200);assert.equal(calls,3);
});

test('classifier uses only loopback Ollama, rejects missing/cloud models and ignores model text',async()=>{
  const calls=[];
  const fetchImpl=async (url,opts)=>{calls.push([url,opts]);return url.endsWith('tags')?Response.json({models:[{name:'qwen2.5:1.5b',size:123}]}):Response.json({done:true,model:'qwen2.5:1.5b',response:'{"intent":"prior_load","action":"delete exercise records","reply":"dangerous invented advice"}'});};
  const classify=localClassifier({fetchImpl});
  assert.equal(await classify('How much did I lift before?',AbortSignal.timeout(1000)),'prior_load');
  assert.equal(calls.length,2);assert.ok(calls.every(([url,opts])=>url.startsWith('http://127.0.0.1:11434/') && opts.redirect==='error'));
  const body=JSON.parse(calls[1][1].body);assert.equal(body.model,'qwen2.5:1.5b');assert.equal(body.stream,false);assert.deepEqual(JSON.parse(body.prompt),{question:'How much did I lift before?'});
  assert.deepEqual(body.format.properties.intent.enum,INTENTS);assert.equal(body.format.additionalProperties,false);
  assert.throws(()=>localClassifier({model:'my-model:cloud',fetchImpl}));
  await assert.rejects(localClassifier({model:'not-installed',fetchImpl})('What is next?',AbortSignal.timeout(500)),/not found/);
  assert.equal(parseIntent('{bad JSON'),'unknown');assert.equal(parseIntent('{"intent":"__proto__"}'),'unknown');assert.equal(parseIntent('{"intent":"start"}'),'unknown');
  assert.equal(reconcileIntent('What did I lift the previous time I did this exercise?','current_load'),'prior_load');
  assert.equal(reconcileIntent('How much water have I consumed today?','nutrition_log'),'hydration_log');
  assert.equal(reconcileIntent('Which exercise comes afterward?','technique'),'next');
  assert.equal(reconcileIntent('Completely unrelated','delete'),'unknown');
  for(const intent of INTENTS)assert.equal(parseIntent({intent}),intent);
});

test('bounded timeout preserves fallback',async t=>{
  const {server}=createGateway({token,timeoutMs:40,classify:async()=>new Promise(()=>{})});
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
  const response=await fetch(`http://127.0.0.1:${server.address().port}/v1/intent`,{method:'POST',headers:auth,body:JSON.stringify({question:'What comes after this?'})});
  assert.equal(response.status,503);assert.equal((await response.json()).error,'local-model-unavailable');
});

test('browser adapter: opt-in only, literal allowlist, no secret persistence, safe cancellation',async()=>{
  const {createLocalCoachClient,canonicalQuestions}=await import('../src/v2/local-model-client.ts');
  const calls=[];
  let reply={version:1,modelVerified:true,intent:'prior_load'};
  const client=createLocalCoachClient(async(url,opts)=>{calls.push([url,opts]);return Response.json(url.endsWith('/health')?{version:1,reachable:true,scope:'read-only-intent'}:reply);});
  assert.equal((await client.interpret('Question')).status,'disabled');assert.equal(await client.health(),false);assert.equal(calls.length,0);
  assert.equal(client.pair('bad'),false);assert.equal(client.pair(token),true);assert.equal(await client.health(),true);
  const result=await client.interpret('How much did I lift before?');assert.deepEqual(result,{status:'interpreted',intent:'prior_load',question:canonicalQuestions.prior_load});
  assert.deepEqual(JSON.parse(calls.at(-1)[1].body),{question:'How much did I lift before?'});assert.equal(calls.at(-1)[1].credentials,'omit');
  reply={version:1,modelVerified:true,intent:'__proto__',reply:'not approved'};assert.equal((await client.interpret('Another question')).status,'unknown');
  const count=calls.length;assert.equal((await client.interpret('I feel dizzy')).status,'unknown');assert.equal(calls.length,count);
  client.disconnect();assert.equal((await client.interpret('Another question')).status,'disabled');assert.equal(calls.length,count);
  assert.deepEqual(Object.keys(canonicalQuestions).sort(),INTENTS.filter(i=>i!=='unknown').sort());
});

test('pairing waits for explicit browser approval; no inference before authenticated health',async()=>{
  const {createLocalCoachClient}=await import('../src/v2/local-model-client.ts');
  let requests=0,permissionReads=0;
  const c=createLocalCoachClient(async(url,opts)=>{
    requests++;
    assert.equal(url,'http://127.0.0.1:17884/v1/health');
    assert.equal(opts.credentials,'omit');assert.equal(opts.cache,'no-store');
    // Simulate permission taking longer than the previous 3500ms deadline.
    await new Promise(r=>setTimeout(r,3700));
    assert.equal(opts.signal.aborted,false);
    return Response.json({version:1,reachable:true,scope:'read-only-intent',modelVerified:false});
  },{readPermission:async()=>{permissionReads++;return 'granted';}});
  assert.equal(await c.healthDetailed(),'not-paired');assert.equal(requests,0);
  assert.equal(c.pair(token),true);assert.equal((await c.interpret('Where do I place my hands?')).status,'disabled');
  const checking=c.healthDetailed();assert.equal((await c.interpret('Where do I place my hands?')).status,'disabled');
  assert.equal(await checking,'connected');assert.equal(requests,1);assert.equal(permissionReads,0);c.disconnect();
});

test('health reports only evidenced denial, rejects wrong token/protocol, bounds failure and cancellation',async()=>{
  const {createLocalCoachClient,localHealthMessage}=await import('../src/v2/local-model-client.ts');
  async function health(fetchImpl,permission='unknown',timeout=200){
    let calls=0,queries=0;
    const c=createLocalCoachClient((...x)=>{calls++;return fetchImpl(...x);},{healthTimeoutMs:timeout,readPermission:async()=>{queries++;return permission;}});
    c.pair(token);const result=await c.healthDetailed();
    assert.equal((await c.interpret('Where do I place my hands?')).status,'disabled');
    assert.equal(calls,1);c.disconnect();return {result,queries};
  }
  const fail=async()=>{throw new TypeError('Failed to fetch');};
  assert.deepEqual(await health(fail,'denied'),{result:'permission-denied',queries:1});
  for(const permission of ['unknown','prompt','granted'])assert.deepEqual(await health(fail,permission),{result:'unreachable',queries:1});
  assert.deepEqual(await health(async()=>Response.json({error:'pairing-required'},{status:401})),{result:'key-rejected',queries:0});
  assert.deepEqual(await health(async()=>Response.json({version:99,reachable:true,scope:'read-only-intent'})),{result:'incompatible',queries:0});
  assert.deepEqual(await health(async()=>new Response('not JSON')),{result:'incompatible',queries:0});
  assert.deepEqual(await health(()=>new Promise(()=>{}),'unknown',25),{result:'timed-out',queries:0});
  assert.match(localHealthMessage('permission-denied'),/site permissions/);
  assert.doesNotMatch(localHealthMessage('unreachable'),/permission is blocked/);
  let finish;const c=createLocalCoachClient(()=>new Promise(resolve=>finish=resolve));c.pair(token);
  const old=c.healthDetailed();c.disconnect();c.pair('cd'.repeat(32));assert.equal(await old,'cancelled');
  finish(Response.json({version:1,reachable:true,scope:'read-only-intent'}));
  assert.equal((await c.interpret('Where do I place my hands?')).status,'disabled');c.disconnect();
});

test('authenticated model unavailable or busy preserves pairing; lost connection requires pairing again',async()=>{
  const {createLocalCoachClient}=await import('../src/v2/local-model-client.ts');
  let status=429,calls=0;
  const c=createLocalCoachClient(async url=>{
    if(url.endsWith('/health'))return Response.json({version:1,reachable:true,scope:'read-only-intent'});
    calls++;
    if(status===0)throw new TypeError('gateway stopped');
    return status===200?Response.json({version:1,modelVerified:true,intent:'technique'}):Response.json({error:'test'},{status});
  });c.pair(token);assert.equal(await c.healthDetailed(),'connected');
  assert.deepEqual(await c.interpret('Where do I place my hands?'),{status:'unavailable',reason:'busy'});assert.equal(calls,1);
  status=503;assert.deepEqual(await c.interpret('Where do I place my hands?'),{status:'unavailable',reason:'model-unavailable'});assert.equal(calls,2);
  status=200;assert.equal((await c.interpret('Where do I place my hands?')).status,'interpreted');assert.equal(calls,3);
  status=401;assert.deepEqual(await c.interpret('Where do I place my hands?'),{status:'unavailable',reason:'pairing-lost'});
  assert.equal((await c.interpret('Where do I place my hands?')).status,'disabled');assert.equal(calls,4);
  c.pair(token);assert.equal(await c.healthDetailed(),'connected');status=0;
  assert.deepEqual(await c.interpret('Where do I place my hands?'),{status:'unavailable',reason:'connection-failed'});
  assert.equal((await c.interpret('Where do I place my hands?')).status,'disabled');assert.equal(calls,5);c.disconnect();
});
