import assert from "node:assert/strict";
import { readFile, writeFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import ts from "typescript";
const source=(await readFile("src/server/exercise-video.ts","utf8")).replace('import { isExerciseVideoPath } from "@/lib/exercise-video-url";',await readFile("src/lib/exercise-video-url.ts","utf8"));
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {serveExerciseVideo:serve,seekableExerciseVideoUrl:urlFor}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
const root=await mkdtemp(join(tmpdir(),"m3-video-"));
try {
  const bytes=Buffer.from(Array.from({length:32},(_,i)=>i));
  await mkdir(join(root,"media/approved"),{recursive:true});
  await writeFile(join(root,"media/approved/example.mp4"),bytes);
  const path="/media/approved/example.mp4";
  const url="http://localhost"+urlFor(path);
  const get=(range,method="GET",target=url,extra={})=>serve(new Request(target,{method,headers:{...extra,...(range?{range}:{})}}),[root]);
  let r=await get();assert.equal(r.status,200);assert.equal(r.headers.get("accept-ranges"),"bytes");assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes);
  r=await get("bytes=5-9");assert.equal(r.status,206);assert.equal(r.headers.get("content-range"),"bytes 5-9/32");assert.equal(r.headers.get("content-length"),"5");assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes.subarray(5,10));
  for(const [range,start,end] of [["bytes=28-",28,32],["bytes=-4",28,32],["bytes=30-99",30,32],["bytes=-99",0,32]]){r=await get(range);assert.equal(r.status,206);assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes.subarray(start,end));}
  for(const range of ["bytes=32-","bytes=9-5","bytes=0-1,5-6","bytes=-0","bytes=-","bytes=999999999999999999999-"]){r=await get(range);assert.equal(r.status,416);assert.equal(r.headers.get("content-range"),"bytes */32");}
  r=await get(undefined,"HEAD");assert.equal(r.status,200);assert.equal(r.headers.get("content-length"),"32");assert.equal((await r.arrayBuffer()).byteLength,0);
  r=await get("bytes=5-9","GET",url,{"if-range":"invalid"});assert.equal(r.status,200);assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes);
  for(const path of ["/media/approved/../example.mp4","/media/approved/missing.mp4","/private/key.mp4","/media/approved/.env"]){r=await get(undefined,"GET","http://localhost/api/public/exercise-video?path="+encodeURIComponent(path));assert.equal(r.status,404);}
  assert.equal(urlFor("https://example.com/video.mp4"),"https://example.com/video.mp4");
  assert.equal(urlFor(undefined),undefined);
  assert.ok(urlFor("/media/qa/bandPullApart-review.mp4").startsWith("/api/public/exercise-video?path="));
  assert.equal(urlFor("/media/qa/other.mp4"),"/media/qa/other.mp4");
  r=await get(undefined,"GET","http://localhost/api/public/exercise-video?path="+encodeURIComponent("/media/qa/other.mp4"));assert.equal(r.status,404);
  console.log("PASS: complete response, byte ranges, suffix/open ranges, 416, HEAD, stale If-Range and path protection.");
}finally{await rm(root,{recursive:true,force:true});}
