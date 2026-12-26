import test from 'node:test';import assert from 'node:assert/strict';import {readFile,mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {createHash} from 'node:crypto';import {restorePinnedMarcus,verifyVoiceBytes} from './restore-pinned-marcus.mjs';
const manifest=JSON.parse(await readFile(new URL('./marcus-live-recovery-manifest.json',import.meta.url),'utf8'));
test('manifest pins all 69 current owner recordings, no arbitrary file paths and no wrong bytes',async t=>{
  assert.equal(Object.keys(manifest.files).length,69);
  assert.equal(Object.keys(manifest.files).filter(k=>k.startsWith('marcus-trainer/')).length,67);
  for(const [file,entry] of Object.entries(manifest.files)){
    assert.match(file,/^(marcus\/(intro|cues)\.wav|marcus-trainer\/[a-zA-Z0-9_-]+\.mp3)$/);
    assert.match(entry.sha256,/^[a-f0-9]{64}$/);assert.ok(entry.bytes>1000);assert.ok(entry.seconds>0);
  }
  const fixture=Buffer.from('non-audio integrity fixture');const expected={bytes:fixture.length,sha256:createHash('sha256').update(fixture).digest('hex')};
  assert.ok(verifyVoiceBytes(fixture,expected));assert.equal(verifyVoiceBytes(Buffer.from('different fixture'),expected),false);
  const root=await mkdtemp(join(tmpdir(),'flex-voice-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const dest=join(root,'public'),backup=join(root,'backup');await mkdir(join(backup,'marcus'),{recursive:true});await writeFile(join(backup,'marcus','intro.wav'),Buffer.alloc(manifest.files['marcus/intro.wav'].bytes));
  const requested=[];const fetchImpl=async url=>{requested.push(url);return url.includes('provider')?new Response(null,{status:403}):new Response(Buffer.alloc(manifest.files['marcus/intro.wav'].bytes));};
  await assert.rejects(restorePinnedMarcus('marcus/intro.wav','https://provider.example/intro',{root:dest,backup,fetchImpl}),/Exact approved Marcus recording unavailable/);
  assert.equal(requested.length,2);assert.equal(requested[1],'https://m3-coach-v2-visual-production.up.railway.app/media/marcus/intro.wav');
  await assert.rejects(readFile(join(dest,'marcus','intro.wav')));
  await assert.rejects(restorePinnedMarcus('../private.txt','https://provider.example/',{root:dest,fetchImpl}),/Unlisted/);
});
