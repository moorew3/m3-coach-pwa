import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const root = fileURLToPath(new URL("../", import.meta.url));
const manifest = JSON.parse(await readFile(join(root,"src/data/cinematic-preview-manifest.json"),"utf8"));
const dir = join(root,"public/media/cinematic-preview");
await mkdir(dir,{recursive:true});
const valid = (data,item)=> data.length===item.bytes && createHash("sha256").update(data).digest("hex")===item.sha256;
const queue = [...manifest.items];
async function worker(){
  while(queue.length){
    const item = queue.shift();
    if(!/^[a-z0-9-]+$/.test(item.slug)) throw Error("Invalid slug");
    const file = join(dir,item.slug+".mp4");
    const cached = await readFile(file).catch(()=>null);
    if(cached && valid(cached,item)) continue;
    let success = false;
    for(const base of ["https://raw.githubusercontent.com/namnq/workout-free-videos/v2.0.0/media/video/","https://cdn.jsdelivr.net/gh/namnq/workout-free-videos@v2.0.0/media/video/"]){
      try{
        const response = await fetch(base+item.slug+".mp4",{signal:AbortSignal.timeout(20000)});
        if(!response.ok) continue;
        const data = Buffer.from(await response.arrayBuffer());
        if(!valid(data,item)) continue;
        await writeFile(file,data);
        success=true;
        break;
      }catch(error){console.warn("Preview fetch retry:",item.slug,String(error))}
    }
    if(!success) throw Error("Unable to verify preview asset "+item.slug);
  }
}
await Promise.all(Array.from({length:4},worker));
console.log("Verified",manifest.items.length,"candidate preview videos; no runtime CDN dependency.");

// Separately attributed in-app reference; never include in the redistributable candidate library.
const facePull = JSON.parse(await readFile(join(root,"src/data/face-pull-reference.json"),"utf8"));
const referenceDir = join(root,"public/media/exercise-reference");
await mkdir(referenceDir,{recursive:true});
const faceFile = join(referenceDir,facePull.slug+".mp4");
const faceCached = await readFile(faceFile).catch(()=>null);
if (!faceCached || !valid(faceCached,facePull)) {
  let verified = false;
  for (const source of ["https://raw.githubusercontent.com/ymove-app/exercise-api/main/free-videos/cable-rope-face-pull.mp4", facePull.source]) {
    try {
      const response = await fetch(source,{signal:AbortSignal.timeout(20000)});
      if(!response.ok) continue;
      const data = Buffer.from(await response.arrayBuffer());
      if(!valid(data,facePull)) continue;
      await writeFile(faceFile,data);
      verified = true;
      break;
    } catch(error) { console.warn("Face Pull fetch retry:",String(error)); }
  }
  if (!verified) throw Error("Unable to verify attributed Face Pull reference");
}
console.log("Verified attributed Face Pull reference; not an approved workout substitution.");
