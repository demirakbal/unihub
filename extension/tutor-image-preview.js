import {isCodeFile} from './code-preview.js';
import {openAttachmentViewer,clickablePreview} from './attachment-viewer.js';
export const isPreviewImage=file=>/^image\/(png|jpeg|webp|gif|bmp|avif)$/i.test(file?.type||'')||/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file?.name||'');
export function imagePreview(source,name='Attached image'){
 const image=document.createElement('img');image.className='tutor-image-preview';image.alt=name;image.title=name;
 if(source instanceof Blob){
  const url=URL.createObjectURL(source);const release=()=>URL.revokeObjectURL(url);
  image.onload=release;image.onerror=()=>{release();image.alt=`Image preview unavailable: ${name}`;};image.src=url;
 }else image.src=source;
 return clickablePreview(image,()=>openAttachmentViewer({source,name}));
}

export const isPreviewDocument=file=>Boolean(file instanceof Blob);
const documentPreviews=new WeakMap();
async function pdfPreview(file){
 if(!documentPreviews.has(file))documentPreviews.set(file,(async()=>{
  const {getDocument,GlobalWorkerOptions}=await import('./vendor/pdfjs/pdf.mjs');
  GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/pdf.worker.mjs',import.meta.url).href;
  const task=getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useWasm:false,stopAtErrors:true});
  const canvas=document.createElement('canvas');
  try{
   const pdf=await task.promise,page=await pdf.getPage(1),base=page.getViewport({scale:1});
   const viewport=page.getViewport({scale:Math.min(1,1600/Math.max(base.width,base.height))});
   canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
   await page.render({canvasContext:canvas.getContext('2d'),viewport,background:'white'}).promise;
   return canvas.toDataURL('image/png');
  }finally{await task.destroy();canvas.width=canvas.height=0;}
 })());
 return documentPreviews.get(file);
}
export function documentPreview(file){
 const card=document.createElement('div');card.className='tutor-document-preview';
 const preview=document.createElement('div');preview.className='tutor-document-page';
 const label=document.createElement('div');label.className='tutor-document-label';label.title=file.name;
 const kind=document.createElement('span');kind.className='tutor-document-kind';kind.textContent=(file.name?.match(/\.([a-z0-9]+)$/i)?.[1]||(file.type==='application/pdf'?'pdf':file.type==='image/svg+xml'?'svg':'file')).toUpperCase();
 const name=document.createElement('span');name.textContent=file.name;label.append(kind,name);card.append(preview,label);
 if(kind.textContent==='SVG'||isPreviewImage(file)){const image=imagePreview(file,file.name);image.removeAttribute('tabindex');image.style.pointerEvents='none';preview.append(image);}
 else if(kind.textContent==='PDF'){
  preview.textContent='Loading preview…';
  pdfPreview(file).then(url=>{const image=imagePreview(url,file.name);image.removeAttribute('tabindex');image.style.pointerEvents='none';preview.replaceChildren(image);}).catch(()=>{preview.textContent='PDF';});
 }
 else{
  preview.classList.add('tutor-document-text');preview.textContent=kind.textContent;
  contentPreview(file,kind.textContent).then(text=>{if(text){preview.textContent=text;preview.title='Content excerpt';}}).catch(()=>{});
 }
 return clickablePreview(card,()=>openDocumentPreview(file));
}
export function openDocumentPreview(file,{fallbackText='',clickableLinks=false}={}){
 const kind={textContent:(file.name?.match(/\.([a-z0-9]+)$/i)?.[1]||(file.type==='application/pdf'?'pdf':file.type==='image/svg+xml'?'svg':'file')).toUpperCase()};
 return openAttachmentViewer({source:file,name:file.name,markdown:['MD','MARKDOWN'].includes(kind.textContent),code:kind.textContent!=='SVG'&&isCodeFile(file.name),render:body=>{
  if(kind.textContent==='PDF'||file.type==='application/pdf')import('./attachment-pdf-viewer.js').then(({renderPdfViewer})=>renderPdfViewer(file,body)).catch(()=>{body.textContent='This PDF could not be loaded. Use Open in to view the original.';});
  else if(kind.textContent==='SVG'||isPreviewImage(file)){const image=document.createElement('img');const url=URL.createObjectURL(file);image.src=url;image.alt=file.name;image.onload=image.onerror=()=>URL.revokeObjectURL(url);body.append(image);}
  else{
   const text=document.createElement('pre');text.className='attachment-plain-document';text.textContent='Loading preview…';body.append(text);
   fullDocumentContent(file,kind.textContent).then(async value=>{
    if(['MD','MARKDOWN'].includes(kind.textContent)&&value){const {markdown}=await import('./tutor-markdown.js');const document=markdown(value);document.classList.add('attachment-markdown-document');body.replaceChildren(document);}
    else{
     const content=value||(file.size===0?'This file is empty.':[fallbackText,'This format has no inline preview. Use Open in or download the original.'].filter(Boolean).join('\n\n'));
     text.textContent=content;
     if(clickableLinks){
      const parts=[];let offset=0;
      for(const match of content.matchAll(/https?:\/\/[^\s<>"']+/g)){
       const url=match[0].replace(/[.,;!?]+$/,'');
       try{const parsed=new URL(url);if(parsed.username||parsed.password)continue;}catch{continue;}
       parts.push(document.createTextNode(content.slice(offset,match.index)));
       const link=document.createElement('a');link.href=url;link.textContent=url;link.target='_blank';link.rel='noopener noreferrer';parts.push(link);offset=match.index+url.length;
      }
      parts.push(document.createTextNode(content.slice(offset)));text.replaceChildren(...parts);
     }
    }
   }).catch(()=>{text.textContent='Preview unavailable. Use Open in to view the original.';});
  }
 }});
}
const textTypes=new Set(['TXT','MD','MARKDOWN','CSV','TSV','JSON','XML','YAML','YML','C','H','CPP','PY','JS','TS','CSS','HTML','TEX','LOG','RTF']);
const contentPreviews=new WeakMap();
function contentPreview(file,type){
 if(!contentPreviews.has(file))contentPreviews.set(file,(async()=>{
  if(textTypes.has(type)||file.type?.startsWith('text/'))return (await file.slice(0,4096).text()).replace(/\u0000/g,'').slice(0,1400);
  if(!['DOCX','PPTX'].includes(type))return '';
  const {readEntry,xml,elements}=await import('./document-extractor.js');
  const zip=await globalThis.JSZip.loadAsync(await file.arrayBuffer());
  if(Object.keys(zip.files).length>10000)return '';
  const part=type==='DOCX'?'word/document.xml':'ppt/slides/slide1.xml';
  const doc=xml(await readEntry(zip,part,()=>{}, {bytes:0}));
  return elements(doc,'p').map(p=>elements(p,'t').map(t=>t.textContent).join('')).filter(Boolean).join('\n').slice(0,1400);
 })());
 return contentPreviews.get(file);
}

async function fullDocumentContent(file,type){
 if(textTypes.has(type)||file.type?.startsWith('text/'))return (await file.slice(0,1_000_000).text()).replace(/\u0000/g,'');
 if(['DOCX','PPTX','EPUB'].includes(type)){
  const {extractDocument}=await import('./document-extractor.js');const extracted=await extractDocument(file,{fileName:file.name});
  return extracted.segments.map(part=>(type==='PPTX'?part.label+'\n\n':'')+part.text).join('\n\n');
 }
 const sample=new Uint8Array(await file.slice(0,4096).arrayBuffer());
 try{const sampleText=new TextDecoder('utf-8',{fatal:true}).decode(sample,{stream:true});if(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(sampleText))return (await file.slice(0,1_000_000).text()).replace(/\u0000/g,'');}catch{}
 return '';
}
