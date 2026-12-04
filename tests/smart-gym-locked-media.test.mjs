import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const manifest=JSON.parse(readFileSync(new URL("../approved-recovery-media.json",import.meta.url),"utf8"));
const preview=readFileSync(new URL("../src/v2/locked-media-preview.tsx",import.meta.url),"utf8");
const route=readFileSync(new URL("../src/routes/v2.tsx",import.meta.url),"utf8");
test("exact seven locked original video identifiers preserved",()=>{
 assert.deepEqual(manifest.items.filter(x=>x.type==="video").map(x=>x.id).sort(),["C01-R3","C02","C03","C04-R2","C08-PRESS-R3","C09-PRE-BREATH-R2","C10-POST-BREATH-R1"].sort());
});
test("original sixteen media sources remain unique approved HTTPS paths",()=>{
 assert.equal(manifest.items.length,16);
 assert.equal(manifest.items.filter(x=>x.type==="audio").length,9);
 assert.equal(new Set(manifest.items.map(x=>x.file)).size,16);
 for(const x of manifest.items){assert.equal(x.approvedSource,true);assert.equal(new URL(x.url).protocol,"https:");assert.ok(x.url.endsWith(x.file));}
});
test("review player only uses locked sources and remains out of active session",()=>{
 assert.match(preview,/item\.approvedSource === true/);
 assert.doesNotMatch(preview,/autoPlay/);
 assert.match(route,/!session\.running && <div[^>]*><LockedMediaPreview/);
 assert.match(preview,/C02-MARCUS/);
 assert.match(preview,/C03-MARCUS/);
});
