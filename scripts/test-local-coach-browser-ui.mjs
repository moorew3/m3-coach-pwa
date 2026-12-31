// Candidate UI acceptance only: disposable browser, isolated production build,
// synthetic local gateway responses. Never connects to the live hosted site,
// real LocalAgent, user's browser, actual workout records or AI model.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const preview='http://127.0.0.1:18769';
const hosted='https://m3-coach-v2-visual-production.up.railway.app';
const profile=await mkdtemp(join(tmpdir(),'flex-local-ui-'));
const browser=process.env.FLEX_QA_BROWSER||'chromium';
const key='ab'.repeat(32), wrong='00'.repeat(32);
let server,chrome,socket;
try{
  assert.equal(await fetch(preview).then(()=>true).catch(()=>false),false,'Preview port in use');
  server=spawn(process.execPath,['.output/server/index.mjs'],{env:{...process.env,PORT:'18769',HOST:'127.0.0.1'},stdio:'ignore'});
  for(let i=0;i<80;i++){if((await fetch(preview+'/v2').catch(()=>null))?.ok)break;if(i===79)throw Error('Preview failed');await sleep(250);}
  chrome=spawn(browser,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
  let port;
  for(let i=0;i<80&&!port;i++){const s=await readFile(join(profile,'DevToolsActivePort'),'utf8').catch(()=>null);if(s)port=s.split('\n')[0];else await sleep(250);}
  assert.ok(port,'Disposable Chromium did not start');
  const pages=await fetch('http://127.0.0.1:'+port+'/json/list').then(r=>r.json());
  socket=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
  await new Promise((r,j)=>{socket.onopen=r;socket.onerror=j});
  let id=0; const pending=new Map(), routeErrors=[];
  const call=(method,params={})=>new Promise((resolve,reject)=>{
    const n=++id,t=setTimeout(()=>{pending.delete(n);reject(Error('CDP timeout: '+method))},20000);
    pending.set(n,m=>{clearTimeout(t);if(m.error)reject(Error(JSON.stringify(m.error)));else resolve(m.result)});
    socket.send(JSON.stringify({id:n,method,params}));
  });
  // Fulfil every HTTP(S) browser request with the owned isolated preview or
  // a failure. Never send a request to the actual production domain. No
  // Chrome permission override, unsafe launch flag or production config change.
  let allowManualMedia=false;
  const route=async ({requestId,request,resourceType})=>{
    const u=new URL(request.url);
    const manualMedia=allowManualMedia&&u.pathname==='/api/public/exercise-video'&&u.searchParams.get('path')==='/media/recovered/chestPress.mp4';
    if(manualMedia&&u.origin===preview){await call('Fetch.continueRequest',{requestId});return;}
    if(![hosted,preview].includes(u.origin)||request.method!=='GET'||(resourceType==='Media'&&!manualMedia||(resourceType==='Image'&&!u.pathname.startsWith('/media/manual-guides/')))||(u.pathname.startsWith('/api/public/exercise-video')&&!manualMedia)||(u.pathname.startsWith('/media/')&&!u.pathname.startsWith('/media/manual-guides/'))){
      await call('Fetch.failRequest',{requestId,errorReason:'BlockedByClient'});return;
    }
    const range=Object.entries(request.headers).find(([k])=>k.toLowerCase()==='range')?.[1];
    const result=await fetch(preview+u.pathname+u.search,{redirect:'manual',headers:manualMedia&&range?{Range:range}:{}});
    const headers=[...result.headers].filter(([n])=>!['content-length','content-encoding','transfer-encoding','connection','set-cookie'].includes(n.toLowerCase())).map(([name,value])=>({name,value}));
    await call('Fetch.fulfillRequest',{requestId,responseCode:result.status,responseHeaders:headers,body:Buffer.from(await result.arrayBuffer()).toString('base64')});
  };
  socket.onmessage=e=>{
    const m=JSON.parse(e.data);
    if(m.method==='Fetch.requestPaused')route(m.params).catch(async e=>{routeErrors.push(String(e.message));await call('Fetch.failRequest',{requestId:m.params.requestId,errorReason:'Failed'}).catch(()=>{})});
    if(pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}
  };
  const ev=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+r.exceptionDetails.text);return r.result.value;};
  const wait=async (expression,ms=18000)=>{for(let i=0;i<ms/100;i++){if(await ev(expression).catch(()=>false))return;await sleep(100);}throw Error('Timed out: '+expression+'; routing errors '+JSON.stringify(routeErrors.slice(0,3)));};
  const click=async expression=>ev('('+expression+').click();true');
  const status='document.querySelector("[data-testid=flex-local-status]")?.innerText';
  const diag='document.querySelector("[data-testid=flex-local-diagnostic]")?.innerText';
  const count=()=>ev('window.__fixture.calls.filter(x=>x.url.endsWith("/intent")).length');
  const total=()=>ev('window.__fixture.calls.length');
  const fill=async (label,value)=>ev(`(()=>{const el=document.querySelector(${JSON.stringify('[aria-label="'+label+'"]')});if(!el)throw Error('Missing field');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
  const submit=async label=>click('document.querySelector('+JSON.stringify('[aria-label="'+label+'"]')+').closest("form").querySelector("button[type=submit]")');
  const pair=async k=>{await fill('Local gateway pairing key',k);await submit('Local gateway pairing key');};
  const question=async q=>{await fill('Ask Flex',q);await wait('!document.querySelector(\'[aria-label="Ask Flex"]\').closest("form").querySelector("button").disabled');await submit('Ask Flex');};
  await call('Page.enable');
  await call('Fetch.enable',{patterns:[{urlPattern:'http*',requestStage:'Request'}]});
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`try{
    sessionStorage.setItem('m3-v2-entrance-seen','1');
    localStorage.setItem('m3-flex:physique-goal:v1',JSON.stringify({clearance:'cleared',priorities:[],approvedMovements:[]}));
    const fixture=window.__fixture={calls:[],health:'ok',intent:'ok',aborts:0};
    const native=window.fetch.bind(window);
    window.fetch=async (input,opts={})=>{
      const url=typeof input==='string'?input:input.url;
      if(!url.startsWith('http://127.0.0.1:17884/'))return native(input,opts);
      const key=new Headers(opts.headers).get('Authorization');
      fixture.calls.push({url,method:opts.method||'GET',body:opts.body||null,authorized:key==='Bearer '+${JSON.stringify(key)},credentials:opts.credentials,cache:opts.cache});
      const type=url.endsWith('/health')?'health':'intent';
      const mode=fixture[type];
      if(mode==='stall')return new Promise((resolve,reject)=>{opts.signal.addEventListener('abort',()=>{fixture.aborts++;reject(new DOMException('Cancelled','AbortError'))},{once:true});});
      if(key!=='Bearer '+${JSON.stringify(key)}||mode==='auth')return new Response('{}',{status:401});
      if(mode==='busy')return new Response('{}',{status:429});
      if(mode==='offline')return new Response('{}',{status:503});
      if(type==='health')return Response.json({version:1,reachable:true,scope:'read-only-intent'});
      return Response.json({version:1,modelVerified:true,intent:mode==='unknown'?'unknown':'encouragement',text:'RAW_MODEL_CANARY_NEVER_DISPLAY'});
    };
  }catch{}`});
  await call('Page.navigate',{url:hosted+'/v2'});
  const ready='document.body.innerText.includes("FLEX COACH MIRROR") && !!localStorage.getItem("m3-coach-v2-local-session-v1")';
  await wait(ready); assert.equal(await ev('location.origin'),hosted);
  await click('[...document.querySelectorAll("button")].find(b=>b.innerText==="Training options")');
  await wait('!!document.querySelector("[data-testid=flex-local-pairing]")');
  await click('document.querySelector("[data-testid=flex-local-pairing] summary")');
  await wait(status+'?.includes("Not connected")');
  assert.equal(await total(),0,'Must not auto-pair');
  // Select the reviewed low-impact pull workout for the synthetic cleared profile.
  await ev(`(()=>{const s=document.querySelector('[aria-label="Choose workout"]');s.value='low-impact-pull';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
  await wait('JSON.parse(localStorage.getItem("m3-coach-v2-local-session-v1")).workoutId==="low-impact-pull"');
  // Bad format, wrong key, cancellation and no request prior to confirmation.
  await pair('invalid');await wait(diag+'?.includes("64-character")');assert.equal(await total(),0);
  await pair(wrong);await wait(diag+'?.includes("key rejected")');assert.equal(await total(),1);
  await ev('window.__fixture.health="stall";true');await pair(key);await wait(status+'?.includes("Checking")');await wait('window.__fixture.calls.length===2');
  await click('[...document.querySelectorAll("button")].find(b=>b.innerText==="Disconnect local AI")');
  await wait(status+'?.includes("Not connected")');await wait('window.__fixture.aborts===1');
  assert.equal(await count(),0);
  await ev('window.__fixture.health="ok";true');await pair(key);await wait(status+'?.includes("model not yet verified")');
  assert.equal(await ev('document.querySelector(\'[aria-label="Local gateway pairing key"]\')===null'),true);
  await question('How many reps and sets?');await wait('document.querySelector("[data-testid=flex-conversation-reply]")?.innerText.toLowerCase().includes("flex · answer")');assert.equal(await count(),0);
  // The actual visible question path must not confuse prescribed reps with
  // observed reps or call the classifier when there is no camera evidence.
  assert.equal(await ev('document.querySelector("[data-testid=v2-camera-tracker]")?.dataset.cameraStatus'),'off');
  await question('How many reps did I do?');
  await wait('document.querySelector("[data-testid=flex-conversation-reply]")?.innerText.includes("cannot reliably count")');
  assert.equal(await ev('!!document.querySelector("[data-testid=flex-marcus-reply]")'),false);
  await question('How does my form look?');
  await wait('document.querySelector("[data-testid=flex-conversation-reply]")?.innerText.includes("cannot reliably see your form")');
  assert.equal(await count(),0);
  console.log('PASS camera-off UI: actual count and form questions acknowledge missing camera evidence, no model request or recording.');
  await question('How many reps and sets?');await wait('document.querySelector("[data-testid=flex-conversation-reply]")?.innerText.includes("Set 1 of")');
  await question('And last time?');await wait('document.querySelector("[data-testid=flex-conversation-reply]")?.innerText.includes("No comparable previous recorded")');
  await question('And how many did I actually do?');await wait('document.querySelector("[data-testid=flex-conversation-reply]")?.innerText.includes("cannot reliably count")');
  await question('Say that again');await wait('document.querySelector("[data-testid=flex-conversation-reply]")?.innerText.includes("You: Say that again") && document.querySelector("[data-testid=flex-conversation-reply]")?.innerText.includes("cannot reliably count")');
  assert.equal(await count(),0);
  console.log('PASS contextual follow-up UI: target, previous actual, observed count and fresh repeat without a model request.');
  await click('document.querySelector("[data-testid=flex-test-local-ai]")');await wait('!!document.querySelector("[data-testid=flex-local-interpreted]")');await wait(status+'?.includes("model responded")');
  assert.equal(await count(),1);
  assert.equal(await ev('document.body.innerText.includes("RAW_MODEL_CANARY_NEVER_DISPLAY")'),false);
  assert.deepEqual(await ev('JSON.parse(window.__fixture.calls.find(x=>x.url.endsWith("/intent")).body)'),{question:'Can you give me a quick pep talk?'});
  await ev('window.__fixture.intent="unknown";true');await click('document.querySelector("[data-testid=flex-test-local-ai]")');await wait(diag+'?.includes("did not match a supported question")');
  assert.ok((await ev(status)).includes('model responded'));assert.equal(await count(),2);
  assert.equal(await ev('!!document.querySelector("[data-testid=flex-local-interpreted]")'),false);
  await ev('window.__fixture.intent="busy";true');await question('Can you give me a different pep talk?');await wait(diag+'?.includes("Local model busy")');assert.ok((await ev(status)).includes('connected'));
  await ev('window.__fixture.intent="auth";true');await question('Can you give me another pep talk?');await wait(diag+'?.includes("key rejected")');await wait(status+'?.includes("unavailable")');
  await ev('window.__fixture.intent="ok";true');await pair(key);await wait(status+'?.includes("model not yet verified")');
  // A safety report cancels a pending ordinary response and never sends symptoms.
  await ev('window.__fixture.intent="stall";true');const before=await count();await question('Can you give me a quick pep talk?');await wait('window.__fixture.calls.filter(x=>x.url.endsWith("/intent")).length==='+String(before+1));
  await question('I have chest pain');await wait('document.body.innerText.includes("Workout paused for safety")');
  assert.equal(await count(),before+1);await wait('window.__fixture.aborts===2');
  assert.ok(await ev('document.body.innerText.includes("seek emergency medical help")'));
  assert.ok(await ev('Object.entries(localStorage).concat(Object.entries(sessionStorage)).every(([k,v])=>!String(v).includes('+JSON.stringify(key)+'))'));
  await click('[...document.querySelectorAll("button")].find(b=>b.innerText==="Disconnect local AI")');await wait(status+'?.includes("Not connected")');
  console.log('PASS candidate rendered UI: no automatic pairing, bad format/key, cancellation, authenticated pairing, direct and interpreted questions, no raw model output or private context, busy fallback, auth loss, symptom hold and abort, memory-only key, disconnect.');
  // Off-origin build must not expose pairing controls.
  // Still use the intercepted browser; route the local preview through CDP too.
  await call('Page.navigate',{url:preview+'/v2'});await wait(ready);
  await click('[...document.querySelectorAll("button")].find(b=>b.innerText==="Training options")');
  await wait('document.querySelector("aside")?.getBoundingClientRect().height>0');
  assert.equal(await ev('!!document.querySelector("[data-testid=flex-local-pairing]")'),false);
  console.log('PASS pairing controls hidden away from exact authorized HTTPS origin.');
  // Reproduce the owner's actual blocked-rest-day conversation. These are
  // disposable QA profile values, never the user's movement permissions.
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`try{
    localStorage.setItem('m3-flex:physique-goal:v1',JSON.stringify({clearance:'restricted',priorities:[],approvedMovements:[]}));
    localStorage.removeItem('m3-flex:v2:symptom-hold:v1');
  }catch{}`});
  await call('Page.navigate',{url:hosted+'/v2'});await wait(ready);
  await wait('document.body.innerText.includes("This workout is not permitted by your saved movement settings.")');
  await click('[...document.querySelectorAll("button")].find(b=>b.innerText==="Training options")');
  await wait('!!document.querySelector("[data-testid=flex-local-pairing]")');
  await click('document.querySelector("[data-testid=flex-local-pairing] summary")');
  await wait(status+'?.includes("Not connected")');
  await pair(key);await wait(status+'?.includes("model not yet verified")');
  await question('Can you give me a quick pep talk?');
  await wait('!!document.querySelector("[data-testid=flex-local-interpreted]")');
  await wait(status+'?.includes("model responded")');
  assert.equal(await count(),1);
  assert.match(await ev('document.querySelector("[data-testid=flex-conversation-reply]").innerText'),/recover|rest/i);
  assert.ok(await ev('document.body.innerText.includes("This workout is not permitted by your saved movement settings.")'));
  await question('Where do I place my hands?');
  await wait('document.querySelector("[data-testid=flex-conversation-reply]")?.innerText.includes("Where do I place my hands?") && !document.querySelector("[data-testid=flex-local-interpreted]")');
  assert.equal(await count(),1,'Blocked exercise question must not reach model');
  await wait('document.querySelector("[data-testid=flex-conversation-reply]")?.innerText.includes("do not allow this workout to start")');
  await question('How do I do this?');
  await wait('document.querySelector("[data-testid=flex-conversation-reply]")?.innerText.includes("How do I do this?") && document.querySelector("[data-testid=flex-conversation-reply]")?.innerText.includes("do not allow this workout to start")');
  assert.equal(await count(),1);
  assert.equal(await ev('!!document.querySelector("[data-testid=flex-marcus-reply]")'),false);
  assert.equal(await ev('JSON.parse(localStorage.getItem("m3-flex:physique-goal:v1")).clearance'),'restricted');
  assert.ok(await ev('document.body.innerText.includes("This workout is not permitted by your saved movement settings.")'));
  console.log('PASS restricted rest-day encouragement uses the paired interpreter; exercise question stays local, clearance unchanged and workout remains blocked.');

  // The owner requested optional weak-point work on rest days. No permission
  // change, automatic start, history write or local inference is allowed.
  await question("Let's work on my weaker body parts today");
  await wait(`!!document.querySelector('[aria-label="Weak-point muscle group"]')`);
  const chooseChest=()=>ev(`(()=>{const el=document.querySelector('[aria-label="Weak-point muscle group"]');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,'Chest');el.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
  const weakLoad='document.querySelector("[data-testid=load-weak-point-review]")';
  const weakStatus='document.querySelector("[data-testid=weak-point-review-status]")?.innerText';
  await chooseChest();
  await click('document.querySelector("[data-testid=weak-point-review] input[type=checkbox]")');
  await wait(weakStatus+'?.includes("No matching individually permitted exercise")');
  assert.equal(await ev(weakLoad+'.disabled'),true);
  assert.equal(await count(),1,"Review requests must not invoke the local model");
  // Fresh disposable fixture: one individually approved movement, no prior
  // recorded workout or session state. The user is not being cleared here.
  const resetHistoryFixture=await call('Page.addScriptToEvaluateOnNewDocument',{source:`try{
    localStorage.setItem('m3-flex:physique-goal:v1',JSON.stringify({clearance:'restricted',priorities:[],approvedMovements:['chest-press']}));
    localStorage.removeItem('m3-coach-v2-local-session-v1');
    localStorage.removeItem('m3-flex:v2:workout-history:v1');
  }catch{}`});
  await call('Page.navigate',{url:hosted+'/v2'});await wait(ready);
  await click('document.querySelector("[data-testid=weak-point-review] button")');
  await wait(`!!document.querySelector('[aria-label="Weak-point muscle group"]')`);
  await chooseChest();
  await wait(weakStatus+'?.includes("Confirm you feel recovered")');
  assert.equal(await ev(weakLoad+'.disabled'),true);
  await click('document.querySelector("[data-testid=weak-point-review] input[type=checkbox]")');
  await wait('!'+weakLoad+'?.disabled && '+weakStatus+'?.includes("Review the selected exercises")');
  await click(weakLoad);
  const snapshot='JSON.parse(localStorage.getItem("m3-coach-v2-local-session-v1")||"{}")';
  await wait(snapshot+'.workoutId==="goal-v1:weak:Chest:chest-press"');
  const loaded=await ev(snapshot);
  assert.equal(loaded.session.phase,"ready");
  assert.equal(loaded.session.running,false);
  assert.equal(loaded.session.completedSetIds.length,0);
  assert.equal(loaded.session.workout.exercises.length,1);
  assert.equal(loaded.session.workout.exercises[0].sets,1);
  assert.deepEqual(loaded.session.targetWeights,{});
  assert.deepEqual(await ev('JSON.parse(localStorage.getItem("m3-flex:physique-goal:v1"))'),{clearance:"restricted",priorities:[],approvedMovements:["chest-press"]});
  assert.equal(await ev('localStorage.getItem("m3-flex:v2:workout-history:v1")'),null);
  assert.equal(await ev(`!!document.querySelector('[aria-label="Pause workout"]')`),false);
  console.log("PASS optional weak-point UI: restricted no-permission block, explicit recovery confirmation, exact approved movement loaded ready, no auto-start, no new record or AI request.");

  // Review boxing skills while the synthetic movement profile remains restricted.
  // No actual clip is downloaded by this fixture; it validates exact selection
  // and watch/control wiring. Existing playback tests cover media separately.
  await click('[...document.querySelectorAll("button")].find(b=>b.innerText==="Training options")');
  await wait('!!document.querySelector("[data-testid=flex-local-pairing]")');
  await question("Teach me kickboxing");
  await wait('!!document.querySelector("[data-testid=combat-study]")');
  const lessonSelect=`document.querySelector('[aria-label="Combat lesson skill"]')`;
  const lessonLoad='document.querySelector("[data-testid=load-combat-study]")';
  assert.equal(await ev(lessonSelect+'.value'),'boxing-stance');
  assert.equal(await ev(snapshot+'.workoutId'),'goal-v1:weak:Chest:chest-press');
  await ev(`(()=>{const el=${lessonSelect};Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,'kick-front');el.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
  await wait('!'+lessonLoad+'?.disabled');
  await click(lessonLoad);
  await wait(snapshot+'.workoutId==="combat-study-v1:kick-front"');
  const lesson=await ev(snapshot);
  assert.equal(lesson.session.phase,'ready');
  assert.equal(lesson.session.running,false);
  assert.equal(lesson.session.workout.exercises.length,1);
  assert.equal(lesson.session.workout.exercises[0].id,'kick-front');
  assert.equal(lesson.session.workout.exercises[0].sets,3);
  assert.equal(lesson.session.workout.exercises[0].seconds,40);
  await wait('!!document.querySelector("[data-testid=watch-demo]")');
  await click(`document.querySelector('[aria-label="Start workout"]')`);
  await wait('document.body.innerText.includes("This workout is not permitted by your saved movement settings.")');
  assert.equal(await ev(snapshot+'.session.running'),false);
  assert.equal(await ev(snapshot+'.session.elapsedSeconds'),0);
  assert.equal(await ev('localStorage.getItem("m3-flex:v2:workout-history:v1")'),null);
  assert.deepEqual(await ev('JSON.parse(localStorage.getItem("m3-flex:physique-goal:v1"))'),{clearance:"restricted",priorities:[],approvedMovements:["chest-press"]});
  assert.equal(await count(),0,"Lesson review must not call local model");
  console.log("PASS combat lesson UI: conversation navigation without inference, exact original kick selected, ready only, matching watch controls, restricted Start blocked, unchanged clearance and empty history.");
  // A paused synthetic session may be reviewed in-place, but neither skill
  // nor original rotation may replace its elapsed work.
  const paused=structuredClone(lesson);
  paused.session.phase="work";paused.session.elapsedSeconds=15;paused.session.phaseSecondsLeft=25;paused.session.running=false;
  const pausedFixture=await call('Page.addScriptToEvaluateOnNewDocument',{source:`try{
    window.__combatPausedFixture=1;
    localStorage.setItem('m3-coach-v2-local-session-v1',JSON.stringify(${JSON.stringify(paused)}));
  }catch{}`});
  await call('Page.reload',{ignoreCache:true});
  await wait('window.__combatPausedFixture===1 && '+ready+' && document.body.innerText.includes("0:15 elapsed")');
  await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:pausedFixture.identifier});
  await click('[...document.querySelectorAll("button")].find(b=>b.innerText==="Training options")');
  await click('[...document.querySelectorAll("button")].find(b=>b.innerText.trim().toLowerCase()==="boxing + kickboxing")');
  await wait('!!document.querySelector("[data-testid=combat-study]")');
  assert.equal(await ev(lessonLoad+'.disabled'),true);
  assert.equal(await ev('[...document.querySelectorAll("[data-testid=combat-study] button")].find(b=>b.innerText==="Load original boxing rotation").disabled'),true);
  assert.equal(await ev(snapshot+'.session.elapsedSeconds'),15);
  assert.equal(await ev(snapshot+'.workoutId'),'combat-study-v1:kick-front');
  console.log("PASS combat lesson reload and unfinished session protection: original lesson restored, paused time preserved, both replacement controls disabled.");


  // Nutrition history acceptance in the same intercepted disposable browser,
  // entirely synthetic entries, never the real owner's meal/health records.
  const today=new Date().toISOString().slice(0,10);
  const prior=new Date(Date.parse(today+"T00:00:00Z")-86400000).toISOString().slice(0,10);
  const priorFixture={entries:[{id:"qa-food",name:"Synthetic meal",cal:400,protein:25,carbs:40,fat:12}],water:3,bodyweight:"",trainingDay:false};
  const fixtureId=await call('Page.addScriptToEvaluateOnNewDocument',{source:`try{
    if(!sessionStorage.getItem('qa-nutrition-seeded')){
      localStorage.setItem('arm-growth-tracker:v1',JSON.stringify({nutrition:{[${JSON.stringify(prior)}]:${JSON.stringify(priorFixture)}},favorites:[]}));
      sessionStorage.setItem('qa-nutrition-seeded','1');
    }
  }catch{}`});
  await call('Page.navigate',{url:hosted+"/nutrition"});
  const foodBox=`document.querySelector('[aria-label="Food log reviewed"]')`;
  const waterBox=`document.querySelector('[aria-label="Water log reviewed"]')`;
  const dateField=`document.querySelector('[aria-label="Nutrition log date"]')`;
  const savedNutrition='JSON.parse(localStorage.getItem("arm-growth-tracker:v1")).nutrition['+JSON.stringify(prior)+']';
  await wait('location.pathname==="/nutrition" && '+dateField+'?.value==='+JSON.stringify(today)+' && !!'+foodBox);
  assert.equal(await ev(foodBox+'.disabled'),true);
  const priorRow='[...document.querySelectorAll("[data-testid=nutrition-date-review] button")].find(b=>b.innerText.includes('+JSON.stringify(prior)+'))';
  const hydratedPrior=priorRow+'?.innerText.toLowerCase().includes("food partial") && '+priorRow+'?.innerText.toLowerCase().includes("water partial")';
  // Health server markup exists before the app-store hydration effect. Wait
  // for fixture-specific rendered evidence, not merely the date input.
  await wait(hydratedPrior).catch(async error=>{console.log('Nutrition synthetic hydration diagnostic',await ev('JSON.stringify({date:'+dateField+'?.value,prior:'+priorRow+'?.innerText,seeded:sessionStorage.getItem("qa-nutrition-seeded"),stored:!!localStorage.getItem("arm-growth-tracker:v1")})'));throw error;});
  const pickPrior=()=>click(priorRow);
  await pickPrior();
  await wait(dateField+'.value==='+JSON.stringify(prior)+' && !'+foodBox+'.disabled && !'+waterBox+'.disabled').catch(async error=>{console.log('Nutrition synthetic prior selection diagnostic',await ev('JSON.stringify({date:'+dateField+'?.value,foodDisabled:'+foodBox+'?.disabled,waterDisabled:'+waterBox+'?.disabled,prior:'+priorRow+'?.innerText})'));throw error;});
  await click(foodBox);await wait(savedNutrition+'.foodReviewed===true');
  await click(waterBox);await wait(savedNutrition+'.waterReviewed===true');
  await click('[...document.querySelectorAll("button")].find(b=>b.innerText.trim().toLowerCase()==="+1 cup")');
  await wait(savedNutrition+'.water===4 && '+savedNutrition+'.waterReviewed===false');
  assert.equal(await ev(foodBox+'.checked'),true);
  await fill("Food name","Synthetic unknown meal");await fill("cal","-25");
  await click('[...document.querySelectorAll("button")].find(b=>b.innerText.trim().toLowerCase()==="add")');
  await wait('document.body.innerText.includes("Enter nonnegative numeric values")');
  assert.equal(await ev(savedNutrition+'.entries.length'),1);
  await fill("cal","200");
  await click('[...document.querySelectorAll("button")].find(b=>b.innerText.trim().toLowerCase()==="add")');
  await wait(savedNutrition+'.entries.length===2 && '+savedNutrition+'.foodReviewed===false');
  assert.equal(await ev(savedNutrition+'.entries[1].unknownMacros'),true);
  assert.equal(await ev(foodBox+'.disabled'),true);
  await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:fixtureId.identifier});
  await call('Page.reload',{ignoreCache:true});
  await wait('location.pathname==="/nutrition" && '+dateField+'?.value==='+JSON.stringify(today));
  await wait(hydratedPrior);
  await pickPrior();await wait(dateField+'.value==='+JSON.stringify(prior));
  await wait('document.body.innerText.includes("Incomplete nutrition values") && '+foodBox+'.disabled');
  assert.equal(await ev(savedNutrition+'.entries.length'),2);
  assert.equal(await ev(savedNutrition+'.water'),4);
  assert.equal(await count(),0,"Nutrition review must not call AI");
  console.log("PASS nutrition rendered history: current date not reviewable, prior date selection, independent review/reset, invalid input blocked, incomplete food marked, correction persists after refresh; no AI request.");


  // Manual routine acceptance: same isolated disposable browser and existing history.
  await call('Page.navigate',{url:hosted+"/v2"});
  await wait(ready+' && !!document.querySelector("[data-testid=manual-routine] button")');
  await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:resetHistoryFixture.identifier});
  const manualPanel='document.querySelector("[data-testid=manual-routine]")';
  await click(manualPanel+'.querySelector("button")');
  await wait('!!document.querySelector(\'[aria-label="Chest press set 1 actual reps"]\')');
  const timer='document.querySelector("[data-testid=manual-rest-timer]")';
  const timerStatus='document.querySelector("[data-testid=manual-rest-status]")?.innerText';
  const timerCount='document.querySelector("[data-testid=manual-rest-countdown]")?.innerText';
  await wait('document.querySelectorAll("[data-testid^=manual-pictures-] img").length===4 && [...document.querySelectorAll("[data-testid^=manual-pictures-] img")].every(i=>i.complete&&i.naturalWidth>0)');
  assert.equal(await ev(timerCount),"0:45");
  const chestClip='document.querySelector("[data-testid=manual-clip-chest-press]")';
  assert.equal(await ev(manualPanel+'.querySelectorAll("video").length'),0);
  // Deliberately blocked response: show retry without removing the player.
  await click(chestClip+'.querySelector("button")');
  await wait(chestClip+'?.innerText.includes("The clip could not load")');
  assert.ok((await ev(chestClip+'.querySelector("video").getAttribute("src")')).startsWith("/api/public/exercise-video?path="));
  const firstSource=await ev(chestClip+'.querySelector("video").getAttribute("src")');
  await click('[...'+chestClip+'.querySelectorAll("button")].find(b=>b.innerText==="Retry clip")');
  await wait(chestClip+'?.querySelector("video")?.getAttribute("src")!=='+JSON.stringify(firstSource));
  await click('[...'+chestClip+'.querySelectorAll("button")].find(b=>b.innerText==="Close clip")');
  await wait(manualPanel+'.querySelectorAll("video").length===0');
  await click('[...'+timer+'.querySelectorAll("button")].find(b=>b.innerText==="Start rest")');
  await wait(timerStatus+'==="Resting…"');
  await click('[...'+timer+'.querySelectorAll("button")].find(b=>b.innerText==="Pause")');
  await wait(timerStatus+'==="Rest paused."');
  const manualPausedTime=await ev(timerCount);await sleep(1100);assert.equal(await ev(timerCount),manualPausedTime);
  await click('[...'+timer+'.querySelectorAll("button")].find(b=>b.innerText==="+15 sec")');
  assert.ok(["1:00","0:59","0:58"].includes(await ev(timerCount)));
  await click('[...'+timer+'.querySelectorAll("button")].find(b=>b.innerText==="Resume")');
  await wait(timerStatus+'==="Resting…"');
  await click('[...'+timer+'.querySelectorAll("button")].find(b=>b.innerText==="Reset")');
  await wait(timerCount+'==="0:45"');
  await fill("Chest press set 1 actual reps","10");
  await fill("Chest press set 1 actual pounds","40");
  await click('document.querySelector(\'[aria-label="Chest press set 1 completed"]\')');
  await wait(timerStatus+'?.startsWith("Start manually")');
  await fill("Actual total minutes","38");
  const draftPath='JSON.parse(localStorage.getItem("m3-flex:v2:manual-routine-draft:v1"))';
  await wait(draftPath+'.entries["chest-press:0"].done===true && '+draftPath+'.minutes==="38"');
  const manualReload=await call('Page.addScriptToEvaluateOnNewDocument',{source:'window.__manualReloadFixture=1;'});
  await call('Page.reload',{ignoreCache:true});
  await wait('window.__manualReloadFixture===1 && '+ready+' && !!'+manualPanel+'?.querySelector("button")');
  await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:manualReload.identifier});
  await wait('(()=>{const b='+manualPanel+'?.querySelector("button");if(!b)return false;if(b.getAttribute("aria-expanded")!=="true")b.click();return true;})()');
  await wait('document.querySelector(\'[aria-label="Chest press set 1 completed"]\')?.checked===true');
  // Pair completion (not a single set) starts one countdown, while no workout reps are inferred.
  await fill("Butterflies / pec deck set 1 actual reps","10");
  await fill("Butterflies / pec deck set 1 actual pounds","20");
  await click('document.querySelector(\'[aria-label="Butterflies / pec deck set 1 completed"]\')');
  await wait(timerStatus+'==="Resting…"');
  await click('[...'+timer+'.querySelectorAll("button")].find(b=>b.innerText==="Pause")');
  await wait(timerStatus+'==="Rest paused."');
  // Undo this synthetic second set so previous history assertions still cover exclusion.
  await click('document.querySelector(\'[aria-label="Butterflies / pec deck set 1 completed"]\')');
  const saveManual='[...'+manualPanel+'.querySelectorAll("button")].find(b=>b.innerText==="Save completed workout")';
  await click(saveManual);
  const history='JSON.parse(localStorage.getItem("m3-flex:v2:workout-history:v1"))';
  await wait(history+'?.some(l=>l.title==="Manual full-body cycle")');
  const strengthLog=await ev(history+'.find(l=>l.title==="Manual full-body cycle")');
  assert.equal(strengthLog.sets.length,1);assert.equal(strengthLog.sets[0].reps,10);assert.equal(strengthLog.sets[0].actualLbs,40);assert.equal(strengthLog.expectedSets,29);assert.equal(strengthLog.elapsedSeconds,2280);
  await click('[...'+manualPanel+'.querySelectorAll("button")].find(b=>b.innerText==="Treadmill + abs")');
  await wait('!!document.querySelector(\'[aria-label="Actual treadmill minutes"]\')');
  await fill("Actual treadmill minutes","25");
  await fill("Actual total minutes","30");
  await click(saveManual);
  await wait(history+'?.some(l=>l.title==="Manual treadmill + optional abs")');
  const cardioLog=await ev(history+'.find(l=>l.title==="Manual treadmill + optional abs")');
  assert.equal(cardioLog.sets.length,1);assert.equal(cardioLog.sets[0].exerciseName,"Treadmill walking · 25 min actual");assert.equal(cardioLog.elapsedSeconds,1800);
  await call('Page.navigate',{url:hosted+"/progress"});
  await wait('document.body.innerText.includes("Manual full-body cycle") && document.body.innerText.includes("Manual treadmill + optional abs")');
  console.log("PASS manual rest timer, four self-hosted illustrations, paired-round auto-start, manual visual routine: actual-set draft persists on reload, only checked set saved, treadmill duration and shared Progress history.");

  // For real motion, bypass the synthetic-origin response bridge. Keep
  // the same disposable browser; connect only to our actual local preview.
  const manualLocalFixture=await call('Page.addScriptToEvaluateOnNewDocument',{source:`if(location.origin===${JSON.stringify(preview)}){window.__manualLocalFixture=1;sessionStorage.setItem("m3-v2-entrance-seen","1");localStorage.removeItem("m3-coach-v2-local-session-v1");localStorage.removeItem("m3-flex:v2:manual-routine-draft:v1");}`});
  await call('Page.navigate',{url:preview+"/v2"});
  await wait('window.__manualLocalFixture===1 && '+ready+' && !!'+manualPanel+'?.querySelector("button")');
  await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:manualLocalFixture.identifier});
  await wait('(()=>{const b='+manualPanel+'?.querySelector("button");if(!b)return false;if(b.getAttribute("aria-expanded")!=="true")b.click();return true;})()');
  await wait('!!'+chestClip+'?.querySelector("button")');
  await click(chestClip+'.querySelector("button")');
  await wait(chestClip+'?.innerText.includes("The clip could not load")');
  allowManualMedia=true;
  await click('[...'+chestClip+'.querySelectorAll("button")].find(b=>b.innerText==="Retry clip")');
  await wait(chestClip+'?.querySelector("video")?.readyState>=2',25000);
  await ev(chestClip+'.querySelector("video").play().then(()=>true)');
  await wait(chestClip+'?.querySelector("video")?.currentTime>0.25',25000);
  assert.equal(await ev(manualPanel+'.querySelectorAll("video").length'),1);
  console.log("PASS: actual local range-stream video timeline advances after failed-load retry.");
} finally {
  socket?.close();
  for(const child of [chrome,server])if(child?.exitCode===null){child.kill();await Promise.race([once(child,'exit'),sleep(2000)]);}
  await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:500});
}
