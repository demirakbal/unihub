import {listMaterials,readMaterialFile,saveExtraction,saveOCR} from './material-store.js';
import {citationAnchor} from './tutor-core.js';
const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
function extractedView(extraction,versionId,prefix=""){
  const box=node('div');
  box.append(node('p',`${prefix?"OCR text saved":"Extracted text saved"} · ${extraction.segments.length} pages/sections · ${extraction.characters.toLocaleString()} characters`));
  for(const warning of extraction.warnings||[])box.append(node('p',warning));
  const details=node('details');details.append(node('summary',prefix?'Read OCR text':'Read extracted text'));
  for(const [index,segment] of extraction.segments.entries()){const section=node('section');section.id=citationAnchor(versionId,prefix+index);section.append(node('h4',prefix?`${segment.label} · OCR confidence ${segment.confidence}%`:segment.label));const text=node('p',segment.text||'No readable text on this page/section.');text.className='source-text';section.append(text);details.append(section);}
  box.append(details);return box;
}
function versionView(version,item){
  const imageFile=/^image\/(png|jpeg|webp)$/.test(version.mime||'')||/\.(png|jpe?g|webp)$/i.test(version.fileName||version.title||'');
  const box=node('section');box.className='source-excerpt';box.id=citationAnchor(version.id,-1);
  box.append(node('p',version.extraction||version.ocr?'Original retained with saved derived text.':version.coverage),node('small',`Collected ${new Date(version.retrievedAt).toLocaleString()} · Saved ${new Date(version.savedAt).toLocaleString()}`));
  if(version.text){const text=node('p',version.text);text.className='source-text';box.append(text);}
  if(version.url){const link=node('a','View course source ↗');link.href=version.url;link.target='_blank';link.rel='noreferrer';box.append(link);}
  if(version.reference){const link=node('a','Open linked resource (not downloaded) ↗');link.href=version.reference;link.target='_blank';link.rel='noreferrer';box.append(link);}
  if(version.fileId){
    const button=node('button','Download saved original');button.type='button';const status=node('p');status.setAttribute('role','status');
    button.onclick=async()=>{button.disabled=true;try{
      const blob=await readMaterialFile(version.fileId);if(!blob)throw Error('The original file could not be found.');
      const url=URL.createObjectURL(blob),a=node('a');a.href=url;a.download=(version.fileName||version.title||'course-material').replace(/[\\/:*?"<>|]/g,'_');a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
      status.textContent='Saved original sent to your browser’s downloads.';
    }catch(e){status.textContent=e.message;}finally{button.disabled=false;}};
    box.append(node('p',`Original file · ${((version.size||0)/1024/1024).toFixed(2)} MB · ${version.extraction?(version.ocr?'extracted text and OCR saved':'extracted text saved'):version.ocr?'OCR text saved':version.textExtracted?'plain text retained':imageFile?'OCR available':'document text extraction pending'}`),button,status);
  }
  if(version.fileId&&!imageFile){
    const extractionArea=node('div');
    if(version.extraction)extractionArea.append(extractedView(version.extraction,version.id));
    else{
      const extract=node('button','Extract and save text');extract.type='button';
      const cancel=node('button','Cancel extraction');cancel.type='button';cancel.hidden=true;
      const progress=node('p');progress.setAttribute('role','status');
      extractionArea.append(node('p','Manual, free and local. Supports PDF, PPTX, DOCX, EPUB and text files. Originals stay intact. For scans or images, use the separate Run local OCR option below.'),extract,cancel,progress);
      extract.onclick=async()=>{
        extract.disabled=true;cancel.hidden=false;progress.textContent='Opening the saved original…';
        const controller=new AbortController();cancel.onclick=()=>{controller.abort();progress.textContent='Cancelling…';};
        try{
          const {extractDocument}=await import('./document-extractor.js');
          const blob=await readMaterialFile(version.fileId);
          if(!blob)throw Error('The saved original could not be found.');
          const result=await extractDocument(blob,version,{signal:controller.signal,onProgress:text=>{progress.textContent=text;}});
          if(controller.signal.aborted)throw Error('Extraction cancelled. Nothing was changed.');
          cancel.hidden=true;progress.textContent='Saving extracted text…';
          const saved=await saveExtraction(item.courseKey,item.sourceKey,version.id,version.fileId,result);
          version.extraction=saved;box.replaceWith(versionView(version,item));
        }catch(e){progress.textContent=e.message||'Could not extract text. The original is unchanged.';}
        finally{extract.disabled=false;cancel.hidden=true;}
      };
    }
    box.append(extractionArea);
  }
  if(version.fileId&&(/\.(pdf|pptx|png|jpe?g|webp)$/i.test(version.fileName||version.title||'')||['application/pdf','image/png','image/jpeg','image/webp','application/vnd.openxmlformats-officedocument.presentationml.presentation'].includes(version.mime))){
    const area=node('div');area.className='ocr-area';
    if(version.ocr)area.append(extractedView(version.ocr,version.id,'ocr-'));
    else{
      const run=node('button','Run local OCR'),cancel=node('button','Cancel OCR'),save=node('button','Save OCR text for tutor'),discard=node('button','Discard OCR preview');
      for(const b of [run,cancel,save,discard])b.type='button';cancel.hidden=save.hidden=discard.hidden=true;
      const status=node('p');status.setAttribute('role','status');const preview=node('div');let result;
      area.append(node('p','Optional English OCR for scanned PDF pages and slide images. Free and fully local; no tutor startup needed. Up to 200 pages/images, 100 MB per original. Review the recognized text before saving. Existing text and originals stay intact.'),run,cancel,save,discard,status,preview);
      discard.onclick=()=>{result=null;preview.replaceChildren();save.hidden=discard.hidden=true;run.disabled=false;status.textContent='OCR preview discarded. No saved data changed.';};
      run.onclick=async()=>{
        run.disabled=true;cancel.hidden=false;result=null;preview.replaceChildren();status.textContent='Opening the saved original…';
        const controller=new AbortController();cancel.onclick=()=>{controller.abort();status.textContent='Cancelling OCR…';};
        try{
          const {recognizeDocument}=await import('./ocr-document.js');const blob=await readMaterialFile(version.fileId);
          if(!blob)throw Error('The saved original is unavailable.');
          result=await recognizeDocument(blob,version,{signal:controller.signal,onProgress:text=>{status.textContent=text;}});
          if(controller.signal.aborted)throw Error('OCR cancelled. Nothing was saved.');
          const details=node('details');details.open=true;details.append(node('summary',`Review OCR preview · ${result.segments.length} pages/images · ${result.characters.toLocaleString()} characters`));
          for(const warning of result.warnings)details.append(node('p',warning));
          for(const segment of result.segments){details.append(node('h4',`${segment.label} · confidence ${segment.confidence}%`));const text=node('p',segment.text||'No text recognized.');text.className='source-text';details.append(text);}
          preview.append(details);save.hidden=discard.hidden=false;status.textContent='OCR preview ready. Nothing saved yet. Review it, then choose Save OCR text for tutor.';
        }catch(e){result=null;run.disabled=false;status.textContent=e.message||'OCR failed. Nothing was saved.';}
        finally{cancel.hidden=true;}
      };
      save.onclick=async()=>{
        if(!result)return;save.disabled=discard.disabled=true;
        try{version.ocr=await saveOCR(item.courseKey,item.sourceKey,version.id,version.fileId,result);box.replaceWith(versionView(version,item));}
        catch{status.textContent='Could not save OCR. The preview is kept so you can retry; existing data is unchanged.';save.disabled=discard.disabled=false;}
      };
    }
    box.append(area);
  }
  if(version.links?.length){const list=node('ul');for(const ref of version.links){const li=node('li'),a=node('a',ref.title||ref.url);a.href=ref.url;a.target='_blank';a.rel='noreferrer';li.append(a);list.append(li);}box.append(list);}
  return box;
}
let generation=0;
export async function renderMaterials(target,courseKey){
  const token=++generation;target.replaceChildren(node('p','Opening saved study materials…'));
  try{
    const items=await listMaterials(courseKey);if(token!==generation)return;
    target.replaceChildren();
    if(!items.length){target.append(node('p','No study materials saved yet. Open Brightspace, click Uni Hub, then choose Browse course materials.'));return;}
    target.append(node('p',`${items.length} saved study ${items.length===1?'source':'sources'} · Text, reference links and original files are labelled separately.`));
    for(const item of items){
      const latest=item.versions[item.versions.length-1],card=node('article');card.className='note source-card';
      card.append(node('h3',latest.title),node('small',`${latest.category} · ${item.versions.length} saved ${item.versions.length===1?'version':'versions'}`));
      const detail=node('details');detail.append(node('summary','View saved material'),versionView(latest,item));card.append(detail);
      if(item.versions.length>1){const history=node('details');history.append(node('summary','Earlier saved versions'));for(const v of item.versions.slice(0,-1).reverse())history.append(versionView(v,item));card.append(history);}
      target.append(card);
    }
  }catch{if(token===generation)target.replaceChildren(node('p','Saved study materials could not be opened. Nothing was changed. Reopen this course to retry.'));}
}
