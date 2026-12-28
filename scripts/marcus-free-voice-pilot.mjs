// Exact approved voice, sandboxed trial only. No alternate voices, paid
// models, arbitrary text, or user data. This module makes no call on import.
export const MARCUS_VOICE_ID = '0fadce1e82af494a93873aa38ea8d106';
export const FREE_MODEL = 'heygen-voice-1-turbo-free';
export const PILOT_URL = 'https://api.heygen.com/v3/models/audio/tts/stream';
export const PILOT_TEXT = 'Hi, I am Flex. This is a newly generated voice test. We will work together, one step at a time.';
const MAX_BYTES = 512 * 1024;
const WAV_HEADER_BYTES = 44;

function pcmWave(pcm) {
  if (!pcm.length || pcm.length % 2 || pcm.length > MAX_BYTES) throw new Error('invalid-audio');
  const wav = Buffer.alloc(WAV_HEADER_BYTES + pcm.length);
  wav.write('RIFF',0); wav.writeUInt32LE(wav.length-8,4);
  wav.write('WAVEfmt ',8); wav.writeUInt32LE(16,16);
  wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(24000,24); wav.writeUInt32LE(48000,28);
  wav.writeUInt16LE(2,32); wav.writeUInt16LE(16,34);
  wav.write('data',36); wav.writeUInt32LE(pcm.length,40);
  pcm.copy(wav,44); return wav;
}

/** No paid fallback. Even an accepted failed or cancelled request can use
 * trial quota. Limit to three local attempts per process; the provider enforces
 * the total three-generation workspace allowance, including across restarts.
 * No text, voice ID, endpoint, model, quota, or credential accepted from UI. */
export function createMarcusFreePilot({enabled=false, apiKey='', fetchImpl=fetch, timeoutMs=20000}={}) {
  const configured = enabled === true && typeof apiKey === 'string' && apiKey.trim().length > 0;
  let remaining = 3, busy = false, exhausted = false;
  function available() { return configured && remaining > 0 && !exhausted; }
  async function render(signal) {
    if (!configured) return {status:'disabled'};
    if (exhausted || remaining <= 0) return {status:'exhausted'};
    if (busy) return {status:'busy'};
    if (signal?.aborted) return {status:'cancelled'};
    busy = true; remaining--;
    const deadline = AbortSignal.timeout(timeoutMs);
    const combined = signal ? AbortSignal.any([signal, deadline]) : deadline;
    let reader;
    try {
      const response = await fetchImpl(PILOT_URL,{
        method:'POST', redirect:'error', cache:'no-store', signal:combined,
        headers:{'X-Api-Key':apiKey.trim(),'Content-Type':'application/json','Accept':'application/octet-stream'},
        body:JSON.stringify({model:FREE_MODEL,voice_id:MARCUS_VOICE_ID,text:PILOT_TEXT,
          language:'en',with_timestamps:false,
          output_format:{encoding:'pcm',sample_rate_hertz:24000,num_channels:1,bit_depth:16}}),
      });
      if (response.status === 402) { exhausted=true; return {status:'exhausted'}; }
      if (response.status === 401 || response.status === 403) { exhausted=true; return {status:'key-rejected'}; }
      if (response.status === 429) return {status:'busy'};
      if (!response.ok || !response.body || response.headers.get('x-audio-sample-rate') !== '24000' ||
          response.headers.get('x-audio-channels') !== '1' ||
          /json|html|event-stream/i.test(response.headers.get('content-type')??'')) return {status:'unavailable'};
      if (Number(response.headers.get('content-length')) > MAX_BYTES) return {status:'unavailable'};
      reader=response.body.getReader();
      const parts=[]; let total=0;
      while (true) {
        combined.throwIfAborted();
        const {done,value}=await reader.read();
        if (done) break;
        total+=value.byteLength;
        if(total>MAX_BYTES) return {status:'unavailable'};
        parts.push(Buffer.from(value));
      }
      combined.throwIfAborted();
      return {status:'ready',wav:pcmWave(Buffer.concat(parts,total))};
    } catch {
      return {status:signal?.aborted?'cancelled':'unavailable'};
    } finally {
      if (reader) void reader.cancel().catch(()=>{});
      busy=false;
    }
  }
  return {available,render};
}
