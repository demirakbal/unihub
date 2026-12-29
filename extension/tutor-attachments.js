import {imagePreview,isPreviewImage,documentPreview,isPreviewDocument} from './tutor-image-preview.js';
import {extractDocument} from './document-extractor.js';
import {getDocument} from './vendor/pdfjs/pdf.mjs';
const MAX=20*1024*1024;
const read=blob=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('Could not read attachment.'));r.readAsDataURL(blob);});
export function createAttachments({scope,isBusy,onChange,onError,localImage}){
 const drafts=new Map(),tray=document.getElementById('tutor-attachments'),zone=document.querySelector('.chat-main');
 const overlay=document.createElement('div');overlay.className='tutor-drop-overlay';overlay.hidden=true;overlay.textContent='Drop files to attach';zone.append(overlay);
 let dragDepth=0,lastScope,lastItems;
 const items=()=>drafts.get(scope())||[];
 function render(){
  const list=items();if(lastScope===scope()&&lastItems===list&&tray.dataset.busy===String(isBusy()))return;
  lastScope=scope();lastItems=list;tray.dataset.busy=String(isBusy());tray.replaceChildren();tray.hidden=!list.length;
  for(const item of list){
   const card=document.createElement('div');card.className='tutor-attachment-card';
   if(!isPreviewImage(item.file)&&isPreviewDocument(item.file)){card.classList.add('tutor-image-attachment');card.append(documentPreview(item.file));}
   else if(isPreviewImage(item.file)){card.classList.add('tutor-image-attachment');card.append(imagePreview(item.file,item.file.name));}
   else{const label=document.createElement('span');label.textContent=item.file.name;label.title=item.file.name;card.append(label);}
   const remove=document.createElement('button');remove.type='button';remove.className='attachment-remove';remove.textContent='×';remove.setAttribute('aria-label',`Remove ${item.file.name}`);remove.disabled=isBusy();
   remove.onclick=()=>{drafts.set(scope(),items().filter(value=>value!==item));render();onChange();};card.append(remove);tray.append(card);
  }
 }
 async function add(files){
  if(isBusy()||!scope())return;
  const key=scope();let list=drafts.get(key)||[];
  for(const file of files){
   if(file.size>MAX){onError(`${file.name}: choose a file up to 20 MB.`);continue;}
   if(list.length>=5||list.reduce((n,item)=>n+item.file.size,0)+file.size>MAX){onError('Attach up to 5 files, totalling 20 MB.');break;}
   if(list.some(item=>item.file.name===file.name&&item.file.size===file.size&&item.file.lastModified===file.lastModified))continue;
   let preview='';
   list=[...list,{file,preview}];drafts.set(key,list);
  }
  render();onChange();
 }
 // Read image bytes from the paste event; ordinary text keeps its normal paste behaviour.
 document.getElementById('tutor-question').addEventListener('paste',event=>{
  const clipboard=event.clipboardData;if(!clipboard)return;
  let images=Array.from(clipboard.items||[]).filter(item=>item.kind==='file'&&item.type.startsWith('image/')).map(item=>item.getAsFile()).filter(Boolean);
  if(!images.length)images=Array.from(clipboard.files||[]).filter(file=>file.type.startsWith('image/'));
  if(!images.length)return;
  event.preventDefault();
  if(isBusy()){onError('Wait for the current answer to finish before attaching an image.');return;}
  if(!scope()){onError('Open a chat before pasting an image.');return;}
  const extensions={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif','image/bmp':'bmp','image/avif':'avif','image/heic':'heic','image/heif':'heif'};
  const files=images.map((file,index)=>{
   const extension=extensions[file.type];
   if(!extension||/\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(file.name))return file;
   return new File([file],`Pasted image ${Date.now()}-${index+1}.${extension}`,{type:file.type,lastModified:file.lastModified});
  });
  add(files).catch(error=>onError(error.message));
 });
 const isFiles=event=>[...(event.dataTransfer?.types||[])].includes('Files');
 zone.addEventListener('dragenter',event=>{if(!isFiles(event))return;event.preventDefault();dragDepth++;overlay.hidden=isBusy();});
 zone.addEventListener('dragover',event=>{if(!isFiles(event))return;event.preventDefault();event.dataTransfer.dropEffect=isBusy()?'none':'copy';});
 zone.addEventListener('dragleave',event=>{if(!isFiles(event))return;if(--dragDepth<=0){dragDepth=0;overlay.hidden=true;}});
 zone.addEventListener('drop',event=>{if(!isFiles(event))return;event.preventDefault();dragDepth=0;overlay.hidden=true;add([...event.dataTransfer.files]).catch(error=>onError(error.message));});
 // Prevent dropping onto navigation from replacing the extension page.
 document.addEventListener('dragover',event=>{if(isFiles(event))event.preventDefault();});
 document.addEventListener('drop',event=>{if(isFiles(event))event.preventDefault();});
 window.addEventListener('dragend',()=>{dragDepth=0;overlay.hidden=true;});
 async function prepare(list,{signal}){
  const evidence=[],files=[],metadata=[];
  for(const [i,item] of list.entries()){
   if(signal.aborted)throw new DOMException('Cancelled','AbortError');
   const file=item.file,base={title:file.name,label:'Attached file',id:`A${i+1}`,sourceKey:`attachment:${file.name}`,savedAt:new Date().toISOString(),text:'File explicitly attached to the current question.'};
   if(/\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(file.name)){
    let blob=file;if(/\.(heic|heif)$/i.test(file.name))blob=await localImage(file,signal);
    const bitmap=await createImageBitmap(blob),canvas=document.createElement('canvas');
    try{
     if(bitmap.width*bitmap.height>48_000_000)throw Error('Resize images larger than 48 megapixels first.');
     const scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height));canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
     const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
     const image=canvas.toDataURL('image/jpeg',.85);evidence.push({...base,image,label:'Attached image'});
     metadata.push({name:file.name,size:file.size,preview:image});
    }finally{bitmap.close();canvas.width=canvas.height=0;}
   }else if(/\.(pdf|pptx)$/i.test(file.name)){
    const format=/\.pdf$/i.test(file.name)?'pdf':'pptx';let count,segments=[];
    if(format==='pdf'){
     const task=getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useWasm:false,stopAtErrors:true});
     const abort=()=>task.destroy();signal.addEventListener('abort',abort,{once:true});
     try{count=(await task.promise).numPages;}finally{signal.removeEventListener('abort',abort);await task.destroy();}
    }else{const extracted=await extractDocument(file,{fileName:file.name},{signal});segments=extracted.segments;count=segments.length;}
    if(!count||count>200)throw Error(`${file.name}: attach 1–200 pages or slides.`);
    files.push({filename:file.name,format,data:(await read(file)).split(',')[1]});
    for(let page=1;page<=count;page++)evidence.push({...base,id:`A${i+1}P${page}`,label:`${file.name} · ${format==='pdf'?'Page':'Slide'} ${page}`,text:segments[page-1]?.text||`Page ${page} of attached PDF ${file.name}.`});
    metadata.push({name:file.name,size:file.size});
   }else{
    let text;
    if(/\.(docx|epub)$/i.test(file.name)){const extracted=await extractDocument(file,{fileName:file.name},{signal});text=extracted.segments.map(segment=>segment.text).join('\n');}
    else{try{text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());if(text.includes('\0'))throw Error('binary');}catch{text='This file is attached and retained, but its binary format cannot be read by this tutor. Explain this limitation if its contents are needed, and ask for a PDF, image, or text export. Do not invent its contents.';}}
    if(text.length>100000)throw Error(`${file.name}: attach a smaller document.`);
    evidence.push({...base,text});metadata.push({name:file.name,size:file.size});
   }
  }
  if(signal.aborted)throw new DOMException('Cancelled','AbortError');
  return {evidence,files,metadata};
 }
 return {items,render,add,prepare,move:(from,to)=>{if(from!==to){drafts.set(to,drafts.get(from)||[]);drafts.delete(from);}},clear:(key,list)=>{drafts.set(key,(drafts.get(key)||[]).filter(item=>!list.includes(item)));render();}};
}
