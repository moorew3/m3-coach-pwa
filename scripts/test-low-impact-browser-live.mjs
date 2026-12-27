// Run from the repository root after building the isolated QA preview.
// node scripts/test-low-impact-browser-live.mjs [--smoke | --band-review | --athlete-cast | --demo-library]
// Set FLEX_QA_BROWSER to an installed Chromium-family browser executable if needed.
// Never target production; the server and browser profile belong to this test.
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const smoke = process.argv.includes("--smoke");
const demoLibrary = process.argv.includes("--demo-library");
const inventory = process.argv.includes("--inventory");
const mirrorQA = process.argv.includes("--mirror");
const historyQA = process.argv.includes("--history");
const playbackQA = process.argv.includes("--playback");
const castReview = process.argv.includes("--athlete-cast");
const bandReview = castReview || process.argv.includes("--band-review");
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const port = Number(process.env.FLEX_QA_PORT || 18768);
const origin = "http://127.0.0.1:" + port;
const browser = process.env.FLEX_QA_BROWSER ||
  (process.platform === "win32"
    ? join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Microsoft", "Edge", "Application", "msedge.exe")
    : "chromium");
const sessionKey = "m3-coach-v2-cardio-qa-session-v1";
const normalKey = "m3-coach-v2-local-session-v1";
const root = await mkdtemp(join(tmpdir(), "flex-cardio-live-"));
let server, edge, socket;
const expected = ["warmup:0:0"];
for (let round = 0; round < 3; round++) {
  for (let movement = 0; movement < 5; movement++) {
    expected.push(`work:${movement}:${round}`);
    if (round !== 2 || movement !== 4) {
      expected.push(`transition:${(movement + 1) % 5}:${round + (movement === 4 ? 1 : 0)}`);
    }
  }
}
expected.push("cooldown:4:2", "complete:4:2");
try {
  // Refuse to attach to another process's preview or the owner's live workout.
  assert.equal(await fetch(origin).then(() => true).catch(() => false), false, "QA port already in use");
  server = spawn(process.execPath, [".output/server/index.mjs"], {
    env: { ...process.env, PORT: String(port), HOST: "127.0.0.1" },
    stdio: ["ignore", "inherit", "inherit"]
  });
  let serverError, browserError;
  server.on("error", error => { serverError = error; });
  let ready = false;
  for (let i = 0; i < 80; i++) {
    if (serverError) throw serverError;
    if ((await fetch(origin + "/v2").catch(() => null))?.ok) { ready = true; break; }
    await sleep(250);
  }
  assert.ok(ready, "Local preview did not start");
  const audio = await fetch(origin + "/media/marcus-trainer/shoulderMobility.mp3");
  assert.ok(audio.ok && audio.headers.get("content-type")?.includes("audio"));
  await audio.arrayBuffer();
  const video = await fetch(origin + "/api/public/exercise-video?path=%2Fmedia%2Fapproved%2FshoulderMobility.mp4", {
    headers: { Range: "bytes=0-31" }
  });
  assert.equal(video.status, 206);
  await video.arrayBuffer();
  if (bandReview) {
    const candidate = await fetch(origin + "/api/public/exercise-video?path=%2Fmedia%2Fqa%2FbandPullApart-review.mp4", {headers:{Range:"bytes=0-31"}});
    assert.equal(candidate.status, 206, "Opt-in QA candidate must be staged before build");
    assert.ok(candidate.headers.get("content-type")?.includes("video/mp4"));
    await candidate.arrayBuffer();
  }
  const profile = join(root, "profile");
  await mkdir(profile, { recursive: true });
  // Windows can obscure an isolated headless target when the display sleeps.
  // Prevent that test-fixture interruption; never change production visibility policy.
  const windowsHeadlessFlags = process.platform === "win32" ? [
    "--disable-backgrounding-occluded-windows", "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding", "--disable-features=CalculateNativeWinOcclusion"
  ] : [];
  edge = spawn(browser, ["--headless=new", "--disable-gpu", ...windowsHeadlessFlags, "--no-first-run",
    "--no-default-browser-check", "--autoplay-policy=no-user-gesture-required",
    "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank"], { stdio: "ignore" });
  edge.on("error", error => { browserError = error; });
  let debugPort;
  for (let i = 0; i < 80 && !debugPort; i++) {
    if (browserError) throw browserError;
    await sleep(250);
    const info = await readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => null);
    if (info) debugPort = info.split("\n")[0];
  }
  assert.ok(debugPort, "Disposable browser did not start");
  const pages = await fetch("http://127.0.0.1:" + debugPort + "/json/list").then(r => r.json());
  socket = new WebSocket(pages.find(page => page.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let id = 0;
  const pending = new Map();
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (pending.has(message.id)) {
      pending.get(message.id)(message);
      pending.delete(message.id);
    }
  };
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id;
    const timeout = setTimeout(() => {
      pending.delete(requestId);
      reject(Error("Browser request timed out: " + method));
    }, 10000);
    pending.set(requestId, result => { clearTimeout(timeout); resolve(result); });
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  const ev = async expression => {
    const reply = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (reply.error || reply.result?.exceptionDetails) throw Error(JSON.stringify(reply.error ?? reply.result.exceptionDetails));
    return reply.result.result.value;
  };
  const wait = async (expression, ms = 20000) => {
    for (let i = 0; i < ms / 250; i++) {
      if (await ev(expression).catch(() => false)) return;
      await sleep(250);
    }
    throw Error("Timed out: " + expression);
  };
  await call("Page.enable");
  if (process.platform === "win32") {
    const focus = await call("Emulation.setFocusEmulationEnabled", {enabled:true});
    assert.ok(!focus.error, "Windows QA focus emulation failed: " + JSON.stringify(focus.error));
    await call("Page.bringToFront");
  }
  // Synthetic clearance exists ONLY in this new disposable QA browser, never in the owner's account.
  await call("Page.addScriptToEvaluateOnNewDocument", { source: `try {
    sessionStorage.setItem('m3-v2-entrance-seen','1');
    if (!${playbackQA}) localStorage.setItem('m3-flex:physique-goal:v1',JSON.stringify({clearance:'cleared',priorities:[],approvedMovements:[]}));
  } catch {}` });
  if (mirrorQA || playbackQA) {
    // Observe real native media playback without replacing it, synthesizing a
    // voice, or granting any additional autoplay or microphone permission.
    await call("Page.addScriptToEvaluateOnNewDocument",{source:`window.__nativeVoiceElements=[];const nativePlay=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(...args){if(this instanceof HTMLAudioElement && this.src.includes('/media/marcus-trainer/'))window.__nativeVoiceElements.push(this);return nativePlay.apply(this,args)};`});
  }
  if (mirrorQA) {
    await call("Page.addScriptToEvaluateOnNewDocument",{source:`window.__musicGainTargets=[]; window.__motivationStarts=[]; const sourceStart=AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start=function(...args){sourceStart.apply(this,args);if(this.buffer && this.buffer.duration>37 && this.buffer.duration<39 && args.length===3)window.__motivationStarts.push(args.slice(1));}; const setTarget=AudioParam.prototype.setTargetAtTime; AudioParam.prototype.setTargetAtTime=function(value,...rest){window.__musicGainTargets.push(value);return setTarget.call(this,value,...rest)};`});
    await call("Page.navigate",{url:origin+"/v2"});
    const state=()=>ev(`JSON.parse(localStorage.getItem(${JSON.stringify(normalKey)})||'{}')`);
    await wait(`document.body.innerText.includes('FLEX COACH MIRROR') && !!document.querySelector('[aria-label="Choose workout"]') && !!localStorage.getItem(${JSON.stringify(normalKey)})`);
    await ev("[...document.querySelectorAll('button')].find(b=>b.innerText==='Training options').click();true");
    await wait("document.querySelector('aside')?.getBoundingClientRect().height>0");
    await ev(`(()=>{const s=document.querySelector('[aria-label="Choose workout"]');const o=[...s.options].find(o=>o.value==='low-impact-pull');if(!o)throw Error('Fixture workout missing');s.value=o.value;s.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
    await wait(`JSON.parse(localStorage.getItem(${JSON.stringify(normalKey)})||'{}').workoutId==='low-impact-pull'`);
    await ev("[...document.querySelectorAll('aside button')].find(b=>b.innerText.includes('Dumbbell hammer curl')).click();true");
    await wait(`JSON.parse(localStorage.getItem(${JSON.stringify(normalKey)})||'{}').session.exerciseIndex===2`);
    console.log("Mirror chosen fixture",await state(),await ev("document.querySelector('[data-testid=coach-motion]')?.getAttribute('aria-label')"));
    await wait("!!document.querySelector('[data-testid=coach-motion]')?.getAttribute('aria-label')?.toLowerCase().includes('hammer curl') && !!document.querySelector('[data-training-mode=coach]')");
    const label=await ev("document.querySelector('[data-testid=coach-motion]').getAttribute('aria-label')");
    const stage=()=>ev("document.querySelector('[data-testid=coach-motion]')?.getAttribute('aria-label')");
    for(const mode of ["coach","manual","shadow","glasses"]) {
      await ev(`document.querySelector('[data-training-mode=${mode}]').click();true`);
      await wait(`document.querySelector('[data-testid=flex-training-stage]').dataset.mode==='${mode}'`);
      assert.equal(await stage(),label,"Exercise changed with training mode");
      assert.ok(await ev("document.querySelector('[data-testid=coach-motion]').getBoundingClientRect().height>100"));
    }
    for (const [display,width,height] of [["phone",390,844],["mirror",1080,1920],["glasses",640,360]]) {
      await call("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:display==="phone"});
      await ev(`(()=>{const s=document.querySelector('[aria-label=Display]');s.value='${display}';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
      await wait(`document.querySelector('[data-testid=flex-training-stage]').dataset.display==='${display}'`);
      assert.equal(await stage(),label);
      assert.ok(await ev("document.documentElement.scrollWidth<=window.innerWidth+1"),"Display overflow: "+display);
    }
    // Anonymous synthetic local WAV only. No user's music is uploaded or accessed.
    // 240 s avoids its end/restart boundary during the 12-clip and up-to-90 s reminder test.
    await ev(`(()=>{const rate=8000,n=rate*240,b=new ArrayBuffer(44+n*2),v=new DataView(b);const word=(p,s)=>[...s].forEach((c,i)=>v.setUint8(p+i,c.charCodeAt(0)));word(0,'RIFF');v.setUint32(4,36+n*2,true);word(8,'WAVE');word(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);word(36,'data');v.setUint32(40,n*2,true);for(let i=0;i<n;i++)v.setInt16(44+i*2,Math.round(Math.sin(i*2*Math.PI*220/rate)*64),true);const dt=new DataTransfer();dt.items.add(new File([b],'QA-only.wav',{type:'audio/wav'}));const input=document.querySelector('[aria-label="Choose local music files"]');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
    await wait("!!document.querySelector('[aria-label=\"Play music\"]')");
    await ev("document.querySelector('[aria-label=\"Play music\"]').click();true");
    await wait("document.querySelector('[data-testid=flex-music-track]').currentTime>0.1 && !document.querySelector('[data-testid=flex-music-track]').paused");
    await ev("[...document.querySelectorAll('button')].find(b=>b.innerText==='Hide training options').click();true");
    assert.ok(await ev("document.querySelector('aside').getBoundingClientRect().height===0"),"Options should be collapsed");
    await call("Emulation.setDeviceMetricsOverride",{width:1080,height:1920,deviceScaleFactor:1,mobile:false});
    const point=await ev(`(()=>{const b=document.querySelector('[aria-label="Start workout"]');b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    for(const type of ["mousePressed","mouseReleased"])await call("Input.dispatchMouseEvent",{type,...point,button:"left",clickCount:1});
    await wait("document.querySelector('[data-testid=flex-music]').dataset.ducked==='true'",30000);
    assert.ok(await ev("window.__musicGainTargets.some(x=>x>0.14&&x<0.17)"),"Real shared audio graph did not duck music");
    const t=await ev("document.querySelector('[data-testid=flex-music-track]').currentTime");
    await sleep(1200);
    assert.ok(await ev(`document.querySelector('[data-testid=flex-music-track]').currentTime>${t+0.25}`),"Music stopped during coaching");
    await wait("(()=>{const v=document.querySelector('[data-testid=coach-motion] video');return v&&!v.paused&&v.currentTime>0.1&&v.muted})()",30000);
    await ev("[...document.querySelectorAll('button')].find(b=>b.innerText==='Training options').click();true");
    for(const mode of ["coach","manual","shadow","glasses"]) {
      await ev(`document.querySelector('[data-training-mode=${mode}]').click();true`);
      await wait(`document.querySelector('[data-testid=flex-training-stage]').dataset.mode==='${mode}'`);
      assert.equal(await stage(),label);
      await wait("(()=>{const v=document.querySelector('[data-testid=coach-motion] video');return v&&!v.paused&&v.currentTime>0.1&&v.muted})()");
    }
    await ev("document.querySelector('[aria-label=\"Pause workout\"]').click();true");
    await wait("document.querySelector('[data-testid=flex-music]').dataset.ducked==='false'");
    assert.equal(await ev("window.__musicGainTargets.at(-1)"),0.55);
    assert.equal(await ev("document.querySelector('[data-testid=flex-music-track]').paused"),false);
    // All 12 exact phrase segments must decode and start on the real shared
    // browser audio graph while paused. Music continues under the first preview.
    await ev("document.querySelector('[data-testid=preview-marcus-motivation]').closest('details').open=true;true");
    assert.equal(await ev("document.querySelector('[data-testid=toggle-marcus-motivation]').getAttribute('aria-pressed')"),"false");
    const offsets=[0,3.18,6.10,8.83,12.10,14.87,18.18,20.90,24.15,26.96,30.68,34.20];
    for (const [index, offset] of offsets.entries()) {
      await ev("document.querySelector('[data-testid=preview-marcus-motivation]').click();true");
      await wait("window.__motivationStarts.length==="+(index+1),20000);
      assert.ok(Math.abs((await ev("window.__motivationStarts.at(-1)[0]"))-offset)<.001);
      await wait("document.querySelector('[data-testid=flex-music]').dataset.ducked==='true'");
      if (index===0) {
        const t=await ev("document.querySelector('[data-testid=flex-music-track]').currentTime");
        await sleep(700);
        assert.ok(await ev("document.querySelector('[data-testid=flex-music-track]').currentTime>"+(t+.25)));
      }
      await wait("document.querySelector('[data-testid=flex-music]').dataset.ducked==='false'",8000);
    }
    console.log("PASS all twelve new Marcus phrase segments played in full, with shared music duck and recovery.");
    await ev("document.querySelector('[data-testid=toggle-marcus-motivation]').click();true");
    await wait("localStorage.getItem('m3-flex:marcus-motivation:v1')==='on'");
    const beforeResume=await state();
    const resumePoint=await ev(`(()=>{const b=document.querySelector('[aria-label="Start workout"]');b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    for(const type of ["mousePressed","mouseReleased"])await call("Input.dispatchMouseEvent",{type,...resumePoint,button:"left",clickCount:1});
    // Persisted sessions intentionally always save running:false, so observe
    // the real Resume UI and elapsed time instead of that recovery snapshot.
    await wait("!!document.querySelector('[aria-label=\"Pause workout\"]')");
    await wait("JSON.parse(localStorage.getItem("+JSON.stringify(normalKey)+")||'{}').session?.elapsedSeconds>"+beforeResume.session.elapsedSeconds);
    await wait("window.__motivationStarts.length>12",90000);
    await ev("document.querySelector('[aria-label=\"Pause workout\"]').click();true");
    await wait("document.querySelector('[data-testid=flex-music]').dataset.ducked==='false'");
    const stoppedCount=await ev("window.__motivationStarts.length");
    await sleep(1500);
    assert.equal(await ev("window.__motivationStarts.length"),stoppedCount);
    const directPoint=await ev(`(()=>{const b=document.querySelector('[data-testid=direct-stage-voice]');b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    for(const type of ["mousePressed","mouseReleased"])await call("Input.dispatchMouseEvent",{type,...directPoint,button:"left",clickCount:1});
    await wait("window.__nativeVoiceElements.some(a=>a.src.endsWith('/hammerCurl.mp3')&&!a.paused&&a.currentTime>0.1&&a.volume===1&&!a.muted)",30000);
    await wait("document.querySelector('[data-testid=flex-music]').dataset.ducked==='true'");
    const readMusic=()=>ev("(()=>{const a=document.querySelector('[data-testid=flex-music-track]');return {time:a.currentTime,duration:a.duration,paused:a.paused,ended:a.ended,src:a.src}})()");
    const nativeMusic=await readMusic();
    await sleep(700);
    const afterNativeMusic=await readMusic();
    assert.ok(!nativeMusic.paused && !afterNativeMusic.paused && !afterNativeMusic.ended && afterNativeMusic.src===nativeMusic.src && afterNativeMusic.time>nativeMusic.time+.25, 'Music did not advance during native Marcus replay: '+JSON.stringify({before:nativeMusic,after:afterNativeMusic}));
    await ev("document.querySelector('[aria-label=\"Mute coach\"]').click();true");
    await wait("window.__nativeVoiceElements.every(a=>a.paused) && document.querySelector('[data-testid=flex-music]').dataset.ducked==='false'");
    console.log("PASS native approved replay: real media element advances with music ducking and stops on mute.");
    console.log("PASS Marcus motivation: all twelve segments decoded/played; music advanced, opt-in reminder automatically started, pause cancelled voice.");
    console.log("PASS mirror: same moving demonstration in all modes, three screen sizes, local music advances under Marcus with nonzero duck and restored gain.");
  } else if (playbackQA) {
    // Regression for a real stuck Start flow. Only this disposable browser
    // has synthetic clinician permission values. No owner's settings/logs.
    const goalKey="m3-flex:physique-goal:v1", historyKey="m3-flex:v2:workout-history:v1", holdKey="m3-flex:v2:symptom-hold:v1";
    const permissions={clearance:"restricted",priorities:[],approvedMovements:["chest-press","lat-pulldown"]};
    await call("Page.addScriptToEvaluateOnNewDocument",{source:`if(!localStorage.getItem(${JSON.stringify(goalKey)}))localStorage.setItem(${JSON.stringify(goalKey)},${JSON.stringify(JSON.stringify(permissions))});`});
    await call("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
    // Check the actual production-preview delivery before testing media controls.
    // These are the two exact, already-reviewed independent demonstrator files.
    for (const [file,sha256] of [
      ["stepAltCurl-balanced-v1.mp4","972e5c95890476ca73e4199b4dd287dc4c5d03dc2dbd362d07978c7139899111"],
      ["stepShoulderPress-balanced-v1.mp4","d6c483c2599d479387527c4b6e3f39acf57cbd95721ca51cd759724dfc9bcef7"],
    ]) {
      const url=origin+"/api/public/exercise-video?path="+encodeURIComponent("/media/recovered/"+file);
      const full=await fetch(url);
      assert.equal(full.status,200,file+" delivery");
      assert.equal(full.headers.get("content-type"),"video/mp4");
      const bytes=Buffer.from(await full.arrayBuffer());
      assert.equal(createHash("sha256").update(bytes).digest("hex"),sha256,file+" exact reviewed bytes");
      const range=await fetch(url,{headers:{Range:"bytes=0-31"}});
      assert.equal(range.status,206,file+" range delivery");
      assert.equal(range.headers.get("content-range"),"bytes 0-31/"+bytes.length);
      assert.deepEqual(Buffer.from(await range.arrayBuffer()),bytes.subarray(0,32));
    }
    async function selectAndPlayReviewedDemo(name,file) {
      const expectedPath="/media/recovered/"+file;
      const matches=`(()=>{const v=document.querySelector('[data-testid=reviewed-demo-video]'); return !!v && new URL(v.src,location.href).searchParams.get('path')===${JSON.stringify(expectedPath)};})()`;
      try {
        // Server-rendered buttons can be visible before React attaches handlers.
        // Retry only while the exact selected button is not pressed.
        await wait(`(()=>{const b=[...document.querySelectorAll('button[aria-pressed]')].find(b=>b.querySelector('span')?.textContent===${JSON.stringify(name)});if(!b)return false;if(b.getAttribute('aria-pressed')!=='true'){b.click();return false;}return ${matches};})()`);
        // The production video intentionally uses preload="metadata": Chrome
        // may stop at HAVE_METADATA (1) until play(), not HAVE_CURRENT_DATA (2).
        // Demand actual decoded moving playback AFTER starting the video.
        await wait(`(${matches})&&document.querySelector('[data-testid=reviewed-demo-video]').readyState>=1`);
        assert.equal(await ev("document.querySelector('[data-testid=reviewed-demo-video]').muted"),true);
        assert.equal(await ev("document.querySelector('[data-testid=reviewed-demo-video]').duration"),14.375);
        await ev("document.querySelector('[data-testid=reviewed-demo-video]').play().then(()=>true)");
        await wait(`(${matches})&&document.querySelector('[data-testid=reviewed-demo-video]').readyState>=2&&document.querySelector('[data-testid=reviewed-demo-video]').currentTime>1&&!document.querySelector('[data-testid=reviewed-demo-video]').paused`);
        await ev("document.querySelector('[data-testid=reviewed-demo-video]').pause();true");
      } catch(error) {
        const observed=await ev("(()=>{const v=document.querySelector('[data-testid=reviewed-demo-video]');return {selected:[...document.querySelectorAll('button[aria-pressed=true]')].map(b=>b.querySelector('span')?.textContent),src:v?.src,readyState:v?.readyState,networkState:v?.networkState,error:v?.error?.code,duration:v?.duration,currentTime:v?.currentTime,paused:v?.paused};})()").catch(()=>null);
        console.error("Reviewed demonstration playback failure:",name,observed);
        throw error;
      }
    }
    // Check the actual responsive library, not only selector unit assertions.
    await call("Page.navigate",{url:origin+"/demo-library"});
    await wait("!!document.querySelector('[data-testid=reviewed-demo-panel]')");
    for(const name of ["Reverse Step + Row","Bulgarian Split Squat","Cable Punch"]){
      assert.equal(await ev(`[...document.querySelectorAll('button[aria-pressed]')].some(b=>b.querySelector('span')?.textContent===${JSON.stringify(name)})`),false,name+" must not be released");
    }
    await selectAndPlayReviewedDemo("Step + Alternating Curl","stepAltCurl-balanced-v1.mp4");
    await wait("document.querySelector('[data-testid=reviewed-demo-panel] audio')?.src.includes('stepAltCurl-balanced-v1.mp3')");
    await ev("document.querySelector('[data-testid=reviewed-demo-panel] audio').play().catch(()=>{});true");
    await wait("document.querySelector('[data-testid=reviewed-demo-panel] audio').currentTime>0.5");
    await ev("document.querySelector('[data-testid=reviewed-demo-panel] audio').pause();true");
    assert.equal(await ev("document.querySelector('[data-testid=reviewed-demo-panel]').innerText.includes('Reviewed independent athlete')"),true);
    assert.equal(await ev("document.querySelector('[data-testid=reviewed-demo-panel]').innerText.includes('curl the right dumbbell')&&document.querySelector('[data-testid=reviewed-demo-panel]').innerText.includes('curl the left dumbbell')"),true);
    await selectAndPlayReviewedDemo("Step + Shoulder Press","stepShoulderPress-balanced-v1.mp4");
    await wait("document.querySelector('[data-testid=reviewed-demo-panel] audio')?.src.includes('stepShoulderPress-balanced-v1.mp3')");
    await ev("document.querySelector('[data-testid=reviewed-demo-panel] audio').play().catch(()=>{});true");
    await wait("document.querySelector('[data-testid=reviewed-demo-panel] audio').currentTime>0.5");
    await ev("document.querySelector('[data-testid=reviewed-demo-panel] audio').pause();true");
    assert.equal(await ev("document.querySelector('[data-testid=reviewed-demo-panel]').innerText.includes('Reviewed independent athlete')"),true);
    assert.equal(await ev("document.querySelector('[data-testid=reviewed-demo-panel]').innerText.includes('press both dumbbells')&&document.querySelector('[data-testid=reviewed-demo-panel]').innerText.includes('other lead leg')"),true);
    await ev("[...document.querySelectorAll('button')].find(b=>b.innerText.startsWith('Video pending (')).click();true");
    await wait("[...document.querySelectorAll('summary')].some(s=>s.textContent.includes('Reverse Step + Row')&&s.textContent.includes('Needs correction'))");
    assert.equal(await ev("[...document.querySelectorAll('summary')].some(s=>s.textContent.includes('Step + Alternating Curl'))"),false);
    assert.equal(await ev("[...document.querySelectorAll('summary')].some(s=>s.textContent.includes('Cable Punch')&&s.textContent.includes('cable machine, single handle')&&s.textContent.includes('Needs correction'))"),true);
    assert.equal(await ev("[...document.querySelectorAll('summary')].some(s=>s.textContent.includes('Bulgarian Split Squat')&&s.textContent.includes('dumbbells, stable bench'))"),true);
    await ev("[...document.querySelectorAll('summary')].find(s=>s.textContent.includes('Cable Punch')).click();true");
    assert.equal(await ev("[...document.querySelectorAll('details[open]')].some(d=>d.innerText.includes('rejected by the owner')&&d.innerText.includes('realistic athlete'))"),true);
    console.log("PASS owner-rejected Cable Punch cannot play and pending equipment is explicit.");
    console.log("PASS balanced movement QA: exact paired step-curl and shoulder-press clips play as independent athletes, remaining three holds preserved.");
    await call("Page.navigate",{url:origin+"/v2"});
    const state=()=>ev(`JSON.parse(localStorage.getItem(${JSON.stringify(normalKey)})||'{}')`);
    await wait("!!document.querySelector('[aria-label=\"Choose workout\"]') && !!document.querySelector('[data-testid=load-permitted-session]')");
    // Weekly-plan acceptance: selecting a restricted workout must only load
    // the review state. No permission changes, automatic start, or history.
    await wait("!!document.querySelector('[data-testid=balanced-week] summary')");
    const weeklyPermissions=await ev(`localStorage.getItem(${JSON.stringify(goalKey)})`);
    await ev("document.querySelector('[data-testid=balanced-week] summary').click();true");
    assert.equal(await ev("document.querySelectorAll('[data-testid=balanced-week] section').length"),7);
    assert.equal(await ev("document.querySelector('[data-testid=balanced-week]').innerText.includes('No running, jumping, bouncing or forced pivots.')"),true);
    assert.equal(await ev("[...document.querySelectorAll('[data-testid=balanced-week] section')].find(s=>s.innerText.startsWith('Sunday')).querySelector('button')===null"),true);
    await ev("[...document.querySelectorAll('[data-testid=balanced-week] section')].find(s=>s.innerText.startsWith('Saturday')).querySelector('button').click();true");
    await wait(`JSON.parse(localStorage.getItem(${JSON.stringify(normalKey)})).workoutId==='balanced-week-sat'`);
    const weekly=await state();
    assert.equal(weekly.session.phase,"ready");
    assert.equal(weekly.session.elapsedSeconds,0);
    assert.deepEqual(weekly.session.completedSetIds,[]);
    await ev("document.querySelector('[aria-label=\"Start workout\"]').click();true");
    await wait("document.querySelector('[data-testid=flex-live-cue]')?.textContent.includes('Review movement permissions')");
    assert.equal((await state()).session.phase,"ready");
    assert.equal(await ev(`localStorage.getItem(${JSON.stringify(goalKey)})`),weeklyPermissions);
    assert.equal(await ev(`localStorage.getItem(${JSON.stringify(historyKey)})`),null);
    await ev("document.querySelector('[data-testid=balanced-week] summary').click();true");
    console.log("PASS balanced-week UI: seven days, no-impact rule, review-only loading, unchanged permissions and no automatic history.");
    // Always reproduce the Monday treadmill ready screen even when CI runs
    // on a different day. This does not depend on the owner's local clock.
    await ev("[...document.querySelectorAll('button')].find(b=>b.innerText==='Training options').click();true");
    await ev(`(()=>{const s=document.querySelector('[aria-label="Choose workout"]');s.value='weekly-mon:part-1';if(!s.value)throw Error('Monday fixture missing');s.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
    await wait(`JSON.parse(localStorage.getItem(${JSON.stringify(normalKey)})).workoutId==='weekly-mon:part-1'`);
    await ev("[...document.querySelectorAll('button')].find(b=>b.innerText==='Hide training options').click();true");
    await wait("!!document.querySelector('[data-testid=watch-demo]') && !!document.querySelector('[data-testid=load-permitted-session]')");
    const before=await state();
    const savedPermissions=await ev(`localStorage.getItem(${JSON.stringify(goalKey)})`);
    assert.equal(before.session.phase,"ready");
    await ev("document.querySelector('[aria-label=\"Start workout\"]').click();true");
    await wait("document.querySelector('[data-testid=flex-live-cue]')?.textContent.includes('Review movement permissions')");
    assert.equal((await state()).session.phase,"ready");
    assert.equal(await ev("!!document.querySelector('[data-testid=physique-goal]')"),false,"Blocked Start opened cluttered settings");
    const clickActual=async selector=>{
      const point=await ev(`(()=>{const b=document.querySelector(${JSON.stringify(selector)});b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
      for(const type of ["mousePressed","mouseReleased"])await call("Input.dispatchMouseEvent",{type,...point,button:"left",clickCount:1});
    };
    await clickActual("[data-testid=watch-demo]");
    await wait("!!document.querySelector('[data-testid=watch-only-status]') && !!document.querySelector('[data-testid=coach-motion] video') && !document.querySelector('[data-testid=coach-motion] video').paused",30000);
    await wait("window.__nativeVoiceElements.some(a=>a.src.endsWith('/easyWalk.mp3')&&!a.paused&&a.currentTime>0.1&&!a.muted&&a.volume===1)",30000);
    await wait("document.querySelector('[data-flex-presence]').dataset.flexPresence==='speaking'");
    const playingNow=await ev("document.querySelector('[data-testid=coach-motion] video').currentTime");
    await wait(`Math.abs(document.querySelector('[data-testid=coach-motion] video').currentTime-${playingNow})>0.15`,10000);
    await sleep(1200);
    assert.equal((await state()).session.elapsedSeconds,0);
    assert.deepEqual((await state()).session.completedSetIds,[]);
    assert.equal(await ev(`localStorage.getItem(${JSON.stringify(historyKey)})`),null);
    await clickActual("[data-testid=watch-demo]");
    await wait("document.querySelector('[data-testid=coach-motion] video').paused && window.__nativeVoiceElements.every(a=>a.paused)");
    await clickActual("[data-testid=load-permitted-session]");
    await wait(`JSON.parse(localStorage.getItem(${JSON.stringify(normalKey)})).workoutId==='goal-v1:1:chest-press:lat-pulldown'`);
    const reviewed=await state();
    assert.equal(reviewed.session.phase,"ready");
    assert.equal(reviewed.session.elapsedSeconds,0);
    assert.deepEqual(reviewed.session.completedSetIds,[]);
    assert.equal(await ev(`localStorage.getItem(${JSON.stringify(goalKey)})`),savedPermissions);
    assert.equal(await ev(`localStorage.getItem(${JSON.stringify(historyKey)})`),null);
    assert.equal(await ev("!!document.querySelector('[data-testid=load-permitted-session]')"),false);
    assert.ok(await ev("document.documentElement.scrollWidth<=window.innerWidth+1"));
    // The explicit Start (not the load) starts actual playback. All results
    // are synthetic and isolated; no real workout has been performed.
    await clickActual("[data-testid=direct-stage-voice]");
    await wait("window.__nativeVoiceElements.some(a=>a.src.endsWith('/chestPress.mp3')&&!a.paused&&a.currentTime>0.1)",30000);
    assert.equal((await state()).session.elapsedSeconds,0);
    await clickActual('[aria-label="Start workout"]');
    await wait("window.__nativeVoiceElements.every(a=>a.paused)");
    await wait("!!document.querySelector('[aria-label=\"Pause workout\"]') && document.querySelector('[data-testid=coach-motion] video') && !document.querySelector('[data-testid=coach-motion] video').paused",30000);
    await wait(`JSON.parse(localStorage.getItem(${JSON.stringify(normalKey)})).session.elapsedSeconds>0`);
    await clickActual('[aria-label="Pause workout"]');
    await wait("!!document.querySelector('[aria-label=\"Start workout\"]')");
    assert.equal(await ev("document.querySelector('[aria-label=\"Complete set and advance\"]').disabled"),true);
    assert.equal(await ev(`localStorage.getItem(${JSON.stringify(historyKey)})`),null);
    // Revoked permission and hold block resume, never clear the hold.
    await ev(`localStorage.setItem(${JSON.stringify(holdKey)},'1');true`);
    const oldOrigin=await ev("performance.timeOrigin");
    await call("Page.reload");
    await wait(`performance.timeOrigin!==${oldOrigin} && !!document.querySelector('[data-testid=workout-permission-actions]')`);
    await clickActual('[aria-label="Start workout"]');
    await wait("document.querySelector('[data-testid=flex-live-cue]')?.textContent.includes('Workout held after a symptom report')");
    assert.equal(await ev("!!document.querySelector('[data-testid=load-permitted-session]')"),false);
    assert.equal(await ev("!!document.querySelector('[data-testid=watch-demo]')"),false);
    assert.equal(await ev("!!document.querySelector('[data-testid=direct-stage-voice]')"),false);
    assert.equal(await ev("document.querySelector('[aria-label=\"Complete set and advance\"]').disabled"),true);
    assert.equal(await ev(`localStorage.getItem(${JSON.stringify(holdKey)})`),"1");
    console.log("PASS blocked Start recovery: actual watch-only video progression, no workout timer/log, direct permitted session review with no goal changes, explicit Start playback, paused completion and symptom hold guards.");
  } else if (historyQA) {
    // A synthetic history only in this disposable, loopback browser. Do not
    // seed real accounts, real measurements, or production history.
    const historyKey="m3-flex:v2:workout-history:v1";
    const fixture=[{id:"qa-ended",day:"2026-12-20",title:"QA strength",ended:true,elapsedSeconds:120,expectedSets:2,sets:[
      {key:"qa:0",exerciseId:"qa",exerciseName:"QA curl",set:1,reps:10,actualLbs:45,targetLbs:50,prescribedSeconds:null,cleanForm:true},
      {key:"qa:1",exerciseId:"qa",exerciseName:"QA curl",set:2,reps:null,actualLbs:null,targetLbs:50,prescribedSeconds:null,cleanForm:null}
    ]}];
    await call("Page.addScriptToEvaluateOnNewDocument",{source:`if(!localStorage.getItem(${JSON.stringify(historyKey)}))localStorage.setItem(${JSON.stringify(historyKey)},${JSON.stringify(JSON.stringify(fixture))});`});
    await call("Page.navigate",{url:origin+"/progress"});
    await wait("document.querySelector('[data-testid=flex-known-volume]')?.innerText==='450'");
    await ev("document.querySelector('[data-testid=flex-history-session] summary').click();true");
    await ev("[...document.querySelectorAll('[data-testid=flex-history-session] button')].find(b=>b.innerText==='Edit set / notes').click();true");
    await wait("!!document.querySelector('[aria-label=\"Correct actual reps\"]')");
    const fill=(selector,value)=>ev(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});const proto=e.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
    await fill('[aria-label="Correct actual reps"]',"12");
    await fill('[aria-label="Correct actual weight"]',"40");
    await fill('[aria-label="Set notes"]',"QA corrected entry");
    await ev("[...document.querySelectorAll('button')].find(b=>b.innerText==='Save correction').click();true");
    await wait("document.querySelector('[data-testid=flex-known-volume]')?.innerText==='480' && document.body.innerText.includes('Correction saved')");
    let saved=await ev(`JSON.parse(localStorage.getItem(${JSON.stringify(historyKey)}))`);
    assert.equal(saved[0].sets[0].reps,10);
    assert.equal(saved[0].sets[0].actualLbs,45);
    assert.equal(saved[0].corrections[0].reps,12);
    assert.equal(saved[0].corrections[0].actualLbs,40);
    assert.equal(saved[0].corrections[0].note,"QA corrected entry");
    // CDP reload resolves before the old document disappears. Require a new
    // performance time origin AND the restored history/record controls.
    const beforeReload=await ev("performance.timeOrigin");
    await call("Page.reload");
    await wait(`performance.timeOrigin!==${beforeReload} && document.querySelector('[data-testid=flex-known-volume]')?.innerText==='480' && [...document.querySelectorAll('summary')].some(s=>s.innerText.includes('Personal bests'))`,30000);
    await ev("[...document.querySelectorAll('summary')].find(s=>s.innerText.includes('Personal bests')).click();true");
    await wait("document.body.innerText.includes('Best: 40 lb × 12')");
    await ev("document.querySelector('[data-testid=flex-history-session] summary').click();true");
    await wait("document.body.innerText.includes('QA corrected entry')");
    await call("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
    assert.ok(await ev("document.documentElement.scrollWidth<=window.innerWidth+1"),"Phone progress overflow");
    assert.equal(await ev(`localStorage.getItem(${JSON.stringify(normalKey)})`),null);
    console.log("PASS browser history editor, actual volume and personal best, notes and original record after refresh, phone layout and isolated storage");
    // Continue inside the same disposable browser with a separate synthetic
    // history for the actual catalog's exact hammer-curl movement.
    const curlFixture=(id,day)=>({id,day,title:"Synthetic strength QA",ended:true,elapsedSeconds:180,expectedSets:3,sets:Array.from({length:3},(_,i)=>({
      key:"li-hammer:"+i,exerciseId:"li-hammer",exerciseName:"Dumbbell hammer curl",set:i+1,reps:15,actualLbs:20,targetLbs:90,prescribedSeconds:null,cleanForm:true
    }))});
    const curlHistory=[curlFixture("qa-curl-new","2026-12-20"),curlFixture("qa-curl-old","2026-12-18")];
    await ev("localStorage.setItem("+JSON.stringify(historyKey)+","+JSON.stringify(JSON.stringify([...curlHistory,...saved]))+");true");
    await call("Page.navigate",{url:origin+"/v2"});
    await wait("document.body.innerText.includes('FLEX COACH MIRROR') && !!document.querySelector('[aria-label=\"Choose workout\"]') && !!localStorage.getItem("+JSON.stringify(normalKey)+")");
    await ev("[...document.querySelectorAll('button')].find(b=>b.innerText==='Training options').click();true");
    await wait("document.querySelector('aside')?.getBoundingClientRect().height>0");
    await ev(`(()=>{const s=document.querySelector('[aria-label="Choose workout"]');s.value='low-impact-pull';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
    await wait("JSON.parse(localStorage.getItem("+JSON.stringify(normalKey)+")||'{}').workoutId==='low-impact-pull'");
    await ev("[...document.querySelectorAll('aside button')].find(b=>b.innerText.includes('Dumbbell hammer curl')).click();true");
    await wait("document.querySelector('[data-testid=flex-load-review]')?.dataset.status==='review' && document.querySelector('[data-testid=flex-last-set]')?.textContent.includes('20 lb × 15')");
    assert.equal(await ev("document.querySelector('input[placeholder=\"Enter target weight\"]').value"),"");
    await ev("document.querySelector('[data-testid=flex-reuse-load]').click();true");
    await wait("document.querySelector('input[placeholder=\"Enter target weight\"]').value==='20'");
    assert.equal(await ev("document.querySelector('[aria-label=\"Set 1 actual weight pounds\"]').value"),"");
    assert.equal(await ev("document.querySelector('[aria-label=\"Set 1 actual reps\"]').value"),"");
    await ev("document.querySelector('[data-training-mode=glasses]').click();true");
    await wait("document.querySelector('[data-testid=flex-training-stage]').dataset.mode==='glasses'");
    assert.ok(await ev("!!document.querySelector('[aria-label=\"Set 1 actual weight pounds\"]')"));
    assert.ok(await ev("document.documentElement.scrollWidth<=window.innerWidth+1"),"Phone strength comparison overflow");
    // Apply a correction in synthetic history to verify immediate comparison
    // refresh from StorageEvent and a conservative block on progression.
    curlHistory[0].corrections=[{key:"li-hammer:0",actualLbs:17,reps:12,note:"QA correction"}];
    await ev("localStorage.setItem("+JSON.stringify(historyKey)+","+JSON.stringify(JSON.stringify([...curlHistory,...saved]))+");window.dispatchEvent(new StorageEvent('storage',{key:"+JSON.stringify(historyKey)+"}));true");
    await wait("document.querySelector('[data-testid=flex-last-set]')?.textContent.includes('17 lb × 12 (corrected)') && document.querySelector('[data-testid=flex-load-review]')?.dataset.status==='insufficient' && !document.querySelector('[data-testid=flex-reuse-load]')");
    // Restore qualifying historical evidence, but apply a symptom hold in the
    // disposable fixture. A real user has not started or changed permissions.
    curlHistory[0].corrections=[];
    await ev("localStorage.setItem("+JSON.stringify(historyKey)+","+JSON.stringify(JSON.stringify([...curlHistory,...saved]))+");localStorage.setItem('m3-flex:v2:symptom-hold:v1','1');true");
    const loadedBefore=await ev("performance.timeOrigin");
    await call("Page.reload");
    await wait("performance.timeOrigin!=="+loadedBefore+" && !!document.querySelector('[data-testid=flex-last-set]')",30000);
    await ev("[...document.querySelectorAll('button')].find(b=>b.innerText==='Training options').click();true");
    await wait("document.querySelector('[data-testid=flex-load-review]')?.dataset.status==='held' && !document.querySelector('[data-testid=flex-reuse-load]')");
    console.log("PASS browser strength comparison: exact exercise, two actual days, explicit target only, glasses actual inputs, correction refresh and symptom hold guard.");

  } else if (inventory) {
    // Technical verification of every library entry, not a visual/clinical
    // approval. No candidate is promoted by this test.
    await call("Page.navigate",{url:origin+"/demo-library"});
    await wait("!!document.querySelector('[data-testid=reviewed-demo-video]')");
    await wait("Object.keys(document.querySelector('input')).some(k=>k.startsWith('__reactFiber'))");
    const results=[];
    async function auditList(kind, selector, videoSelector) {
      const buttons=await ev("Array.from(document.querySelectorAll("+JSON.stringify(selector)+")).map(b=>b.innerText)");
      assert.ok(buttons.length,kind+" list is empty");
      for(let index=0;index<buttons.length;index++) {
        const result={kind,index,name:buttons[index],video:null,audio:null,error:null};
        try {
          const selected=await ev("(()=>{const b=document.querySelectorAll("+JSON.stringify(selector)+")["+index+"];b.click();return b.innerText})()");
          assert.equal(selected,buttons[index]);
          await wait("document.querySelectorAll("+JSON.stringify(selector)+")["+index+"]?.getAttribute('aria-pressed')==='true'");
          await wait("(()=>{const v=document.querySelector("+JSON.stringify(videoSelector)+");return !!v && v.readyState>=2 && v.videoWidth>0 && !v.error})()",20000);
          result.video=await ev("(()=>{const v=document.querySelector("+JSON.stringify(videoSelector)+");return {label:v.getAttribute('aria-label'),src:v.getAttribute('src'),width:v.videoWidth,height:v.videoHeight,duration:v.duration,muted:v.muted}})()");
          assert.ok(result.video.muted && result.video.duration>0,JSON.stringify(result.video));
          assert.ok(!result.video.src.includes('/media/qa/'),"Private review leaked");
          const displayName=buttons[index].split("\n")[0];
          assert.ok(result.video.label.includes(displayName),"Video label doesn't match selected exercise: "+JSON.stringify(result.video));
          await ev("document.querySelector("+JSON.stringify(videoSelector)+").play().then(()=>true)");
          await wait("(()=>{const v=document.querySelector("+JSON.stringify(videoSelector)+");return !v.paused && v.currentTime>0.18})()",12000);
          await ev("document.querySelector("+JSON.stringify(videoSelector)+").pause();true");
          if(kind==="reviewed") {
            const src=await ev("document.querySelector('audio[aria-label=\"Flex recorded coaching\"]')?.getAttribute('src')||null");
            if(src) {
              assert.match(src,/^\/media\/marcus-trainer\//);
              await ev("document.querySelector('audio[aria-label=\"Flex recorded coaching\"]').play().then(()=>true)");
              await wait("(()=>{const a=document.querySelector('audio[aria-label=\"Flex recorded coaching\"]');return !!a && !a.paused && a.currentTime>0.10 && !a.error})()",12000);
              result.audio=await ev("(()=>{const a=document.querySelector('audio[aria-label=\"Flex recorded coaching\"]');const v={src:a.getAttribute('src'),duration:a.duration};a.pause();return v})()");
            }
          }
        } catch(error) { result.error=String(error?.message??error); }
        results.push(result);
        console.log("MEDIA",JSON.stringify(result));
      }
    }
    await auditList("reviewed","button[aria-pressed]","[data-testid=reviewed-demo-video]");
    await ev("[...document.querySelectorAll('button')].find(b=>b.innerText.includes('Review candidates')).click();true");
    await wait("document.body.innerText.includes('Review only') && !!document.querySelector('video')");
    await auditList("candidate","button[aria-pressed]","video");
    await ev(`(()=>{const e=document.querySelector('input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'no exact exercise zzzyyy');e.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
    await wait("document.body.innerText.includes('No matching candidate video') && !document.querySelector('video')");
    await ev("[...document.querySelectorAll('button')].find(b=>b.innerText.includes('Back to reviewed demonstrations')).click();true");
    await wait("!!document.querySelector('[data-testid=reviewed-demo-video]')");
    await ev("[...document.querySelectorAll('button')].find(b=>b.innerText.includes('Video pending')).click();true");
    await wait("document.body.innerText.includes('Exercises awaiting video production') && !document.querySelector('video')");
    const pendingCount=await ev("document.querySelector('[role=status]')?.innerText");
    assert.equal(await ev(`localStorage.getItem(${JSON.stringify(normalKey)})`),null);
    assert.equal(await ev(`localStorage.getItem(${JSON.stringify(sessionKey)})`),null);
    const report={checkedAt:new Date().toISOString(),scope:"Technical playback only; no exercise, identity, natural voice, or injury-safety approval",reviewed:results.filter(r=>r.kind==="reviewed").length,candidates:results.filter(r=>r.kind==="candidate").length,pendingCount,failures:results.filter(r=>r.error).length,results};
    await mkdir("qa-results",{recursive:true});
    await writeFile("qa-results/exercise-media-inventory.json",JSON.stringify(report,null,2));
    assert.equal(report.failures,0,"Playback failures; see qa-results/exercise-media-inventory.json");
    console.log("PASS media inventory",JSON.stringify({reviewed:report.reviewed,candidates:report.candidates,pendingCount}));
  } else if (demoLibrary) {
    await call("Page.navigate",{url:origin+"/demo-library"});
    await wait("!!document.querySelector('[data-testid=reviewed-demo-panel] video') && document.body.innerText.includes('Exercise demonstrations')");
    await wait("document.querySelector('img[alt=\"Flex, your approved personal coach\"]')?.naturalWidth>0");
    await wait("Object.keys(document.querySelector('input')).some(k=>k.startsWith('__reactFiber'))");
    await sleep(500);
    const count=await ev("Number(document.querySelector('[role=status]').innerText.match(/(\\d+) total/)[1])");
    assert.ok(count>=30, "Reviewed library must reuse existing exercise video inventory");
    console.log("Reviewed demos indexed",count);
    await ev(`(()=>{const e=document.querySelector('input');const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(e,'machine chest press');e.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
    await wait("document.querySelector('[role=status]').innerText.includes('1 matching demonstrations')");
    await ev(`(()=>{const e=document.querySelector('select');e.value='athlete';e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
    await wait("document.querySelector('[data-testid=reviewed-demo-video]')?.getAttribute('aria-label').includes('Reviewed independent athlete')");
    const src=await ev("decodeURIComponent(document.querySelector('[data-testid=reviewed-demo-video]').getAttribute('src'))");
    assert.ok(src.includes('/media/recovered/chestPress.mp4'),src);
    const voice=await ev("document.querySelector('audio[aria-label=\"Flex recorded coaching\"]')?.getAttribute('src')");
    assert.equal(voice,"/media/marcus-trainer/chestPress.mp3");
    const wav=await fetch(origin+voice);
    assert.ok(wav.ok && wav.headers.get("content-type")?.includes("audio"));
    await wav.arrayBuffer();
    await ev("document.querySelector('[data-testid=reviewed-demo-video]').play().then(()=>true)");
    await wait("(()=>{const v=document.querySelector('[data-testid=reviewed-demo-video]');return v.muted&&!v.paused&&v.currentTime>0})()");
    await ev("document.querySelector('[data-testid=reviewed-demo-video]').muted=false;true");
    await wait("document.querySelector('[data-testid=reviewed-demo-video]').muted");
    console.log("PASS machine chest press athlete video moves, stays muted; matching Flex voice accessible");
    await call("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
    assert.ok(await ev("document.documentElement.scrollWidth<=window.innerWidth+1"),"Phone library overflow");
    await ev(`(()=>{const e=document.querySelector('input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'no exact exercise zzzyyy');e.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
    await wait("document.body.innerText.includes('No reviewed video matches') && !document.querySelector('[data-testid=reviewed-demo-video]')");
    await ev("[...document.querySelectorAll('button')].find(x=>x.innerText.includes('Review candidates')).click();true");
    await wait("document.body.innerText.includes('57 cinematic-style candidate videos') && document.body.innerText.includes('Review only')");
    assert.ok((await ev("decodeURIComponent(document.querySelector('video').getAttribute('src'))")).includes('/media/cinematic-preview/'));
    await ev("[...document.querySelectorAll('button')].find(x=>x.innerText.includes('Back to reviewed demonstrations')).click();true");
    await wait("!!document.querySelector('[data-testid=reviewed-demo-video]')");
    assert.equal(await ev(`localStorage.getItem(${JSON.stringify(normalKey)})`),null);
    assert.equal(await ev(`localStorage.getItem(${JSON.stringify(sessionKey)})`),null);
    console.log("PASS phone search, no-result clearing, 57 distinct review candidates, no session/history mutation");
  } else if (castReview) {
    // Use only a disposable browser. Seed a late warmup-independent checkpoint
    // to test the athlete boundary, not the full-duration workout.
    const path = origin + "/v2?cardio-preview=1";
    const state = () => ev(`JSON.parse(localStorage.getItem(${JSON.stringify(sessionKey)})||'{}').session`);
    const identity = () => ev(`(()=>{const p=document.querySelector('img[alt="Flex, your approved personal coach"]');const s=document.querySelector('[data-flex-presence]');return {portrait:p?.getAttribute('src'),loaded:!!p?.naturalWidth,voice:s?.textContent.split('Voice')[1]?.trim(),label:document.querySelector('[data-testid="coach-motion"]')?.getAttribute('aria-label'),visible:document.querySelector('section h2')?.parentElement?.innerText}})()`);
    const awaitReady = () => wait("document.body.innerText.includes('QA preview') && !!document.querySelector('[data-testid=coach-motion]')");
    const buttonStart = async () => {
      const point = await ev(`(()=>{let b=document.querySelector('button[aria-label="Start workout"]');b.scrollIntoView({block:'center'});let r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
      for (const type of ["mousePressed","mouseReleased"]) await call("Input.dispatchMouseEvent",{type,...point,button:"left",clickCount:1});
    };
    await call("Page.navigate",{url:path});
    await wait("[...document.querySelectorAll('option')].some(x=>x.value==='low-impact-follow-along')");
    await ev("(()=>{const s=[...document.querySelectorAll('select')].find(x=>[...x.options].some(o=>o.value==='low-impact-follow-along'));s.value='low-impact-follow-along';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
    await awaitReady();
    await wait(`JSON.parse(localStorage.getItem(${JSON.stringify(sessionKey)})||'{}').workoutId==='low-impact-follow-along'`);
    const seed = async () => ev(`(()=>{const p=JSON.parse(localStorage.getItem(${JSON.stringify(sessionKey)}));p.session={...p.session,phase:'work',exerciseIndex:2,setIndex:0,elapsedSeconds:300,phaseSecondsLeft:40,running:false};localStorage.setItem(${JSON.stringify(sessionKey)},JSON.stringify(p));return true})()`);
    await seed();
    await call("Page.navigate",{url:path});
    await wait("document.querySelector('[data-testid=coach-motion]')?.getAttribute('aria-label')==='Approved Flex demonstration: Band pull-aparts'");
    await wait("document.querySelector('img[alt=\"Flex, your approved personal coach\"]')?.naturalWidth>0");
    const approved=await identity();
    assert.ok(approved.portrait && approved.loaded && /Marcus/.test(approved.voice),JSON.stringify(approved));
    assert.match(await ev("document.querySelector('[data-testid=coach-motion]').getAttribute('data-url')"),/bandPullApart/i);
    assert.ok(!(await ev("document.querySelector('[data-testid=coach-motion]').getAttribute('data-url')")).includes('/media/qa/'));
    console.log("PASS original approved band demonstration; Flex identity and voice present",approved.voice);
    await seed();
    await call("Page.navigate",{url:path+"&band-review=1"});
    await wait("document.querySelector('[data-testid=coach-motion]')?.getAttribute('aria-label')==='Independent athlete demonstration (review only): Band pull-aparts'");
    await wait("/athlete demo/i.test(document.body.innerText) && /flex coaching/i.test(document.body.innerText)");
    await wait("document.querySelector('img[alt=\"Flex, your approved personal coach\"]')?.naturalWidth>0");
    const candidate=await identity();
    assert.equal(candidate.portrait,approved.portrait);
    assert.equal(candidate.voice,approved.voice);
    await buttonStart();
    await wait("(()=>{const v=document.querySelector('[data-testid=coach-motion] video');return !!v && decodeURIComponent(v.currentSrc).includes('/media/qa/bandPullApart-review.mp4') && !v.paused && v.muted && v.currentTime>0})()",30000);
    await wait(`JSON.parse(localStorage.getItem(${JSON.stringify(sessionKey)})||'{}').session.elapsedSeconds>=303`,30000);
    assert.equal((await state()).exerciseIndex,2);
    assert.equal(await ev(`localStorage.getItem(${JSON.stringify(normalKey)})`),null);
    console.log("PASS actual alternate athlete moving/muted, same Flex portrait and voice, advancing timer, normal history isolated");
    await call("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await wait("/athlete demo/i.test(document.body.innerText) && /flex coaching/i.test(document.body.innerText)");
    assert.ok(await ev("document.documentElement.scrollWidth<=window.innerWidth+1"),"Phone UI horizontal overflow");
    assert.equal((await identity()).portrait,approved.portrait);
    console.log("PASS phone viewport coach/athlete distinction without horizontal overflow");
    await call("Page.navigate",{url:origin+"/v2"});
    await wait("!!document.querySelector('img[alt=\"Flex, your approved personal coach\"]') && document.querySelectorAll('select option').length>2");
    assert.equal(await ev("[...document.querySelectorAll('option')].some(x=>x.value==='low-impact-follow-along')"),false);
    assert.equal(await ev("document.querySelector('[data-testid=coach-motion]')?.getAttribute('data-url')?.includes('/media/qa/')||false"),false);
    console.log("PASS normal route does not offer the unreleased cardio or select candidate");
  } else {
    await call("Page.navigate", { url: origin + "/v2?cardio-preview=1" + (bandReview ? "&band-review=1" : "") });
    await wait("[...document.querySelectorAll('option')].some(x=>x.value==='low-impact-follow-along')");
    await ev("(()=>{const s=[...document.querySelectorAll('select')].find(x=>[...x.options].some(o=>o.value==='low-impact-follow-along'));s.value='low-impact-follow-along';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
    await wait("document.body.innerText.includes('QA preview')");
    const state = () => ev(`JSON.parse(localStorage.getItem(${JSON.stringify(sessionKey)})||'{}').session`);
    const point = await ev(`(()=>{let b=document.querySelector('button[aria-label="Start workout"]');b.scrollIntoView({block:'center'});let r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    for (const type of ["mousePressed", "mouseReleased"]) {
      await call("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
    }
    await wait(`JSON.parse(localStorage.getItem(${JSON.stringify(sessionKey)})||'{}').session?.elapsedSeconds>=2`, 30000);
    let last = -1, lastProgress = Date.now(), lastReport = 0;
    const deadline = Date.now() + (smoke ? 120000 : 1500000);
    const phases = [];
    let injectedPause = false;
    const verifiedBandRounds = new Set();
    const verifiedMotionPhases = new Set();
    const motionKeys = ["hammerCurl","lateralRaise","bandPullApart","seatedRow","jabCross"];
    while (Date.now() < deadline) {
      const session = await state();
      assert.ok(session.elapsedSeconds >= last, "Clock regressed");
      if (session.elapsedSeconds > last) { last = session.elapsedSeconds; lastProgress = Date.now(); }
      const key = [session.phase, session.exerciseIndex, session.setIndex].join(":");
      if (phases.at(-1) !== key) {
        assert.equal(key, expected[phases.length], "Unexpected phase/round order");
        phases.push(key);
        console.log("PHASE", key, session.elapsedSeconds);
      }
      if (["warmup","work","cooldown"].includes(session.phase) && !verifiedMotionPhases.has(key)) {
        const motionKey=session.phase==="warmup"?"shoulderMobility":session.phase==="cooldown"?"chestMobility":motionKeys[session.exerciseIndex];
        const allowedPath=bandReview && motionKey==="bandPullApart"?"/media/qa/bandPullApart-review.mp4":"/media/approved/"+motionKey+".mp4";
        const media=await ev(`(()=>{const v=document.querySelector('[data-testid=coach-motion] video');return v?{url:decodeURIComponent(v.currentSrc),playing:!v.paused&&v.currentTime>0.18,muted:v.muted,ready:v.readyState,error:v.error?.code??null}:null})()`);
        if(media?.playing && media.ready>=2) {
          assert.ok(!media.error && media.muted && media.url.includes(allowedPath),"Incorrect media: "+JSON.stringify({key,allowedPath,media}));
          verifiedMotionPhases.add(key);
          console.log("MOTION VERIFIED",key,motionKey);
        }
      }
      if (bandReview && session.phase === "work" && session.exerciseIndex === 2 && !verifiedBandRounds.has(session.setIndex)) {
        const usingCandidate = await ev(`(()=>{const v=document.querySelector('[data-testid="coach-motion"] video');return !!v && decodeURIComponent(v.currentSrc).includes("/media/qa/bandPullApart-review.mp4") && !v.paused && v.currentTime>0})()`);
        if (usingCandidate) { verifiedBandRounds.add(session.setIndex); console.log("Candidate playback verified in round", session.setIndex + 1); }
      }
      if (Date.now() - lastReport >= 10000) {
        lastReport = Date.now();
        console.log("HEARTBEAT", session.elapsedSeconds, await ev(`({
          running: !!document.querySelector('button[aria-label="Pause workout"]'),
          stage: document.querySelector('[data-testid="coach-motion"] video')?.currentTime,
          visible: !document.hidden, paused: document.querySelector('[data-testid="coach-motion"] video')?.paused
        })`));
      }
      // In smoke mode only, simulate an unexpected browser media pause and
      // require playback and the clock to recover without a user tap.
      if (smoke && !injectedPause && session.elapsedSeconds >= 10) {
        injectedPause = true;
        await ev(`document.querySelector('[data-testid="coach-motion"] video').pause(); true`);
        console.log("Injected unexpected video pause at", session.elapsedSeconds);
      }
      if (smoke && session.elapsedSeconds >= 45) {
        assert.equal(session.phase, "warmup");
        assert.ok(injectedPause, "Unexpected pause was exercised");
        assert.ok(verifiedMotionPhases.has("warmup:0:0"),"Matching moving warm-up did not play");
        assert.equal(await ev(`localStorage.getItem(${JSON.stringify(normalKey)})`), null);
        console.log("PASS 45-second live loop regression test");
        break;
      }
      if (session.phase === "complete") {
        assert.equal(session.elapsedSeconds, 1180);
        assert.deepEqual(phases, expected);
        assert.equal(verifiedMotionPhases.size,17,"All 15 work phases plus warm-up and cooldown must have matching moving playback");
        if (bandReview) assert.equal(verifiedBandRounds.size, 3, "Candidate must move in each of three band work intervals");
        assert.equal(await ev(`localStorage.getItem(${JSON.stringify(normalKey)})`), null);
        await mkdir("qa-results",{recursive:true});
        await writeFile("qa-results/cardio-full-session.json",JSON.stringify({elapsedSeconds:session.elapsedSeconds,phases,movingPhases:[...verifiedMotionPhases],previewIsolated:true,scope:"Real browser clock and matching recorded media playback; not visual or clinical certification"},null,2));
        console.log("PASS full 19:40 live workout and preview isolation");
        break;
      }
      if (Date.now() - lastProgress > 30000) {
        console.log('STALL UI', await ev(`({running:!!document.querySelector('button[aria-label="Pause workout"]'),visibility:document.visibilityState,focused:document.hasFocus(),text:document.body.innerText.slice(0,3500)})`));
        const media = await ev("Array.from(document.querySelectorAll('video,audio')).map(x=>({src:x.currentSrc,paused:x.paused,time:x.currentTime,ready:x.readyState,error:x.error?.message}))");
        throw Error("Clock stalled: " + JSON.stringify({ session, media }));
      }
      await sleep(500);
    }
    const final = await state();
    assert.ok(smoke ? final.elapsedSeconds >= 45 : final.phase === "complete", "Live QA timed out");
  }
} finally {
  socket?.close();
  edge?.kill();
  server?.kill();
  await sleep(500);
  await rm(root, { recursive: true, force: true }).catch(() => {});
}
