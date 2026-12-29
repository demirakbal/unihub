import {getDocument} from './vendor/pdfjs/pdf.mjs';
import {documentFormat,xml,elements,memberPath,readEntry} from './document-extractor.js';
import './vendor/ocr/tesseract.min.js';
export const OCR_ENGINE='unihub-ocr-eng-v1';
export function ocrFormat(version){
 const format=documentFormat(version);if(['pdf','pptx'].includes(format))return format;
 if(/^image\/(png|jpeg|webp)$/.test(version.mime||'')||/\.(png|jpe?g|webp)$/i.test(version.fileName||version.title||''))return 'image';
 return null;
}
// All executable code and English language data are bundled, never fetched remotely.
export async function recognizeDocument(blob,version,{signal,onProgress=()=>{}}={}){
 const format=ocrFormat(version);if(!format)throw Error('OCR supports PDF, PPTX images, PNG, JPEG and WebP. Export older slides to PDF first.');
 if(!blob||blob.size>100*1024*1024)throw Error('Choose an available saved original up to 100 MB.');
 let worker,task,renderTask,stopped=false,workerTerminated=false,units=0,characters=0,currentLabel="OCR";
 const stopWorker=()=>{if(!worker||workerTerminated)return;workerTerminated=true;return worker.terminate();};
 const segments=[],warnings=[],started=Date.now();
 let rejectStopped;
 const stopping=new Promise((_,reject)=>{rejectStopped=reject;});stopping.catch(()=>{});
 const abort=()=>{if(stopped)return;stopped=true;rejectStopped(Error(signal?.aborted?'OCR cancelled. No text was saved.':'OCR reached its 10-minute limit. No text was saved.'));renderTask?.cancel();stopWorker()?.catch(()=>{});task?.destroy();};
 const timer=setTimeout(abort,600000);signal?.addEventListener('abort',abort,{once:true});
 const check=()=>{if(signal?.aborted||stopped||Date.now()-started>600000)throw Error('OCR cancelled or timed out. No text was saved.');};
 const wait=promise=>Promise.race([promise,stopping]);
 const local=name=>new URL('./vendor/ocr/'+name,import.meta.url).href;
 async function recognize(image,label,location){
  check();if(++units>200)throw Error('OCR is limited to 200 pages or images per document. Split larger files first.');
  currentLabel=label;onProgress(`Reading ${label} (${units})…`);check();
  const {data}=await wait(worker.recognize(image));check();
  const text=data.text.trim();characters+=text.length;if(characters>5_000_000)throw Error('OCR text exceeds the local limit. Nothing was saved.');
  segments.push({label,text,confidence:Math.round(data.confidence),...location});
 }
 async function imageOCR(bytes,label,location){
  check();const bitmap=await wait(createImageBitmap(bytes instanceof Blob?bytes:new Blob([bytes])));
  const canvas=document.createElement('canvas');
  try{
   check();if(bitmap.width*bitmap.height>24_000_000)throw Error('An image exceeds 24 megapixels. Resize it before OCR.');
   const scale=Math.min(2,3000/Math.max(bitmap.width,bitmap.height));
   canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
   const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
   await recognize(canvas,label,location);
  }finally{bitmap.close();canvas.width=canvas.height=0;}
 }
 try{
  check();onProgress('Opening the bundled English OCR engine…');
  const creating=globalThis.Tesseract.createWorker('eng',1,{workerPath:local('worker.min.js'),corePath:local(''),langPath:local(''),workerBlobURL:false,gzip:false,cacheMethod:'none',logger:m=>{if(!stopped&&m.status==='recognizing text')onProgress(`${currentLabel} · recognizing text ${Math.round(m.progress*100)}%`);}});
  creating.then(value=>{if(stopped)value.terminate();},()=>{});
  worker=await wait(creating);check();await wait(worker.setParameters({preserve_interword_spaces:'1'}));
  if(format==='pdf'){
   task=getDocument({data:new Uint8Array(await blob.arrayBuffer()),isEvalSupported:false,useWasm:false,useSystemFonts:false,stopAtErrors:true,cMapUrl:new URL('./vendor/pdfjs/cmaps/',import.meta.url).href,cMapPacked:true,standardFontDataUrl:new URL('./vendor/pdfjs/standard_fonts/',import.meta.url).href});
   const pdf=await wait(task.promise);if(pdf.numPages>200)throw Error('OCR is limited to 200 pages per PDF. Split larger scans first.');
   for(let n=1;n<=pdf.numPages;n++){
    check();onProgress(`Rendering Page ${n} of ${pdf.numPages}…`);
    const page=await wait(pdf.getPage(n)),size=page.getViewport({scale:1});
    const scale=Math.min(2.5,4000/Math.max(size.width,size.height),Math.sqrt(12_000_000/(size.width*size.height)));
    const viewport=page.getViewport({scale}),canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
    try{renderTask=page.render({canvasContext:canvas.getContext('2d'),viewport,background:'white'});await wait(renderTask.promise);renderTask=null;await recognize(canvas,`Page ${n}`,{page:n});}
    finally{canvas.width=canvas.height=0;page.cleanup();}
   }
  }else if(format==='image')await imageOCR(blob,'Image 1',{image:1});
  else{
   const zip=await globalThis.JSZip.loadAsync(await blob.arrayBuffer());check();if(Object.keys(zip.files).length>10000)throw Error('This slide archive has too many entries.');
   const budget={bytes:0},read=(name,binary=false)=>readEntry(zip,name,check,budget,binary);
   const ids=elements(xml(await read('ppt/presentation.xml')),'sldId'),rels=elements(xml(await read('ppt/_rels/presentation.xml.rels')),'Relationship');
   if(!ids.length||ids.length>200)throw Error('Choose a presentation with 1–200 slides.');
   let slide=0;
   for(const id of ids){
    check();slide++;
    const rid=id.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||id.getAttribute('r:id');
    const rel=rels.find(r=>r.getAttribute('Id')===rid);if(!rel||rel.getAttribute('TargetMode')==='External')throw Error('A slide relationship is unavailable.');
    const part=memberPath('ppt/presentation.xml',rel.getAttribute('Target')),doc=xml(await read(part));
    const directory=part.slice(0,part.lastIndexOf('/')+1),name=part.slice(part.lastIndexOf('/')+1),relPart=directory+'_rels/'+name+'.rels';
    if(!zip.file(relPart))continue;
    const links=elements(xml(await read(relPart)),'Relationship');let image=0;
    const seen=new Set();
    for(const blip of elements(doc,'blip')){
     const embed=blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','embed')||blip.getAttribute('r:embed');
     if(!embed||seen.has(embed))continue;seen.add(embed);
     const link=links.find(r=>r.getAttribute('Id')===embed);
     if(!link||link.getAttribute('TargetMode')==='External'){warnings.push(`Slide ${slide}: an external image was not read.`);continue;}
     const imagePart=memberPath(part,link.getAttribute('Target'));
     if(!/\.(png|jpe?g|webp)$/i.test(imagePart)){warnings.push(`Slide ${slide}: unsupported image format was skipped. Export the slides to PDF for whole-slide OCR.`);continue;}
     await imageOCR(await read(imagePart,true),`Slide ${slide} · image ${++image}`,{slide,image,part:imagePart});
    }
   }
   warnings.push('PPTX OCR reads embedded raster images on slides. It does not render shapes, charts, master slides or cropped/overlaid layouts; export to PDF for whole-slide OCR.');
  }
  check();if(!characters)throw Error('No text was recognized. Nothing was saved. Try a clearer image or export the slides to PDF.');
  const low=segments.filter(s=>s.text&&s.confidence<70).length;
  return {engine:OCR_ENGINE,format,language:'eng',extractedAt:new Date().toISOString(),characters,segments,warnings:[...new Set(warnings),...(low?[`${low} pages/images have low recognition confidence. Check them carefully.`]:[]),'OCR can misread words, symbols and reading order. English recognition; handwriting, equations and diagrams may not be understood. Check against the original.']};
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);await stopWorker();if(task)await task.destroy();}
}
