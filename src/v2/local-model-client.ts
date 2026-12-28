/** Optional same-computer Flex helper. No automatic network request, storage,
 * provider metered calls or arbitrary model text; a separately configured fixed
 * no-charge Marcus pilot is explicit and never receives user text; the pairing key is memory-only.
 * Never use a classification to execute an action or bypass symptom handling. */
export const FLEX_LOCAL_ORIGIN = 'https://m3-coach-v2-visual-production.up.railway.app';
export const FLEX_LOCAL_INTENT_URL = 'http://127.0.0.1:17884/v1/intent';
export const FLEX_LOCAL_HEALTH_URL = 'http://127.0.0.1:17884/v1/health';
const FLEX_LOCAL_VOICE_PILOT_URL = 'http://127.0.0.1:17884/v1/voice-pilot';
export type VoicePilotResult = {status:'ready';audio:Blob}|{status:'disabled'|'exhausted'|'busy'|'unavailable'};
export const canonicalQuestions = {
  prior_load: 'What weight did I use last time?',
  current_target: 'How many reps and sets?',
  current_load: 'Is this weight too heavy?',
  next: 'What is next?',
  rest: 'How much time left for rest?',
  technique: 'Explain the exercise technique.',
  form: 'How does my form look?',
  nutrition_log: 'Nutrition update',
  hydration_log: 'How much water did I drink?',
  encouragement: 'Encourage me',
  combat_rounds: 'How many rounds?',
  repeat: 'Repeat',
} as const;
type Intent = keyof typeof canonicalQuestions;
const conservativeGate = /\b(?:pain\w*|hurt\w*|numb\w*|dizz\w*|faint\w*|injur\w*|swelling|chest pressure|breathless|cannot breathe|can['’]t breathe|shortness of breath|emergency|stop|pause|resume|start|skip|delete|forget|save|set weight|set reps|log)\b/i;
export type LocalModelFailure = 'busy'|'model-unavailable'|'pairing-lost'|'connection-failed';
export type LocalModelResult = { status:'interpreted'; question:string; intent:Intent } |
  { status:'unavailable'; reason?:LocalModelFailure } | { status:'unknown'; modelResponded?:boolean } | {status:'disabled'};
export type LocalHealthStatus = 'connected'|'not-paired'|'key-rejected'|'permission-denied'|'timed-out'|'unreachable'|'incompatible'|'cancelled';
type LocalNetworkPermission = PermissionState | 'unknown';

// This optional browser capability is informational only. Do not request or
// modify permissions programmatically, and never infer denial from a fetch error.
async function readLocalNetworkPermission():Promise<LocalNetworkPermission> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) return 'unknown';
  try {
    return (await navigator.permissions.query({name:'local-network-access' as PermissionName})).state;
  } catch { return 'unknown'; }
}
type HealthOptions = { healthTimeoutMs?:number; readPermission?:()=>Promise<LocalNetworkPermission> };

export function localHealthMessage(status:LocalHealthStatus):string {
  switch(status) {
    case 'connected': return 'Local gateway connected; model not yet verified.';
    case 'not-paired': return 'Enter the current 64-character pairing key from the local gateway terminal.';
    case 'key-rejected': return 'Pairing key rejected. Use the current key from the gateway on this computer.';
    case 'permission-denied': return 'Browser local-network permission is blocked. If you trust this Flex site, allow local-network access in its site permissions, then enter the current key and pair again.';
    case 'timed-out': return 'Connection check timed out. Confirm the gateway is running and respond to any browser local-network prompt, then pair again.';
    case 'incompatible': return 'A service responded, but it did not confirm the expected Flex gateway. Check the existing LocalAgent before retrying.';
    case 'cancelled': return 'Connection check cancelled.';
    case 'unreachable': return 'Could not reach the gateway. Check it is running on this computer and whether the browser requires local-network permission.';
  }
}

export function createLocalCoachClient(fetchImpl:typeof fetch = fetch, options:HealthOptions = {}) {
  let pairing = '';
  let verified = false;
  let pilotAvailable = false;
  let pairingVersion = 0;
  let healthController:AbortController|null = null;
  let ongoing:AbortController|null = null;
  function cancel() { ongoing?.abort(); ongoing=null; }
  function disconnect() { pairingVersion++; pairing = ''; verified=false; pilotAvailable=false; healthController?.abort(); healthController=null; cancel(); }
  function pair(value:string) {
    disconnect();
    if (!/^[a-f0-9]{64}$/.test(value.trim())) return false;
    pairing=value.trim(); return true;
  }
  async function healthDetailed():Promise<LocalHealthStatus> {
    if (!pairing) return 'not-paired';
    const key=pairing, version=pairingVersion;
    verified=false; pilotAvailable=false;
    cancel();
    healthController?.abort();
    const controller=new AbortController(); healthController=controller;
    let timedOut=false;
    const current=()=>healthController===controller && pairingVersion===version && pairing===key;
    // An explicit user-initiated permission prompt may take more than 3.5s.
    // Still bound the operation; no automatic retries or background polling.
    const timer=setTimeout(()=>{timedOut=true;controller.abort();},options.healthTimeoutMs??30000);
    const aborted=new Promise<LocalHealthStatus>(resolve=>controller.signal.addEventListener('abort',()=>resolve(timedOut?'timed-out':'cancelled'),{once:true}));
    const probe=async ():Promise<LocalHealthStatus> => {
      let response:Response;
      try {
        response=await fetchImpl(FLEX_LOCAL_HEALTH_URL,{credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal,headers:{Authorization:`Bearer ${key}`}});
      } catch {
        if (controller.signal.aborted) return timedOut?'timed-out':'cancelled';
        // A generic network/CORS failure does not establish a permission denial.
        // Bound the optional diagnostic independently of the permission API.
        let permissionTimer:ReturnType<typeof setTimeout>|undefined;
        let permission:LocalNetworkPermission='unknown';
        try {
          permission=await Promise.race([(options.readPermission??readLocalNetworkPermission)(),new Promise<LocalNetworkPermission>(resolve=>{permissionTimer=setTimeout(()=>resolve('unknown'),500);})]);
        } catch { /* unsupported permission descriptor */ }
        finally { if(permissionTimer!==undefined)clearTimeout(permissionTimer); }
        return permission==='denied'?'permission-denied':'unreachable';
      }
      if (response.status===401) return 'key-rejected';
      if (!response.ok) return 'unreachable';
      try {
        const result=await response.json();
        const valid=result?.version===1 && result?.reachable===true && result?.scope==='read-only-intent';
        if(current() && !controller.signal.aborted && valid) pilotAvailable=result.freeVoicePilot===true;
        return valid?'connected':'incompatible';
      } catch { return 'incompatible'; }
    };
    try {
      const status=await Promise.race([probe(),aborted]);
      if (!current()) return 'cancelled';
      if (controller.signal.aborted) return timedOut?'timed-out':'cancelled';
      verified=status==='connected';
      return status;
    } catch { return 'unreachable'; }
    finally { clearTimeout(timer); if(healthController===controller)healthController=null; }
  }
  async function health():Promise<boolean> { return (await healthDetailed())==='connected'; }
  async function interpret(question:string):Promise<LocalModelResult> {
    if (!pairing || !verified) return {status:'disabled'};
    if (typeof question!=='string' || !question.trim() || question.length>500 || conservativeGate.test(question)) return {status:'unknown'};
    ongoing?.abort();
    const controller=new AbortController(); ongoing=controller;
    const version=pairingVersion, key=pairing;
    const current=()=>ongoing===controller && pairingVersion===version && pairing===key;
    const unavailable=(reason:LocalModelFailure):LocalModelResult=>{
      if(current() && (reason==='pairing-lost'||reason==='connection-failed')) verified=false;
      return {status:'unavailable',reason};
    };
    const timer=setTimeout(()=>controller.abort(),27000);
    try {
      const response=await fetchImpl(FLEX_LOCAL_INTENT_URL,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal,headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({question:question.trim()})});
      if (controller.signal.aborted || !current()) return {status:'unavailable'};
      if (response.status===429) return unavailable('busy');
      if (response.status===503) return unavailable('model-unavailable');
      if (response.status===401 || response.status===403) return unavailable('pairing-lost');
      if (!response.ok) return unavailable('connection-failed');
      const result=await response.json();
      if (controller.signal.aborted || !current()) return {status:'unavailable'};
      if (result.version!==1 || result.modelVerified!==true || typeof result.intent!=='string') return {status:'unknown'};
      if (result.intent==='unknown') return {status:'unknown',modelResponded:true};
      if (!Object.hasOwn(canonicalQuestions,result.intent)) return {status:'unknown'};
      const intent=result.intent as Intent;
      return {status:'interpreted',intent,question:canonicalQuestions[intent]};
    } catch { return current()?unavailable('connection-failed'):{status:'unavailable'}; }
    finally {clearTimeout(timer);if (ongoing===controller) ongoing=null;}
  }
  function hasVoicePilot() {return Boolean(pairing && verified && pilotAvailable);}
  async function generateVoicePilot():Promise<VoicePilotResult> {
    if (!hasVoicePilot()) return {status:'disabled'};
    if (ongoing) return {status:'busy'};
    const controller=new AbortController(); ongoing=controller;
    const version=pairingVersion,key=pairing;
    const current=()=>ongoing===controller && pairingVersion===version && pairing===key && !controller.signal.aborted;
    const timer=setTimeout(()=>controller.abort(),23000);
    try {
      const response=await fetchImpl(FLEX_LOCAL_VOICE_PILOT_URL,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal,headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({confirmFreeVoiceTest:true})});
      if(!current())return {status:'unavailable'};
      if(response.status===402){pilotAvailable=false;return {status:'exhausted'};}
      if(response.status===429)return {status:'busy'};
      if(response.status===401||response.status===403){verified=false;pilotAvailable=false;return {status:'unavailable'};}
      if(!response.ok||response.headers.get('content-type')!=='audio/wav'||!response.body)return {status:'unavailable'};
      const reader=response.body.getReader();
      const parts:Uint8Array<ArrayBuffer>[]=[];let size=0;
      try {
        while(true){const {done,value}=await reader.read();if(done)break;
          size+=value.byteLength;if(!current()||size>512*1024+44)return {status:'unavailable'};
          parts.push(new Uint8Array(value));
        }
      } finally {void reader.cancel().catch(()=>{});}
      if(!current()||size<=44)return {status:'unavailable'};
      const audio=new Blob(parts,{type:'audio/wav'});
      const header=new DataView(await audio.slice(0,44).arrayBuffer());
      if(!current()||header.getUint32(0)!==0x52494646||header.getUint32(8)!==0x57415645||header.getUint32(4,true)!==size-8)return {status:'unavailable'};
      return {status:'ready',audio};
    } catch {return {status:'unavailable'};}
    finally {clearTimeout(timer);if(ongoing===controller)ongoing=null;}
  }
  return {pair,cancel,disconnect,health,healthDetailed,interpret,hasVoicePilot,generateVoicePilot};

}
