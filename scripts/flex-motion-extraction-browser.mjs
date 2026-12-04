import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {mkdir,readFile,writeFile,rm,mkdtemp} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {setTimeout as delay} from "node:timers/promises";
import {chromium} from "playwright-core";
const root="http://127.0.0.1:17383";
const dir=await mkdtemp(join(tmpdir(),"m3-motion-"));
const server=spawn(process.execPath,[".output/server/index.mjs"],{env:{...process.env,HOST:"127.0.0.1",PORT:"17383",FLEX_PAID_AI_ENABLED:"false"},stdio:"ignore"});
let browser;
try{
 let ready=false;
 for(let i=0;i<40;i++){try{if((await fetch(root+"/api/health",{signal:AbortSignal.timeout(1000)})).ok){ready=true;break}}catch{}await delay(250);}
 assert.ok(ready,"Local compiled app unavailable");
 const manifest=JSON.parse(await readFile("approved-recovery-media.json","utf8"));
 const original=manifest.items.find(x=>x.id==="C01-R3"&&x.approvedSource&&x.type==="video");
 assert.ok(original);
 const regular=String(await readFile("src/data/coach-identity.ts","utf8")).match(/inclineDumbbellPress:\s*"([^"]+\.mp4)"/);
 assert.ok(regular,"Original incline press source");
 const identitySource=await readFile("src/data/coach-identity.ts","utf8");
 const sources=manifest.items.filter(x=>x.type==="video"&&x.approvedSource).map(x=>({id:x.id,lane:"cast",url:x.url}));
 for(const key of ["inclineDumbbellPress","hammerCurl","benchPress","squat","romanianDeadlift","hamstringCurl"]){
   const match=identitySource.match(new RegExp(key+':\\s*"([^"]+\\.mp4)"'));
   assert.ok(match,"Missing known original reference "+key);
   sources.push({id:key,lane:"no-cast",url:match[1]});
 }
 const reports=[];
 browser=await chromium.launch({headless:true,executablePath:process.env.M3_CHROME_PATH||undefined,channel:process.env.M3_CHROME_PATH?undefined:"chrome",args:["--no-sandbox","--disable-dev-shm-usage"]});
 const page=await browser.newPage({acceptDownloads:true});await mkdir("artifacts/motion-library",{recursive:true});
 for(const source of sources){
  try{
  const response=await fetch(source.url,{signal:AbortSignal.timeout(30000)});assert.ok(response.ok,"Original media reachable");
  const bytes=Buffer.from(await response.arrayBuffer());assert.ok(bytes.length>1000&&bytes.length<150*1024*1024);
  const file=join(dir,source.id+".mp4");await writeFile(file,bytes);
  await page.goto(root+"/recovery-coach/form-check/motion-library.html",{waitUntil:"domcontentloaded"});
  await page.locator("#key").fill(source.id);await page.locator("#lane").selectOption(source.lane);
  await page.locator("#file").setInputFiles(file);await page.locator("#extract").click();
  await page.waitForFunction(()=>!document.querySelector("#extract").disabled,null,{timeout:180000});
  const status=await page.locator("#status").textContent();
  assert.match(status,/Captured [1-9][0-9]* \/ [0-9]+ frames/,status);
  const pending=page.waitForEvent("download");await page.locator("#save").click();const download=await pending;
  const output="artifacts/motion-library/"+source.id+".motion.json";await download.saveAs(output);
  const motion=JSON.parse(await readFile(output,"utf8"));
  assert.equal(motion.source.sha256,createHash("sha256").update(bytes).digest("hex"));
  assert.equal(motion.exerciseId,source.id);assert.equal(motion.lane,source.lane);assert.equal(motion.rigApproved,false);
  assert.ok(motion.observedFrames>0&&motion.frames.some(f=>f.landmarks?.length===33));
  reports.push({id:source.id,lane:source.lane,status:"captured",frames:motion.frames.length,observed:motion.observedFrames});
  console.log("Actual motion extracted:",source.id,motion.observedFrames+"/"+motion.frames.length,"review-only");
  }catch(error){
   reports.push({id:source.id,lane:source.lane,status:"blocked",reason:String(error.message??error)});
   console.log("Capture blocked:",source.id,String(error.message??error));
  }
 }
 await writeFile("artifacts/motion-library/capture-report.json",JSON.stringify(reports,null,2));
 assert.ok(reports.some(r=>r.id==="C01-R3"&&r.status==="captured"),"Known approved baseline must still extract");
 assert.ok(reports.some(r=>r.lane==="no-cast"&&r.status==="captured"),"At least one regular reference must extract");
}finally{await browser?.close();server.kill();await rm(dir,{recursive:true,force:true});}
