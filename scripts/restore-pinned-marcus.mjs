import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {dirname, join} from 'node:path';

const LIVE='https://m3-coach-v2-visual-production.up.railway.app/media/';
const manifest=JSON.parse(await readFile(new URL('./marcus-live-recovery-manifest.json',import.meta.url),'utf8'));
export function verifyVoiceBytes(bytes, expected) {
  return !!bytes && bytes.length===expected.bytes && createHash('sha256').update(bytes).digest('hex')===expected.sha256;
}
export async function restorePinnedMarcus(file, originalUrl, options={}) {
  if (!/^(?:marcus\/(?:intro|cues)\.wav|marcus-trainer\/[a-zA-Z0-9_-]+\.mp3)$/.test(file) || !Object.hasOwn(manifest.files,file)) throw Error('Unlisted Marcus recording');
  const expected=manifest.files[file];
  const root=options.root??'public/media';
  const destination=join(root,file);
  const cache=options.backup??process.env.M3_FLEX_APPROVED_VOICE_DIR;
  const fetcher=options.fetchImpl??fetch;
  let bytes=await readFile(destination).catch(()=>null);
  if(verifyVoiceBytes(bytes,expected))return {bytes,source:'existing-exact-file'};
  if(cache){
    bytes=await readFile(join(cache,file)).catch(()=>null);
    if(verifyVoiceBytes(bytes,expected)){
      await mkdir(dirname(destination),{recursive:true});await writeFile(destination,bytes);
      return {bytes,source:'owner-recovered-exact-copy'};
    }
  }
  // Prefer the existing independent original source. Use the current deployed
  // owner's copy only when the bytes match the recovery manifest exactly.
  // If both fail, the build fails closed; never generate a substitute voice.
  const sources=[{url:originalUrl,kind:'approved-provider'}, {url:LIVE+file,kind:'existing-owner-deployment'}].filter(x=>typeof x.url==='string'&&x.url.startsWith('https://'));
  const errors=[];
  for(const {url,kind} of sources){
    try{
      const response=await fetcher(url,{redirect:kind==='existing-owner-deployment'?'error':'follow',signal:AbortSignal.timeout(25000)});
      if(!response.ok){errors.push(kind+' HTTP '+response.status);continue;}
      bytes=Buffer.from(await response.arrayBuffer());
      if(!verifyVoiceBytes(bytes,expected)){errors.push(kind+' hash/size mismatch');continue;}
      await mkdir(dirname(destination),{recursive:true});await writeFile(destination,bytes);
      return {bytes,source:kind};
    }catch(e){errors.push(kind+' unavailable');}
  }
  throw Error(`Exact approved Marcus recording unavailable: ${file} (${errors.join('; ')}). Restore the verified owner recovery folder and set M3_FLEX_APPROVED_VOICE_DIR. No substitute used.`);
}
