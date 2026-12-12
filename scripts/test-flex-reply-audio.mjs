import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
const js=ts.transpileModule(await readFile("src/v2/coach-reply-speech.ts","utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
class Speech extends EventTarget {
  voices=[]; paused=false; utterance=null; behavior="start"; calls=0;
  getVoices(){return this.voices;}
  cancel(){this.utterance=null;}
  resume(){this.paused=false;}
  speak(u){this.calls++;this.utterance=u;if(this.behavior==="start")queueMicrotask(()=>u.onstart?.());if(this.behavior==="error")queueMicrotask(()=>u.onerror?.());}
}
const synth=new Speech();
globalThis.window={speechSynthesis:synth,SpeechSynthesisUtterance:class{constructor(text){this.text=text}},setTimeout,clearTimeout};
const {speakCoachReplyWhenReady:speak,stopCoachReply:stop,coachReplySpeaking:isSpeaking}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
const local={name:"David",lang:"en-US",localService:true};
const remote={name:"Cloud",lang:"en-US",localService:false};
let result=speak("Test",true);synth.voices=[remote,local];synth.dispatchEvent(new Event("voiceschanged"));
assert.equal(await result,"started");assert.equal(synth.utterance.voice,local);assert.equal(isSpeaking(),true);synth.utterance.onend();assert.equal(isSpeaking(),false);
synth.behavior="error";assert.equal(await speak("Test",true),"failed");
synth.voices=[remote];const before=synth.calls;assert.equal(await speak("Test",true),"unavailable");assert.equal(synth.calls,before);
synth.voices=[];result=speak("Test",true);stop();assert.equal(await result,"cancelled");synth.voices=[local];synth.dispatchEvent(new Event("voiceschanged"));assert.equal(synth.calls,before);
synth.behavior="silent";assert.equal(await speak("Test",true),"failed");assert.equal(isSpeaking(),false);
console.log("PASS: delayed voice discovery, local-only selection, start/end, failure, cancellation, and no-start timeout.");
