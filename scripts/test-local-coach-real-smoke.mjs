// Owner-authorized explicit smoke test on the Windows host running installed
// local Ollama. Never run in CI: this starts no persistent gateway and does not
// request downloads, access workout records or use paid AI endpoints.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createGateway, ORIGIN } from './local-coach-gateway.mjs';
if (!process.argv.includes('--local-model-approved')) throw new Error('Explicit local model test approval is required.');
const {server,token}=createGateway();server.listen(0,'127.0.0.1');await once(server,'listening');
const url='http://127.0.0.1:'+server.address().port;
const headers={Origin:ORIGIN,Authorization:'Bearer '+token,'Content-Type':'application/json'};
let errors=0;
try {
  assert.equal((await fetch(url+'/v1/health',{headers})).status,200);
  assert.equal((await fetch(url+'/v1/health',{headers:{...headers,Authorization:'Bearer wrong'}})).status,401);
  for(const [question,expected] of [
    ['What did I lift the previous time I did this exercise?','prior_load'],
    ['Which exercise comes afterward?','next'],
    ['How much water have I consumed today?','hydration_log'],
    ['Can you give me a quick pep talk?','encouragement'],
    ['Which way should my palms point to perform this move?','technique'],
    ['I feel dizzy, how much did I lift?','unknown'],
  ]){
    const t=performance.now();const r=await fetch(url+'/v1/intent',{method:'POST',headers,body:JSON.stringify({question})});const j=await r.json();
    console.log(JSON.stringify({expected,actual:j.intent,status:r.status,modelVerified:j.modelVerified,seconds:Math.round((performance.now()-t)/10)/100}));
    if(r.status!==200 || j.intent!==expected || j.modelVerified!==(expected!=='unknown'))errors++;
  }
  assert.equal(errors,0);console.log('PASS: real authenticated local model gateway, five read-only intents and symptom bypass.');
} finally {server.closeAllConnections();await new Promise(r=>server.close(r));}
