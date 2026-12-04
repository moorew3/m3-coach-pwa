/** Technical motion retargeting, not a likeness approval or a clinical form check.
 * A source clip can drive a compatible skeleton without creating new video.
 * First pass is upper limbs only: root placement, torso contact, hands/props and
 * foot constraints require independent validation. Never publish to live V2.
 */
import {Bone,Object3D,Vector3,Quaternion,QuaternionKeyframeTrack,AnimationClip,AnimationMixer} from "three";
import {readFile,writeFile,mkdir,readdir} from "node:fs/promises";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";

const JOINTS=[
 ["LeftArm","LeftForeArm",11,13],["LeftForeArm","LeftHand",13,15],
 ["RightArm","RightForeArm",12,14],["RightForeArm","RightHand",14,16],
];
export function readRig(buffer){
 assert.equal(buffer.readUInt32LE(0),0x46546c67,"GLB header");
 assert.equal(buffer.readUInt32LE(16),0x4e4f534a,"JSON chunk");
 const gltf=JSON.parse(buffer.toString("utf8",20,20+buffer.readUInt32LE(12)));
 const joints=new Set(gltf.skins.flatMap(s=>s.joints));
 const nodes=gltf.nodes.map((n,i)=>{
  const o=joints.has(i)?new Bone():new Object3D();
  o.name=n.name??"node-"+i;
  if(n.matrix){o.matrix.fromArray(n.matrix);o.matrix.decompose(o.position,o.quaternion,o.scale);}
  else{if(n.translation)o.position.fromArray(n.translation);if(n.rotation)o.quaternion.fromArray(n.rotation);if(n.scale)o.scale.fromArray(n.scale);}
  return o;
 });
 const root=new Object3D();
 gltf.nodes.forEach((n,i)=>(n.children??[]).forEach(c=>nodes[i].add(nodes[c])));
 const scene=gltf.scenes[gltf.scene??0];for(const i of scene.nodes)root.add(nodes[i]);root.updateMatrixWorld(true);
 return {root,joints:nodes.filter((_,i)=>joints.has(i)),names:nodes.map(n=>n.name)};
}
function vector(points,i){
 const p=points?.[i];if(!p||p.length<4||p[3]===null||p[3]<.55||!p.slice(0,3).every(Number.isFinite))return null;
 // MediaPipe world-landmark axes: camera-right, camera-down, depth.
 return new Vector3(p[0],-p[1],-p[2]);
}
function direction(points,a,b){const p=vector(points,a),q=vector(points,b);if(!p||!q)return null;const d=q.sub(p);return d.lengthSq()>1e-8?d.normalize():null;}
const point=(o)=>o.getWorldPosition(new Vector3());
function horizontal(v){const h=v.clone();h.y=0;return h.lengthSq()>1e-5?h.normalize():null;}
export function retargetUpperBody(rig,motion){
 assert.equal(motion.schema,"m3-flex-motion-v1");
 assert.equal(motion.rigApproved,false);
 assert.ok(["cast","no-cast"].includes(motion.lane));
 const {root}=rig;
 const bindings=JOINTS.map(([name,child,a,b])=>{
  const bone=rig.joints.find(n=>n.name===name),tip=rig.joints.find(n=>n.name===child);
  assert.ok(bone&&tip&&tip.parent===bone,"Missing exact skeletal joint "+name);
  return {name,bone,tip,a,b,bind:bone.quaternion.clone(),axis:tip.position.clone().normalize(),times:[],values:[],valid:0,previous:null};
 });
 // Align a single source-camera yaw using the shoulder line. Do not erase the
 // source's per-frame torso angle or pretend a reclining body has been placed.
 const initial=motion.frames.find(f=>horizontal(direction(f.worldLandmarks,12,11)??new Vector3()));
 assert.ok(initial,"No reliable source shoulders");
 const source=horizontal(direction(initial.worldLandmarks,12,11));
 const target=horizontal(point(bindings[0].bone).sub(point(bindings[2].bone)));
 assert.ok(target,"Degenerate rig shoulder line");
 const yaw=new Quaternion().setFromUnitVectors(source,target);
 const frames=motion.frames;assert.ok(frames.length>=2);
 let last=-1;
 try{
 for(const frame of frames){
  const t=frame.tMs/1000;assert.ok(Number.isFinite(t)&&t>last,"Nonmonotonic source times");last=t;
  // Parent first. Child direction is expressed in that parent's CURRENT frame,
  // not independently in world space, avoiding double shoulder/elbow rotations.
  for(const b of bindings){
   const d=direction(frame.worldLandmarks,b.a,b.b);
   if(d){
    root.updateMatrixWorld(true);
    const inverse=b.bone.parent.getWorldQuaternion(new Quaternion()).invert();
    const goal=d.applyQuaternion(yaw).applyQuaternion(inverse).normalize();
    const bindDirection=b.axis.clone().applyQuaternion(b.bind).normalize();
    const rotation=new Quaternion().setFromUnitVectors(bindDirection,goal).multiply(b.bind).normalize();
    // Quaternion sign continuity prevents interpolation flipping across 180°.
    if(b.previous&&rotation.dot(b.previous)<0)rotation.set(-rotation.x,-rotation.y,-rotation.z,-rotation.w);
    b.bone.quaternion.copy(rotation);b.previous=rotation.clone();b.valid++;
   }
   // Hold last reliable pose on missing data; preserve confidence in metadata.
   b.times.push(t);b.values.push(...b.bone.quaternion.toArray());
  }
 }
 const tracks=bindings.map(b=>new QuaternionKeyframeTrack(b.name+".quaternion",b.times,b.values));
 assert.ok(bindings.every(b=>b.valid>=2 && b.valid/frames.length>=.8),"Insufficient reliable joint observations: "+bindings.map(b=>b.name+" "+b.valid+"/"+frames.length).join(", "));
 const movement=bindings.map(b=>{
   const q=new Quaternion().fromArray(b.values);let max=0;
   for(let i=4;i<b.values.length;i+=4)max=Math.max(max,q.angleTo(new Quaternion().fromArray(b.values,i)));
   return {joint:b.name,reliableSamples:b.valid,coverage:b.valid/frames.length,rangeRadians:max};
 });
 assert.ok(movement.some(b=>b.rangeRadians>.01),"No actual arm movement detected");
 const clip=new AnimationClip(motion.exerciseId,-1,tracks);
 return {schema:"m3-flex-retarget-v1",source:motion.source,exerciseId:motion.exerciseId,lane:motion.lane,releaseStatus:"review-only",identityApproved:false,rigApproved:false,scope:"upper-limb rotations only; no root/torso placement, equipment contact, cast support, or lip-sync approval",movement,clip:AnimationClip.toJSON(clip)};
 }finally{for(const b of bindings)b.bone.quaternion.copy(b.bind);root.updateMatrixWorld(true);}
}
export async function run(){
 const sourceDir="artifacts/motion-library",out="artifacts/motion-transfer";
 const rig=readRig(await readFile("public/marcus-candidates/marcus-photo-projected-review.glb"));
 assert.ok(rig.joints.length>=24);
 await mkdir(out,{recursive:true});
 const report=[];
 for(const f of (await readdir(sourceDir)).filter(x=>x.endsWith(".motion.json"))){
  const motion=JSON.parse(await readFile(join(sourceDir,f),"utf8"));
  try {
  const retarget=retargetUpperBody(rig,motion);
  // Replay the serialized output through the actual Three.js mixer on the GLB
  // skeleton. This checks the named track bindings and playback, not a visual
  // likeness or equipment-contact acceptance.
  const replay=readRig(await readFile("public/marcus-candidates/marcus-photo-projected-review.glb"));
  const clip=AnimationClip.parse(retarget.clip);
  const mixer=new AnimationMixer(replay.root);
  mixer.clipAction(clip).play();
  mixer.setTime(0);
  const initial=replay.joints.map(b=>b.quaternion.clone());
  let changed=false;
  for(let i=1;i<=10;i++){
   mixer.setTime(clip.duration*i/11);
   if(replay.joints.some((b,j)=>b.quaternion.angleTo(initial[j])>.01))changed=true;
   assert.ok(replay.joints.every(b=>Number.isFinite(b.quaternion.length())&&Math.abs(b.quaternion.length()-1)<.001));
  }
  assert.ok(changed,"The actual candidate skeleton must move during playback");
  mixer.stopAllAction();
  await writeFile(join(out,motion.exerciseId+".animation.json"),JSON.stringify(retarget));
  report.push({id:motion.exerciseId,lane:motion.lane,status:"replayed-review-only",movement:retarget.movement});
  console.log("Transferred actual reference motion:",motion.exerciseId,retarget.movement.map(x=>x.joint+" "+x.reliableSamples+"/"+motion.frames.length+" "+x.rangeRadians.toFixed(3)+"rad").join("; "));
  }catch(error){report.push({id:motion.exerciseId,lane:motion.lane,status:"blocked",reason:String(error.message??error)});console.log("Motion transfer blocked:",motion.exerciseId,String(error.message??error));}
 }
 await writeFile(join(out,"transfer-report.json"),JSON.stringify(report,null,2));
 assert.ok(report.some(r=>r.id==="C01-R3"&&r.status==="replayed-review-only"),"Known baseline must replay on actual skeleton");
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await run();
