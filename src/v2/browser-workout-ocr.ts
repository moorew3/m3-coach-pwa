import {parseWorkoutScreenshot} from "./workout-screenshot.mjs";
import type {ImportedWorkout} from "./workout-import.mjs";
type Worker = {setParameters(p:Record<string,string>):Promise<unknown>;recognize(canvas:HTMLCanvasElement):Promise<{data:{text:string}}>;terminate():Promise<unknown>};
type Ocr = {createWorker(lang:string,mode:number,options:Record<string,unknown>):Promise<Worker>};
let pending:Promise<Ocr>|undefined;
function engine():Promise<Ocr>{
  if(!pending)pending=new Promise<Ocr>((resolve,reject)=>{
    const script=document.createElement("script");script.src="/flex-ocr/tesseract.min.js";script.async=true;
    const timer=window.setTimeout(()=>{script.remove();reject(Error("Local scanner could not load."));},20000);
    script.onload=()=>{clearTimeout(timer);const api=(window as unknown as {Tesseract?:Ocr}).Tesseract;api?resolve(api):reject(Error("Local scanner unavailable."));};
    script.onerror=()=>{clearTimeout(timer);script.remove();reject(Error("Local scanner assets are not installed."));};document.head.append(script);
  }).catch(err=>{pending=undefined;throw err;});
  return pending;
}
function crop(image:ImageBitmap,rect:number[]){
  const [x,y,r,b]=rect;const sx=Math.floor(image.width*x),sy=Math.floor(image.height*y),sw=Math.floor(image.width*r)-sx,sh=Math.floor(image.height*b)-sy;
  const canvas=document.createElement("canvas");const scale=Math.min(2,1800/sw);canvas.width=Math.round(sw*scale);canvas.height=Math.round(sh*scale);
  const context=canvas.getContext("2d",{willReadFrequently:true});if(!context)throw Error("Canvas unavailable");
  context.drawImage(image,sx,sy,sw,sh,0,0,canvas.width,canvas.height);
  const pixels=context.getImageData(0,0,canvas.width,canvas.height);for(let i=0;i<pixels.data.length;i+=4){const gray=Math.round(.299*pixels.data[i]+.587*pixels.data[i+1]+.114*pixels.data[i+2]);const v=255-gray;pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=v;}context.putImageData(pixels,0,0);return canvas;
}
export async function scanWorkoutScreenshots(files:File[],progress:(message:string)=>void):Promise<ImportedWorkout[]>{
  if(!files.length||files.length>10)throw Error("Choose 1–10 screenshots.");
  if(files.some(f=>f.size>10_000_000||!(/\.(png|jpe?g|webp)$/i.test(f.name))))throw Error("Choose JPG, PNG or WebP images under 10 MB each.");
  progress("Loading private on-device scanner…");
  const ocr=await engine();
  const worker=await ocr.createWorker("eng",1,{workerPath:"/flex-ocr/worker.min.js",corePath:"/flex-ocr/core",langPath:"/flex-ocr/lang",workerBlobURL:false});
  try{
    await worker.setParameters({tessedit_pageseg_mode:"6"});
    const workouts:ImportedWorkout[]=[];
    for(let i=0;i<files.length;i++){
      progress("Reading screenshot "+(i+1)+" of "+files.length+"…");
      const image=await createImageBitmap(files[i]);
      try{
        if(image.width<300||image.height<700||image.height/image.width<1.8||image.height/image.width>2.8||image.width*image.height>12_000_000)throw Error("Unsupported screenshot size or orientation.");
        const header=await worker.recognize(crop(image,[.02,.115,.96,.21]));
        const body=await worker.recognize(crop(image,[.16,.215,.87,.66]));
        workouts.push(parseWorkoutScreenshot(header.data.text,body.data.text,files[i].name));
      }finally{image.close();}
    }
    return workouts;
  }finally{await worker.terminate();}
}
