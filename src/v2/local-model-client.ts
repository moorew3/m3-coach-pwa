/** Optional same-computer Flex helper. No automatic network request, storage,
 * provider metered calls or arbitrary model text; the pairing key is memory-only.
 * Never use a classification to execute an action or bypass symptom handling. */
export const FLEX_LOCAL_ORIGIN = 'https://m3-coach-v2-visual-production.up.railway.app';
export const FLEX_LOCAL_INTENT_URL = 'http://127.0.0.1:17884/v1/intent';
export const FLEX_LOCAL_HEALTH_URL = 'http://127.0.0.1:17884/v1/health';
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
export type LocalModelResult = { status:'interpreted'; question:string; intent:Intent } | { status:'unavailable'|'unknown'|'disabled' };

export function createLocalCoachClient(fetchImpl:typeof fetch = fetch) {
  let pairing = '';
  let pairingVersion = 0;
  let healthController:AbortController|null = null;
  let ongoing:AbortController|null = null;
  function cancel() { ongoing?.abort(); ongoing=null; }
  function disconnect() { pairingVersion++; pairing = ''; healthController?.abort(); healthController=null; cancel(); }
  function pair(value:string) {
    disconnect();
    if (!/^[a-f0-9]{64}$/.test(value.trim())) return false;
    pairing=value.trim(); return true;
  }
  async function health():Promise<boolean> {
    if (!pairing) return false;
    const key=pairing, version=pairingVersion;
    healthController?.abort();
    const controller=new AbortController(); healthController=controller;
    const timer=setTimeout(()=>controller.abort(),3500);
    try {
      const response=await fetchImpl(FLEX_LOCAL_HEALTH_URL,{credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal,headers:{Authorization:`Bearer ${key}`}});
      const result=await response.json();
      return !controller.signal.aborted && pairingVersion===version && pairing===key && response.ok && result.version===1 && result.reachable===true && result.scope==='read-only-intent';
    } catch { return false; }
    finally { clearTimeout(timer); if(healthController===controller)healthController=null; }
  }
  async function interpret(question:string):Promise<LocalModelResult> {
    if (!pairing) return {status:'disabled'};
    if (typeof question!=='string' || !question.trim() || question.length>500 || conservativeGate.test(question)) return {status:'unknown'};
    ongoing?.abort();
    const controller=new AbortController(); ongoing=controller;
    const timer=setTimeout(()=>controller.abort(),27000);
    try {
      const response=await fetchImpl(FLEX_LOCAL_INTENT_URL,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal,headers:{Authorization:`Bearer ${pairing}`,'Content-Type':'application/json'},body:JSON.stringify({question:question.trim()})});
      if (!response.ok) return {status:'unavailable'};
      const result=await response.json();
      if (controller.signal.aborted || ongoing!==controller) return {status:'unavailable'};
      if (result.version!==1 || result.modelVerified!==true || typeof result.intent!=='string' || !Object.hasOwn(canonicalQuestions,result.intent)) return {status:'unknown'};
      const intent=result.intent as Intent;
      return {status:'interpreted',intent,question:canonicalQuestions[intent]};
    } catch { return {status:'unavailable'}; }
    finally {clearTimeout(timer);if (ongoing===controller) ongoing=null;}
  }
  return {pair,cancel,disconnect,health,interpret};
}
