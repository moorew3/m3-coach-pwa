// Prepare same-origin OCR assets at build time; no runtime CDN or user-image uploads.
import {execFileSync} from "node:child_process";
import {mkdtempSync,mkdirSync,copyFileSync,readdirSync,rmSync,existsSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
const tmp=mkdtempSync(join(tmpdir(),"flex-ocr-"));
const target=resolve("public/flex-ocr");
try{
  execFileSync("npm",["install","--prefix",tmp,"--no-audit","--no-fund","--ignore-scripts","--no-package-lock","tesseract.js@6.0.1","tesseract.js-core@6.0.0","@tesseract.js-data/eng@1.0.0"],{stdio:"inherit",timeout:180000});
  const modules=join(tmp,"node_modules");
  mkdirSync(join(target,"core"),{recursive:true});mkdirSync(join(target,"lang"),{recursive:true});
  for(const file of ["tesseract.min.js","worker.min.js"])copyFileSync(join(modules,"tesseract.js","dist",file),join(target,file));
  const core=join(modules,"tesseract.js-core");
  for(const f of readdirSync(core).filter(f=>/\.wasm(?:\.js)?$/.test(f)))copyFileSync(join(core,f),join(target,"core",f));
  const eng=join(modules,"@tesseract.js-data","eng");
  const candidates=["4.0.0_best_int","4.0.0"].map(p=>join(eng,p,"eng.traineddata.gz"));
  const language=candidates.find(existsSync);if(!language)throw Error("English OCR model missing");
  copyFileSync(language,join(target,"lang","eng.traineddata.gz"));
  for(const [pkg,name] of [["tesseract.js","tesseract-license"],["tesseract.js-core","core-license"],["@tesseract.js-data/eng","language-license"]]){
    const license=["LICENSE","LICENSE.md","LICENSE.txt"].map(f=>join(modules,pkg,f)).find(existsSync);if(license)copyFileSync(license,join(target,name+".txt"));
  }
  console.log("FLEX local OCR assets staged");
}finally{rmSync(tmp,{recursive:true,force:true});}
