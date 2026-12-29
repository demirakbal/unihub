import {PDF_TEXT_VERSION,readPdfPage} from './pdf-text.js';
import {getDocument,GlobalWorkerOptions} from './vendor/pdfjs/pdf.mjs';
import './vendor/jszip/jszip.min.js';
GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/pdf.worker.mjs',import.meta.url).href;
const MAX_TEXT=5_000_000, MAX_UNITS=2000, MAX_XML=10*1024*1024;
export const EXTRACTOR='unihub-text-v1';
export function documentFormat(version){
  const name=(version.fileName||version.title||'').toLowerCase();
  if(version.mime==='application/pdf'||name.endsWith('.pdf'))return 'pdf';
  for(const ext of ['pptx','docx','epub','zip','txt','md','csv'])if(name.endsWith('.'+ext))return ext;
  if(/^image\//.test(version.mime||'')||/\.(png|jpe?g|webp|gif|bmp|avif|heic)$/i.test(name))return null;
  return 'text';
}
function xml(text){
  if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('Unsupported XML declarations in this document.');
  const doc=new DOMParser().parseFromString(text,'application/xml');
  if(doc.getElementsByTagName('parsererror').length)throw Error('This document contains unreadable XML.');
  return doc;
}
const elements=(doc,name)=>[...doc.getElementsByTagNameNS('*',name)];
function officeText(doc){return elements(doc,'p').map(p=>[...p.getElementsByTagNameNS('*','t')].map(t=>t.textContent).join('')).join('\n').trim();}
function bookText(text){
  const template=document.createElement('template');template.innerHTML=text;
  const doc=template.content;
  doc.querySelectorAll('script,style,noscript,iframe,object,embed,svg').forEach(n=>n.remove());
  doc.querySelectorAll('img').forEach(n=>n.replaceWith(n.getAttribute('alt')||''));
  doc.querySelectorAll('br').forEach(n=>n.replaceWith('\n'));
  doc.querySelectorAll('p,div,li,h1,h2,h3,h4,tr,section').forEach(n=>n.append('\n'));
  return (doc.textContent||'').replace(/[ \t]+/g,' ').replace(/\n\s*\n\s*\n/g,'\n\n').trim();
}
function memberPath(base,target){
  if(!target||/^[a-z]+:|^\/|\\/i.test(target))throw Error('Unsupported document relationship.');
  const path=base.split('/').slice(0,-1);
  for(const part of decodeURIComponent(target.split('#')[0]).split('/')){
    if(part==='..'){if(!path.length)throw Error('Invalid document path.');path.pop();}
    else if(part&&part!=='.')path.push(part);
  }
  return path.join('/');
}
// Stream only required XML, with an actual expanded-byte limit (not ZIP metadata).
function readEntry(zip,name,check,budget,binary=false){
  const file=zip.file(name);if(!file)throw Error(`Missing document section: ${name}`);
  return new Promise((resolve,reject)=>{
    const stream=file.internalStream('uint8array'),chunks=[];let count=0,ended=false;
    const fail=e=>{ended=true;stream.pause();reject(e);};
    stream.on('data',chunk=>{if(ended)return;try{check();count+=chunk.length;budget.bytes+=chunk.length;if(count>MAX_XML||budget.bytes>50*1024*1024)throw Error('Document text exceeds the local extraction limit.');chunks.push(chunk);}catch(e){fail(e);}});
    stream.on('error',fail);stream.on('end',()=>{if(ended)return;const out=new Uint8Array(count);let offset=0;for(const c of chunks){out.set(c,offset);offset+=c.length;}resolve(binary?out:new TextDecoder().decode(out));});stream.resume();
  });
}
export async function extractDocument(blob,version,{signal,onProgress=()=>{},retainVisualPages=false,archiveDepth=0,archiveBudget={bytes:0,entries:0}}={}){
  if(!blob||blob.size>100*1024*1024)throw Error('Choose a saved file up to 100 MB.');
  const format=documentFormat(version);if(!format)throw Error('Use PDF, PPTX, DOCX, EPUB or a text file. Export older PPT/DOC files to PDF first.');
  const started=Date.now();
  const check=()=>{if(signal?.aborted)throw Error('Extraction cancelled. The original is unchanged.');if(Date.now()-started>120000)throw Error('Extraction took too long. The original is unchanged.');};
  check();
  const segments=[];let characters=0;
  const add=(label,text,source={})=>{check();text=text.trim();characters+=text.length;if(characters>MAX_TEXT||segments.length>=MAX_UNITS)throw Error('Document exceeds the local text limit. Nothing was saved.');segments.push({label,text,...source});onProgress(`${label} · ${characters.toLocaleString()} characters`);};
  if(format==='pdf'){
    const data=new Uint8Array(await blob.arrayBuffer());check();
    const task=getDocument({data,isEvalSupported:false,disableFontFace:true,useSystemFonts:false,useWasm:false,stopAtErrors:true,
      cMapUrl:new URL('./vendor/pdfjs/cmaps/',import.meta.url).href,cMapPacked:true,standardFontDataUrl:new URL('./vendor/pdfjs/standard_fonts/',import.meta.url).href});
    let timedOut=false;const timer=setTimeout(()=>{timedOut=true;task.destroy();},120000);
    const abort=()=>task.destroy();signal?.addEventListener('abort',abort,{once:true});
    try{
      check();const pdf=await task.promise;if(pdf.numPages>MAX_UNITS)throw Error('This PDF exceeds 2,000 pages.');
      const fonts=new Map();
      for(let pageNumber=1;pageNumber<=pdf.numPages;pageNumber++){
        check();const page=await pdf.getPage(pageNumber);const {text,requiresVisual}=await readPdfPage(page,fonts);
        add(`Page ${pageNumber}`,text,{page:pageNumber,...(requiresVisual?{requiresVisual:true}:{})});page.cleanup();
      }
    }catch(e){if(signal?.aborted)throw Error('Extraction cancelled. The original is unchanged.');if(timedOut)throw Error('PDF extraction timed out. The original is unchanged.');if(e.name==='PasswordException')throw Error('This PDF is password protected. Save an unlocked copy to extract its text.');throw e;}
    finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);await task.destroy();}
  }else if(format==='zip'){
    if(archiveDepth>=2)throw Error('Nested archives beyond two levels are retained but not expanded.');
    const zip=await globalThis.JSZip.loadAsync(await blob.arrayBuffer());
    const members=Object.values(zip.files).filter(f=>!f.dir);
    archiveBudget.entries+=members.length;if(archiveBudget.entries>500)throw Error('Archive exceeds 500 files.');
    for(const member of members){
      check();if(member.name.split('/').some(part=>part==='..'||part.startsWith('.'))||member.name.startsWith('/')||member.name.includes('\\')){add(`${member.name} · skipped`,'Hidden or unsafe archive path skipped.',{unavailable:true,archivePath:member.name});continue;}
      // A dataset may contain hundreds of large images. Record their names
      // without decompressing binaries into the text extractor's budget.
      if(/\.(png|jpe?g|webp|gif|bmp|tiff?)$/i.test(member.name)){
        add(member.name,'Archive image filename only · '+member.name,{archivePath:member.name,asset:true});continue;
      }
      const bytes=await readEntry(zip,member.name,check,archiveBudget,true);
      try{
        const nested=await extractDocument(new Blob([bytes]),{fileName:member.name},{signal,onProgress,archiveDepth:archiveDepth+1,archiveBudget});
        for(const segment of nested.segments)add(`${member.name} · ${segment.label}`,segment.text,{archivePath:segment.archivePath?member.name+'/'+segment.archivePath:member.name,asset:segment.asset,unavailable:segment.unavailable||segment.requiresVisual,...(segment.page?{page:segment.page}:{}),...(segment.slide?{slide:segment.slide}:{})});
      }catch(error){check();add(`${member.name} · unreadable`, `Unreadable archive member: ${member.name}. ${error.message}`,{unavailable:true,archivePath:member.name});}
    }
  }else if(['txt','md','csv','text'].includes(format)){
    const text=new TextDecoder('utf-8',{fatal:true}).decode(await blob.arrayBuffer());
    if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text))throw Error('Binary file retained; no readable text could be extracted.');
    const lines=text.split('\n');for(let i=0;i<lines.length;i+=150)add(`Lines ${i+1}–${Math.min(i+150,lines.length)}`,lines.slice(i,i+150).join('\n'),{line:i+1});
  }
  else{
    check();const zip=await globalThis.JSZip.loadAsync(await blob.arrayBuffer());
    if(Object.keys(zip.files).length>10000)throw Error('This archive has too many entries.');
    const budget={bytes:0};const read=name=>readEntry(zip,name,check,budget);
    if(format==='docx')add('Document',officeText(xml(await read('word/document.xml'))),{part:'word/document.xml'});
    if(format==='pptx'){
      const presentation=xml(await read('ppt/presentation.xml')),rels=xml(await read('ppt/_rels/presentation.xml.rels'));
      const ids=elements(presentation,'sldId');if(!ids.length)throw Error('No slides found.');
      if(ids.length>MAX_UNITS)throw Error('Too many slides.');
      const relationships=elements(rels,'Relationship');let n=0;
      for(const id of ids){const rid=id.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||id.getAttribute('r:id');const rel=relationships.find(r=>r.getAttribute('Id')===rid);if(!rel||rel.getAttribute('TargetMode')==='External')throw Error('A slide relationship is unavailable.');const part=memberPath('ppt/presentation.xml',rel.getAttribute('Target'));add(`Slide ${++n}`,officeText(xml(await read(part))),{slide:n,part});}
    }
    if(format==='epub'){
      const container=xml(await read('META-INF/container.xml')),root=elements(container,'rootfile')[0]?.getAttribute('full-path');
      if(!root)throw Error('This EPUB has no book content index.');
      const opf=xml(await read(root)),manifest=elements(opf,'item'),spine=elements(opf,'itemref');
      if(!spine.length||spine.length>MAX_UNITS)throw Error('Unsupported EPUB reading order.');
      let n=0;for(const entry of spine){const item=manifest.find(i=>i.getAttribute('id')===entry.getAttribute('idref'));if(!item||!['application/xhtml+xml','text/html'].includes(item.getAttribute('media-type')))throw Error('This EPUB has non-text or protected chapters that cannot be extracted.');const part=memberPath(root,item.getAttribute('href'));add(`Section ${++n}`,bookText(await read(part)),{section:n,part});}
    }
  }
  check();if(!characters&&!(retainVisualPages&&format==='pdf'&&segments.length&&archiveDepth===0))throw Error('No readable text found. This may be scanned, image-only or protected. Use Run local OCR on this saved original.');
  const empty=segments.filter(s=>!s.text).map(s=>s.label);
  return {engine:format==='pdf'?PDF_TEXT_VERSION:EXTRACTOR,format,extractedAt:new Date().toISOString(),characters,segments,
    warnings:[...(empty.length?[`${empty.length} pages or sections have no readable text: ${empty.slice(0,30).join(', ')}${empty.length>30?'…':''}. They may need OCR.`]:[]),'Text only: images, charts, equations, speaker notes and complex layouts may be incomplete. Check the original when precision matters.']};
}

export {xml,elements,memberPath,readEntry};
