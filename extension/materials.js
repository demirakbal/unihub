import {findNamedMaterial} from './brain-inventory.js';
import {collectCurrentMaterial} from './brain-collection-update.js';
import {openDocumentPreview} from './tutor-image-preview.js';
import {customSelect} from './custom-select.js';
import {readLibrary} from './library.js';
import {connectBrightspace,fetchCourses} from './course-discovery.js';
import {registerCourseRoutes} from './course-routes.js';
import {courseRequest} from './course-reader.js';
import {ORIGIN,safeLink,courseFile,richContent,htmlContent,catalogue,category} from './material-content.js';
import {listMaterials,fingerprint,savedState,saveMaterial} from './material-store.js';
import {connectBrain} from './brain-client.js';
import {pendingOriginals,finishPending,importSummary} from './material-recovery.js';
import {localSaveBatch,saveBrainMaterialLocally,restoreBrainMaterial,deleteBrainMaterial,courseBrainItems} from './desktop-brain.js';
import {brainRecords} from './brain-state.js';
let localPending=new Set(),collectionController;
const $=id=>document.getElementById(id);
const courseDropdown=customSelect($('material-course'),'Course');
courseDropdown.menu.classList.add('material-course-menu');
const typeDropdown=customSelect($('material-filter'),'Show material type');
typeDropdown.menu.classList.add('material-type-menu');
let tabId=0,batchTabId=null;
const requestCache=new Map();let requestCacheSize=0;
let courseKey='',items=[],saved=[],brainItems=[],catalogueLoaded=false,discovering=false,busy=false,stopping=false,queuedCourse='';
const say=(message,error=false)=>{$('material-status').textContent=message;$('material-status').dataset.error=String(error);};
const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
const old=item=>saved.find(s=>s.sourceKey===item.sourceKey);
const fileName=url=>{const name=new URL(url).pathname.split('/').pop();try{return decodeURIComponent(name);}catch{return name;}};
const previewSize=p=>p?(p.blob?.size||0)+(p.text?.length||0)*2:0;
const unavailableKey='uniHubUnavailableMaterialsV1';
let unavailable={};
const unavailableReady=chrome.storage.local.get(unavailableKey).then(value=>{const stored=value[unavailableKey];if(stored&&typeof stored==='object'&&!Array.isArray(stored))unavailable=stored;}).catch(()=>{});
const unavailableId=item=>JSON.stringify([courseKey,item.sourceKey]);
const listingIdentity=item=>JSON.stringify([item.kind,item.title,item.fileUrl||'']);
const skipUnavailable=item=>!item.localBlob&&unavailable[unavailableId(item)]===listingIdentity(item);
async function rememberUnavailable(item,error){
  if(item.localBlob||!['Content unavailable (400). Nothing was saved.','This page has no description text. Its listed subpages can be selected separately.'].includes(error.message))return false;
  const id=unavailableId(item),identity=listingIdentity(item);unavailable[id]=identity;
  try{await navigator.locks.request('uni-hub-unavailable-materials',async()=>{
    const value=await chrome.storage.local.get(unavailableKey),stored=value[unavailableKey];
    const next=stored&&typeof stored==='object'&&!Array.isArray(stored)?{...stored}:{};next[id]=identity;
    await chrome.storage.local.set({[unavailableKey]:next});
  });}catch{} // Still skip the item for this tab if local storage cannot be updated.
  return true;
}

function setBusy(value){busy=value;$('materials-view').setAttribute('aria-busy',String(value));for(const id of ['material-add-all','material-build-brain'])$(id).disabled=value||!courseKey;$('material-course').closest('.picker').setAttribute('aria-busy',String(value));for(const id of ['fetch-courses','inspect-course','material-course','select-visible','clear-selection','load-selected','material-search','material-filter','local-materials','local-material-add'])$(id).disabled=value;$('material-course').disabled=value||$('material-course').options.length<2;$('inspect-course').disabled=value||!$('material-course').value;$('stop-materials').hidden=!value;courseDropdown.sync();counts();if(!value&&queuedCourse){const next=queuedCourse;queuedCourse='';queueMicrotask(()=>openCourseMaterials(next));}}
async function refreshSaved(key=courseKey){
  const [stored,active]=await Promise.all([listMaterials(key),courseBrainItems(key)]);
  if(key===courseKey){
    const records=await brainRecords(key,'local-original',{withKeys:true});
    saved=stored;brainItems=active;localPending=pendingOriginals(active,records);
  }
  return stored;
}
const inBrain=item=>brainItems.some(source=>source.sourceKey===item.sourceKey);
function displayedItems(){
  const keys=new Set(items.map(item=>item.sourceKey));
  return [...items,...brainItems.filter(source=>!keys.has(source.sourceKey)).map(source=>{
    const v=source.versions.at(-1);
    return {sourceKey:source.sourceKey,title:v.title,path:v.path||'Saved material',url:v.url,kind:'saved',savedVersion:v};
  })];
}
function visible(){const q=$('material-search').value.trim().toLowerCase(),filter=$('material-filter').value;return displayedItems().filter(i=>!i.broken&&!skipUnavailable(i)&&(!filter||category(i)===filter)&&`${i.title} ${i.path}`.toLowerCase().includes(q));}
function counts(){
  const chosen=items.filter(i=>i.selected),ready=chosen.filter(i=>i.prepared);
  $('selection-count').textContent=`${chosen.length} selected · ${ready.length} previews ready`;
  $('save-selected').disabled=busy||!ready.length;
  $('material-add-all').disabled=busy||!courseKey||!items.length;
  const finish=$('material-finish-local');
  finish.hidden=!courseKey||!localPending.size;
  finish.disabled=busy||finish.hidden;
  finish.textContent=`Finish local saves (${localPending.size})`;
}
async function checkFolderHelper(){
  say('Checking the local folder helper…');
  return connectBrain({localOnly:true});
}
function nameFetchedFiles(){
  const files=items.filter(item=>item.fileUrl&&courseFile(item.fileUrl,courseKey));
  const original=item=>fileName(item.fileUrl);
  const reserved=new Set(files.map(item=>original(item).toLowerCase()));
  const used=new Set(files.filter(item=>item.collectedFileName).map(item=>item.collectedFileName.toLowerCase()));
  for(const item of files){
    if(item.collectedFileName)continue;
    const name=original(item),dot=name.lastIndexOf('.'),stem=dot>0?name.slice(0,dot):name,extension=dot>0?name.slice(dot):'';
    let unique=name,n=1;
    while(used.has(unique.toLowerCase())){
      do{unique=`${stem} (${n++})${extension}`;}while(reserved.has(unique.toLowerCase()));
    }
    used.add(unique.toLowerCase());item.collectedFileName=unique;
    if(unique!==name)item.displayTitle=item.title===name?unique:`${item.title} (${n-1})`;
  }
}
function render(){
  nameFetchedFiles();
  for(const item of items){
    const match=saved.some(s=>s.sourceKey===item.sourceKey)?null:findNamedMaterial(item,saved);if(match)item.sourceKey=match.sourceKey;
  }
  $('material-list').replaceChildren();
  const shown=visible(),newItems=shown.filter(item=>!inBrain(item));
  const pendingItems=shown.filter(item=>localPending.has(item.sourceKey));
  const existingItems=shown.filter(item=>inBrain(item)&&!localPending.has(item.sourceKey));
  const groups=new Map();
  for(const [key,label,group] of [['pending','Saved in browser · Desktop save pending',pendingItems],['new','New course material',newItems],['saved','Already in Brain',existingItems]]){
    if(key==='pending'&&!group.length)continue;
    if(key==='new'&&!catalogueLoaded&&!group.length)continue;
    const section=node('section');section.append(node('h3',`${label} (${group.length})`));
    if(!group.length)section.append(node('p',key==='new'?'No new materials.':'No materials in Brain yet.'));
    groups.set(key,section);$('material-list').append(section);
  }
  const fetched=items.filter(item=>!item.broken&&!skipUnavailable(item)&&!item.localBlob);
  const existing=fetched.filter(inBrain).length;
  const pending=fetched.filter(item=>localPending.has(item.sourceKey)).length;
  $('coverage').hidden=false;
  $('coverage').textContent=catalogueLoaded
    ?`${fetched.length} separate course materials · ${fetched.length-existing} new · ${existing-pending} already in Brain${pending?' · '+pending+' pending on Desktop':''}${brainItems.length>existing?' · '+(brainItems.length-existing)+' other saved materials':''}`
    :`${brainItems.length-localPending.size} materials already in Brain${localPending.size?' · '+localPending.size+' pending on Desktop':''}. Click Load course materials to find new materials.`;
  for(const item of [...pendingItems,...newItems,...existingItems]){
    const row=node('article');row.className='material-row';row.dataset.error=String(Boolean(item.error));row.dataset.sourceKey=item.sourceKey;
    const savedVersion=brainItems.find(source=>source.sourceKey===item.sourceKey)?.versions.at(-1);
    const fetchedFileName=item.fileUrl&&courseFile(item.fileUrl,courseKey)&&!/\.html?$/i.test(new URL(item.fileUrl).pathname)?item.collectedFileName||fileName(item.fileUrl):'';
    const displayName=savedVersion?.fileName||savedVersion?.title||fetchedFileName||item.localBlob?.name||item.displayTitle||item.title;
    const label=node('div');label.className='material-choice';label.append(node('span',displayName));row.append(label,node('small',item.path||'Course content'));
    const add=node('button',localPending.has(item.sourceKey)?'Finish local save':inBrain(item)?'Delete from Brain':'Add to Brain');add.type='button';add.disabled=busy||item.broken;
    add.onclick=async()=>{
      if(busy)return;
      if(inBrain(item)&&!localPending.has(item.sourceKey)){
        const targetCourse=courseKey;setBusy(true);render();say(`Deleting ${item.title} from Brain and local originals…`);
        try{
          const {deleteAndUpdateBrain}=await import('./brain-maintenance.js');
          await deleteAndUpdateBrain(targetCourse,item.sourceKey,{onProgress:text=>{if(courseKey===targetCourse)say(text);}});
          item.error='';if(courseKey===targetCourse)say(`${item.title} removed. Brain updated using the remaining selected materials and saved chats.`);
        }catch(error){say(error.message,true);}
        finally{
          try{await refreshSaved(targetCourse);}catch(error){say(`Could not refresh Brain after deletion: ${error.message}`,true);}
          const channel=new BroadcastChannel('uni-hub-materials');channel.postMessage({courseKey:targetCourse});channel.close();
          setBusy(false);render();
        }
        return;
      }
      setBusy(true);render();say(`Adding ${item.title} to Tutor’s Brain…`);
      try{
        const bridgeKey=await checkFolderHelper();
        if(!inBrain(item)){const preview=await prepare(item);await saveMaterial(preview,{restage:true,restoreVersion:true});}
        await restoreBrainMaterial(courseKey,item.sourceKey);
        await saveBrainMaterialLocally(courseKey,item.sourceKey,{bridgeKey,onProgress:say});
        saved=await refreshSaved(courseKey);item.error='';
        const channel=new BroadcastChannel('uni-hub-materials');channel.postMessage({courseKey});channel.close();
        say(`${item.title} added to Tutor’s Brain.`);
      }catch(e){if(e.omitted)say('Unavailable material skipped.');else{item.error=e.message;say(e.message,true);}}
      finally{try{await refreshSaved(courseKey);}finally{setBusy(false);render();}}
    };row.append(add);
    if(inBrain(item)){
      const update=node('button','Updated — analyze again');update.type='button';update.disabled=busy;
      update.onclick=async()=>{
        if(busy)return;const targetCourse=courseKey;setBusy(true);render();
        say(`Saving an updated revision of ${displayName}…`);
        try{
          const bridgeKey=await checkFolderHelper();
          requestCache.clear();requestCacheSize=0;delete item.prepared;
          let content;
          if(item.localBlob)content=await prepareContent(item);
          else if(item.savedVersion){
            const v=item.savedVersion;
            if(v.fileUrl&&courseFile(v.fileUrl,targetCourse))content=await prepareContent({...item,kind:'file',fileUrl:v.fileUrl,savedVersion:undefined});
            else if(v.sourceKey?.startsWith('topic:'))content=await prepareContent({...item,kind:'topic',id:v.sourceKey.slice(6),savedVersion:undefined});
            else content=await prepare(item);
          }else content=await prepare(item);
          await saveMaterial({...content,courseKey:targetCourse,sourceKey:item.sourceKey},{restoreVersion:true,forceVersion:true});
          await saveBrainMaterialLocally(targetCourse,item.sourceKey,{bridgeKey,onProgress:say});
          delete item.savedVersion;item.error='';
          say(`${displayName} is queued for fresh analysis. Choose Build Brain to include it. For a replacement local file, choose it with Add local files before using this action.`);
        }catch(error){item.error=error.message;say(error.message,true);}
        finally{await refreshSaved(targetCourse);setBusy(false);render();}
      };row.append(update);
    }
    const preview=node('button','Preview');preview.type='button';preview.disabled=busy||item.broken;
    preview.onclick=async()=>{
      if(busy)return;
      setBusy(true);preview.disabled=true;preview.textContent='Loading…';say('Choose a material from the list to add it to Tutor’s Brain.');
      try{
        const content=item.prepared||await prepare(item);
        const name=content.fileName||item.title||'Course material';
        const text=[content.text,...(content.links||[]).map(link=>`${link.title||'Linked material'}: ${link.url}`),content.reference?`Linked resource: ${content.reference}`:''].filter(Boolean).join('\n\n');
        const file=content.blob&&!content.mime?.includes('html')?new File([content.blob],name,{type:content.mime||content.blob.type}):new File([text||content.coverage||'No readable content was fetched for this material.'],/\.(txt|md|markdown)$/i.test(name)?name:`${name}.txt`,{type:'text/plain'});
        openDocumentPreview(file,{fallbackText:[text,content.coverage].filter(Boolean).join('\n\n'),clickableLinks:true});
        say('Choose a material from the list to add it to Tutor’s Brain.');
      }catch(error){say(error.omitted?'Unavailable material skipped.':error.message||'Could not load the preview. Please try again.',!error.omitted);}
      finally{setBusy(false);render();const row=[...$('material-list').querySelectorAll('article')].find(row=>row.dataset.sourceKey===item.sourceKey);row?.querySelectorAll('button')[1]?.focus();}
    };row.append(preview);
    const state=inBrain(item)?savedState(old(item)||brainItems.find(source=>source.sourceKey===item.sourceKey),item.hash):'Not saved';
    const badge=node('p',localPending.has(item.sourceKey)?'Desktop save pending':state==='Not saved'?category(item):`${category(item)} · ${state}`);badge.className='badge';row.append(badge);
    if(item.url){const a=node('a','Open source ↗');a.href=item.url;a.target='_blank';a.rel='noreferrer';row.append(a);}
    if(item.broken)row.append(node('p','Brightspace reports a broken link. This item cannot be collected.'));
    if(item.error)row.append(node('p',item.error));
    if(item.prepared){
      const p=item.prepared;row.append(node('p',p.coverage));const detail=node('details');detail.append(node('summary','Review loaded content'));
      if(p.text)detail.append(node('pre',p.text));
      if(p.blob)detail.append(node('p',`Original file · ${(p.blob.size/1024/1024).toFixed(2)} MB · ${p.mime}. ${p.textExtracted?'Plain text retained.':'Document text is not extracted yet.'}`));
      if(p.reference)detail.append(node('p',`Reference only: ${p.reference}. The linked document or website has not been downloaded.`));
      if(p.links?.length){const ul=node('ul');for(const link of p.links){const li=node('li'),a=node('a',link.title||link.url);a.href=link.url;a.target='_blank';a.rel='noreferrer';li.append(a);ul.append(li);}detail.append(ul);}
      row.append(detail);
    }
    groups.get(localPending.has(item.sourceKey)?'pending':inBrain(item)?'saved':'new').append(row);
  }
  if(!visible().length)$('material-list').append(node('p','No matching materials. Try another search or filter.'));
  counts();
}
async function withinDeadline(promise,milliseconds,message){
  let timer;
  try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),milliseconds);})]);}
  finally{clearTimeout(timer);}
}
async function request(operation,details={},lane=0){
  if(operation==='file'&&lane!==null){
    // Four extension-wide transfer slots. The injected reader also limits bytes.
    return navigator.locks.request('uni-hub-material-download:'+lane,()=>{
      if(stopping&&batchTabId!==null)throw Object.assign(Error('Collection stopped.'),{omitted:true});
      return request(operation,details,null);
    });
  }
  const cacheKey=JSON.stringify([courseKey,operation,details]);
  if(requestCache.has(cacheKey))return requestCache.get(cacheKey);
  let targetTab=batchTabId;
  if(targetTab===null){
    if(operation==='catalogue')say('Connecting to Brightspace…');
    if(!await withinDeadline(chrome.permissions.contains({origins:[ORIGIN+'/*']}),10000,'Brightspace permission check timed out. Try again.'))throw Error('Click Fetch courses to allow Uni Hub to connect to Brightspace.');
    targetTab=await withinDeadline(connectBrightspace(courseKey),35000,'Brightspace did not finish connecting. Open Brightspace, finish signing in if needed, then retry.');tabId=targetTab;
  }
  if(operation==='catalogue')say('Waiting for Brightspace’s module and topic list…');
  // Bound the browser handoff too: the reader's fetch timeout starts only after injection.
  const execution=chrome.scripting.executeScript({target:{tabId:targetTab},world:'ISOLATED',injectImmediately:true,func:courseRequest,args:[{operation,courseKey,...details}]})
    .catch(()=>{throw Error('Could not connect to Brightspace. Finish signing in there if needed, then retry here. Saved materials are safe.');});
  const result=(await withinDeadline(execution,operation==='file'?130000:40000,'Brightspace did not return this content in time. Open Brightspace and retry. Saved materials are safe.'))[0]?.result;
  if(!result||result.error)throw Object.assign(Error(result?.error||'Brightspace did not return content.'),{brightspaceStatus:result?.status});
  if(result.transferId){
    const chunks=[];
    const transfer=async(operation,offset)=>{
      const response=(await withinDeadline(chrome.scripting.executeScript({target:{tabId:targetTab},world:'ISOLATED',injectImmediately:true,func:courseRequest,args:[{operation,courseKey,transferId:result.transferId,offset}]}),15000,'File transfer timed out. Retry this material.'))[0]?.result;
      if(!response||response.error)throw Error(response?.error||'File transfer interrupted.');
      return response;
    };
    try{
      for(let offset=0;offset<result.size;offset+=512*1024){
        const chunk=await transfer('file-chunk',offset);
        const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(chunk.base64):Uint8Array.from(atob(chunk.base64),c=>c.charCodeAt(0));
        chunks.push(new Blob([bytes]));
      }
      result.blob=new Blob(chunks,{type:result.mime});
      if(result.blob.size!==result.size)throw Error('File transfer was incomplete. Retry this material.');
      if(result.mime.startsWith('text/')||result.mime==='application/xhtml+xml'){
        result.text=await result.blob.text();
        if(result.mime.includes('html')&&/type\s*=\s*["']password["']/i.test(result.text))throw Error('A sign-in page was returned. No course content was collected.');
      }
    }finally{await transfer('file-release').catch(()=>{});}
  }
  // Reuse small descriptions/pages from this listing; never retain binary downloads here.
  if(operation!=='catalogue'&&(operation!=='file'||result.text!==undefined)){
    const size=JSON.stringify(result).length*2;
    if(size<=1_000_000&&requestCacheSize+size<=12_000_000){requestCache.set(cacheKey,result);requestCacheSize+=size;}
  }
  return result;
}
function addLinks(links,parent){
  if(!discovering)return;
  for(const link of links){
    if(!courseFile(link.url,courseKey))continue;
    if(skipUnavailable({sourceKey:'file:'+link.url,kind:'file',title:link.title||fileName(link.url),fileUrl:link.url}))continue;
    // Brightspace also emits the same file with ?isCourseFile=true.
    const path=new URL(link.url).pathname;
    if(items.some(i=>i.fileUrl&&courseFile(i.fileUrl,courseKey)&&new URL(i.fileUrl).pathname===path))continue;
    if(items.length>=3000)throw Error('Too many linked materials in this course. Remaining links were not listed.');
    items.push({sourceKey:'file:'+link.url,kind:'file',title:link.title||fileName(link.url),fileUrl:link.url,url:link.url,path:`Linked from ${parent.title}`});
  }
  nameFetchedFiles();
}
async function discoverLinkedFiles(){
  // Inspect page descriptions and HTML only; linked binaries are downloaded on Add to Brain.
  let failed=0;const inspectedFiles=new Set();
  for(let index=0;index<items.length;index++){
    if(stopping)break;
    const item=items[index];addLinks(item.links||[],item);
    if(item.broken||skipUnavailable(item)||!['topic','file'].includes(item.kind))continue;
    if(item.kind==='file'&&item.fileUrl&&courseFile(item.fileUrl,courseKey)&&!/\.html?$/i.test(new URL(item.fileUrl).pathname))continue;
    say(`Finding linked materials… ${index+1} of ${items.length}`);
    try{
      let url=item.fileUrl;
      if(item.kind==='topic'){
        const result=await request('topic',{id:item.id}),details=result.data;
        if(details.IsHidden||details.IsLocked||details.IsBroken){item.broken=true;continue;}
        const description=richContent(details.Description,item.url);addLinks(description.links,item);
        url=safeLink(details.Url);if(url)item.fileUrl=url;
        if(!url&&!description.text&&!description.links.length){item.broken=true;continue;}
      }
      if(url&&courseFile(url,courseKey)&&/\.html?$/i.test(new URL(url).pathname)&&!inspectedFiles.has(new URL(url).pathname)){
        inspectedFiles.add(new URL(url).pathname);
        const page=await request('file',{url});
        if(page.text!==undefined)addLinks(htmlContent(page.text,url).links,item);
      }
    }catch(error){
      if(!await rememberUnavailable(item,error))failed++;
      if(/rate limit|sign-in|connected/i.test(error.message)){stopping=true;break;}
    }
  }
  return failed;
}
async function prepare(item,lane=0){
  await unavailableReady;
  if(item.savedVersion){
    const {readMaterialFile}=await import('./material-store.js');
    return {...item.savedVersion,...(item.savedVersion.fileId?{blob:await readMaterialFile(item.savedVersion.fileId)}:{})};
  }
  if(skipUnavailable(item)){const error=Error('Unavailable material skipped.');error.omitted=true;throw error;}
  try{
    const content=await prepareContent(item,lane);
    nameFetchedFiles();
    if(content.fileName)content.fileName=item.collectedFileName||content.fileName;
    content.title=item.displayTitle||content.title;
    return content;
  }
  catch(error){if(await rememberUnavailable(item,error))error.omitted=true;throw error;}
}
async function prepareContent(item,lane=0){
  const common={courseKey,sourceKey:item.sourceKey,title:item.title,url:item.url||'',path:item.path||'',category:category(item)};
  if(item.localBlob){
    const plain=/\.(txt|md|csv)$/i.test(item.title);
    return {...common,fileName:item.localBlob.name||item.title,blob:item.localBlob,text:plain?await item.localBlob.text():'',textExtracted:plain,mime:item.localBlob.type||'application/octet-stream',retrievedAt:new Date().toISOString(),coverage:plain?'Original local file and plain text retained.':'Original local file retained; document text extraction pending.'};
  }
  let details,stamp,description={text:'',links:[]},fileUrl=item.fileUrl;
  if(item.kind==='overview'||item.kind==='module'||item.kind==='topic'){
    const result=await request(item.kind,{id:item.id});details=result.data;stamp=result.retrievedAt;
    if(details.IsHidden||details.IsLocked)throw Error('This item is currently hidden or locked.');
    description=richContent(details.Description,item.url);
    addLinks(description.links,item);
    if(item.kind==='topic'){fileUrl=safeLink(details.Url);if(fileUrl)item.fileUrl=fileUrl;}
    if(item.kind!=='topic'){
      if(!description.text&&!description.links.length)throw Error('This page has no description text. Its listed subpages can be selected separately.');
      return {...common,...description,retrievedAt:stamp,coverage:'Module/overview description text and links. Subpages are separate items.'};
    }
  }
  if(fileUrl&&courseFile(fileUrl,courseKey)){
    const result=await request('file',{url:fileUrl},lane);common.fileUrl=fileUrl;
    if(result.text!==undefined){
      const content=result.mime.includes('html')?htmlContent(result.text,fileUrl):{text:result.text,links:[]};addLinks(content.links,item);
      if(!content.text&&!description.text)throw Error('No readable text found. Embedded media or images may require separate collection.');
      return {...common,blob:result.blob,fileName:fileName(fileUrl),mime:result.mime,textExtracted:true,text:[description.text,content.text].filter(Boolean).join('\n\n'),links:[...description.links,...content.links],retrievedAt:result.retrievedAt,coverage:'Page text and links; embedded documents, images and media are not included.'};
    }
    return {...common,text:description.text,links:description.links,blob:result.blob,mime:result.mime,fileName:fileName(fileUrl),retrievedAt:result.retrievedAt,coverage:'Original course file retained; document text extraction pending.'};
  }
  if(fileUrl)return {...common,...description,reference:fileUrl,retrievedAt:stamp||new Date().toISOString(),coverage:'Reference link and available description only; external content is not collected.'};
  if(description.text)return {...common,...description,retrievedAt:stamp,coverage:'Topic description only; no downloadable file was exposed.'};
  throw Error('No readable text or supported file link was exposed for this item. Open its source to inspect it.');
}
function isVideoMaterial(item,content){
  const v=content||old(item)?.versions.at(-1)||{};
  return /^video\//i.test(v.mime||v.blob?.type||'')||[item.title,item.fileUrl,v.fileName,v.url].some(value=>/\.(mp4|m4v|mov|webm|ogv|avi|mkv|mpeg|mpg|wmv|flv|3gp|mts)(?:[?#]|$)/i.test(value||''));
}
function chooseVideo(item){
  return new Promise(resolve=>{
    const dialog=node('dialog');dialog.className='brain-builder-dialog';
    const title=node('h2','Keep this video in Brain?');title.id='material-video-title';dialog.setAttribute('aria-labelledby',title.id);
    dialog.append(title,node('p',item.title),node('p','Keep the original video, or exclude it from Brain. Removing it preserves any saved original so you can add it again later.'));
    const controls=node('div');controls.className='brain-build-controls';
    const finish=value=>{dialog.close();dialog.remove();resolve(value);};
    for(const [label,value] of [['Keep in Brain','keep'],['Remove from Brain','remove'],['Cancel import','cancel']]){
      const button=node('button',label);button.type='button';button.onclick=()=>finish(value);controls.append(button);
    }
    dialog.addEventListener('cancel',event=>{event.preventDefault();finish('cancel');});
    dialog.append(controls);document.body.append(dialog);dialog.showModal();
  });
}
// Recover directly from the selected course's saved versions. Do not fetch
// the course, re-run the download queue, or restore excluded sources.
$('material-finish-local').onclick=async()=>{
  if(busy||!courseKey)return;
  const targetCourse=courseKey;
  stopping=false;setBusy(true);render();
  try{
    await refreshSaved(targetCourse);
    const pending=[...localPending];
    if(!pending.length){say('All local saves are complete.');return;}
    const bridgeKey=await checkFolderHelper();
    if(stopping){say('Stopped. Saved browser copies are retained.');return;}
    collectionController=new AbortController();
    const batch=localSaveBatch(targetCourse,{bridgeKey,signal:collectionController.signal,onProgress:say});
    const result=await finishPending(pending,batch,{
      stopped:()=>stopping,
      onItem:(key,error,n)=>{
        const item=items.find(i=>i.sourceKey===key);
        if(item)item.error=error;
        say(`Saving originals to Desktop · ${n} of ${pending.length} checked`);
      }
    });
    const suffix=result.errors.length?' '+result.errors[0]:stopping?' Stopped.':'';
    say(`${result.done} of ${pending.length} pending originals saved to Desktop.${suffix}`,Boolean(result.errors.length));
  }catch(error){say(error.message,true);}
  finally{
    collectionController=null;
    try{await refreshSaved(targetCourse);}catch(error){say(error.message,true);}
    setBusy(false);render();
    const channel=new BroadcastChannel('uni-hub-materials');channel.postMessage({courseKey:targetCourse});channel.close();
  }
};
$('material-add-all').onclick=async()=>{
  if(busy||!courseKey)return;
  const targetCourse=courseKey;setBusy(true);stopping=false;render();let added=0,updated=0,unchanged=0,removed=0,completedLocal=0,missing=0;
  const failures=new Set();
  try{
    let videoQueue=Promise.resolve();
    const videoChoices=new Map();
    async function allowVideo(item,content){
      if(!isVideoMaterial(item,content))return true;
      if(!videoChoices.has(item.sourceKey)){
        const choice=videoQueue.then(()=>stopping?'cancel':chooseVideo(item));
        videoQueue=choice.catch(()=>{});videoChoices.set(item.sourceKey,choice);
      }
      const choice=await videoChoices.get(item.sourceKey);
      if(choice==='cancel'){stopping=true;return false;}
      if(choice==='remove'){await deleteBrainMaterial(targetCourse,item.sourceKey);removed++;item.error='';return false;}
      return true;
    }
    requestCache.clear();requestCacheSize=0;
    saved=await refreshSaved(targetCourse);
    const bridgeKey=await checkFolderHelper();
    if(stopping)return;
    const existing=new Set(saved.map(item=>item.sourceKey));
    if(!await chrome.permissions.contains({origins:[ORIGIN+'/*']}))throw Error('Click Fetch courses to allow Uni Hub to connect to Brightspace.');
    batchTabId=await connectBrightspace(targetCourse);
    const queue=items.filter(item=>!item.broken&&!skipUnavailable(item));
    const handled=new Set();let next=0,finished=0;
    collectionController=new AbortController();
    const batch=localSaveBatch(targetCourse,{bridgeKey,onProgress:say,signal:collectionController.signal});
    async function worker(lane){
      while(!stopping){
        if(next>=queue.length)return;
        const item=queue[next++];
        if(item.broken||skipUnavailable(item)||handled.has(item.sourceKey))continue;
        handled.add(item.sourceKey);
        try{
          if(!await allowVideo(item)||stopping)continue;
          const wasSaved=existing.has(item.sourceKey)&&inBrain(item);
          say(`${wasSaved?'Keeping saved material':'Adding material'} · ${finished} of ${queue.length} finished · ${item.title}`);
          const result=await collectCurrentMaterial(item,{existing:wasSaved,prepare:entry=>prepare(entry,lane),save:content=>saveMaterial(content,{restage:true,restoreVersion:true}),allow:content=>isVideoMaterial(item)?true:allowVideo(item,content)});
          if(result===null)continue;
          await restoreBrainMaterial(targetCourse,item.sourceKey);
          if(!wasSaved||localPending.has(item.sourceKey))await batch.save(item.sourceKey);
          existing.add(item.sourceKey);item.error='';
          if(wasSaved&&localPending.has(item.sourceKey))completedLocal++;
          else if(result==='unchanged')unchanged++;else if(wasSaved)updated++;else added++;
        }catch(error){
          if(!error.omitted){
            if(error.brightspaceStatus===404)missing++;else failures.add(item.sourceKey);
            item.error=error.message;
          }
          if(/rate limit|sign.in|connect|helper/i.test(error.message))stopping=true;
        }
        finally{finished++;if(!stopping)say(`Adding materials · ${finished} of ${queue.length} finished · ${added} added · ${updated} updated · ${unchanged} unchanged`);}
      }
    }
    let inventoryError='';
    try{await Promise.all([0,1,2,3].map(worker));}
    finally{
      if(stopping)collectionController.abort();
      try{await batch.finish();}catch(error){inventoryError=error.message;}
    }
    saved=await refreshSaved(targetCourse);
    const channel=new BroadcastChannel('uni-hub-materials');channel.postMessage({courseKey:targetCourse});channel.close();
    const failed=[...failures].filter(key=>!localPending.has(key)).length;
    const summary=importSummary({added,updated,unchanged,finished:completedLocal,missing,failed,pending:localPending.size,removed,stopped:stopping,inventoryError});
    say(summary.message,summary.error);
  }catch(error){say(error.message,true);}finally{collectionController=null;batchTabId=null;setBusy(false);render();}
};
$('material-build-brain').onclick=async()=>{
  if(busy||!courseKey)return;
  try{const {showBrainBuilder}=await import('./brain-panel.js');await showBrainBuilder(courseKey);}catch(error){say(error.message,true);}
};
$('inspect-course').onclick=async()=>{
  if(busy)return;courseKey=$('material-course').value;if(!courseKey)return;
  items=[];saved=[];brainItems=[];localPending.clear();catalogueLoaded=false;stopping=false;requestCache.clear();requestCacheSize=0;$('material-review').hidden=true;setBusy(true);say('Preparing the course material list…');
  try{
    await withinDeadline(unavailableReady,10000,'Local material settings did not finish loading. Reload Uni Hub and retry.');
    const result=await request('catalogue');items=catalogue(result.data,courseKey);catalogueLoaded=true;
    items=items.filter(item=>!skipUnavailable(item));nameFetchedFiles();
    let discoveryFailures;discovering=true;
    try{discoveryFailures=await discoverLinkedFiles();}finally{discovering=false;}
    items=items.filter(item=>!item.broken&&!skipUnavailable(item));
    say('Loading saved material details…');
    saved=await withinDeadline(refreshSaved(courseKey),15000,'Saved material details took too long to load. Reload Uni Hub and retry.');$('material-review').hidden=false;
    
    say(`Choose a material from the list to add it to Tutor’s Brain.${stopping?' Link discovery stopped early.':discoveryFailures?' Some pages could not be checked for links.':''}`);
  }catch(e){say(e.message,true);}finally{setBusy(false);render();}
};
async function showSavedCourse(){
  if(busy)return;
  courseKey=$('material-course').value;
  items=[];saved=[];brainItems=[];localPending.clear();catalogueLoaded=false;stopping=false;
  requestCache.clear();requestCacheSize=0;
  $('material-search').value='';$('material-filter').value='';typeDropdown.sync();
  $('material-review').hidden=!courseKey;
  if(!courseKey){setBusy(false);say('Choose a course to see its Brain materials.');return;}
  setBusy(true);render();say('Opening saved Brain materials…');
  try{
    await withinDeadline(refreshSaved(courseKey),15000,'Saved material details took too long to load. Reload Uni Hub and retry.');
    say(localPending.size?'Choose Finish local saves to save the browser copies to Desktop without downloading them again.':'Choose Load course materials to find new materials, or Build Brain to organize your saved materials.');
  }catch(error){say(error.message,true);}
  finally{setBusy(false);render();}
}
$('material-course').onchange=showSavedCourse;
$('material-search').oninput=render;$('material-filter').onchange=render;
$('select-visible').onclick=()=>{for(const i of visible())if(!i.broken)i.selected=true;render();};
$('clear-selection').onclick=()=>{for(const i of items)i.selected=false;render();};
$('stop-materials').onclick=()=>{stopping=true;collectionController?.abort();say('Stopping after the active downloads finish. Already saved materials are kept.');};
$('load-selected').onclick=async()=>{
  if(busy)return;const selected=items.filter(i=>i.selected&&!i.broken);if(!selected.length){say('Select at least one item to preview.');return;}
  if(selected.length>100){say('Select up to 100 items per preview batch. You can save them and continue with another batch.',true);return;}
  stopping=false;setBusy(true);render();let loaded=0,failed=0;
  for(const item of selected){if(stopping)break;say(`Loading ${loaded+failed+1} of ${selected.length}: ${item.title}`);item.error='';
    try{
      const preview=await prepare(item);
      const total=items.reduce((sum,i)=>sum+(i===item?0:previewSize(i.prepared)),0)+previewSize(preview);
      if(total>80*1024*1024){stopping=true;throw Error('Preview memory limit reached (80 MB). Save the ready items, then inspect again for another batch.');}
      item.prepared=preview;item.hash=await fingerprint(preview);loaded++;
    }
    catch(e){delete item.prepared;delete item.hash;item.error=e.message;failed++;if(/rate limit|sign-in|connected/i.test(e.message))stopping=true;}
  }
  setBusy(false);render();say(`${loaded} previews loaded; ${failed} unavailable${stopping?' · stopped early':''}. Review them, then choose Save selected previews. Nothing was saved.`,Boolean(failed));
};
$('save-selected').onclick=async()=>{
  if(busy)return;const selected=items.filter(i=>i.selected&&i.prepared);stopping=false;setBusy(true);render();let count=0,unchanged=0,failed=0;
  collectionController=new AbortController();
  let bridgeKey;
  try{bridgeKey=await checkFolderHelper();}
  catch(error){collectionController=null;setBusy(false);render();say(error.message,true);return;}
  const batch=localSaveBatch(courseKey,{bridgeKey,onProgress:say,signal:collectionController.signal});
  for(const item of selected){if(stopping)break;try{const result=await collectCurrentMaterial(item,{existing:saved.some(s=>s.sourceKey===item.sourceKey),prepare,allow:async()=>true,save:saveMaterial});await batch.save(item.sourceKey);if(result==='unchanged')unchanged++;else count++;item.error='';item.selected=false;}
    catch(error){item.error=error.message||'Could not save. This preview is kept while the tab remains open.';failed++;stopping=true;}}
  let inventoryError='';
  if(stopping)collectionController.abort();
  collectionController=null;
  try{await batch.finish();}catch(error){inventoryError=error.message;}
  let refreshFailed=false;try{saved=await refreshSaved(courseKey);}catch{refreshFailed=true;}
  const channel=new BroadcastChannel('uni-hub-materials');channel.postMessage({courseKey});channel.close();
  setBusy(false);render();say(`${count} saved · ${unchanged} unchanged · ${failed} failed${stopping?' · remaining items were not saved':''}. Saved originals and earlier versions are retained.${refreshFailed?' The saved list could not refresh; reopen your course to inspect it.':''}${inventoryError?' '+inventoryError:''}`,Boolean(failed||refreshFailed||inventoryError));
};
$('local-material-add').onclick=()=>{if(!busy)$('local-materials').click();};
$('local-materials').onchange=async()=>{
  if(busy)return;courseKey=$('material-course').value;if(!courseKey){say('Choose a course first.',true);return;}
  setBusy(true);
  for(const file of $('local-materials').files){
    if(file.size>100*1024*1024){say(`${file.name} exceeds 100 MB. It was not added.`,true);continue;}
    const sourceKey=findNamedMaterial({fileName:file.name},saved)?.sourceKey||'local:'+file.name;
    const item={sourceKey,kind:'local',title:file.name,path:'Your local files',localBlob:file,selected:false};
    const index=items.findIndex(i=>i.sourceKey===sourceKey);if(index>=0)items[index]=item;else items.push(item);
  }
  try{saved=await refreshSaved(courseKey);$('material-review').hidden=false;render();}
  catch{say('Could not open saved materials. Your local files have not been saved.',true);}
  finally{$('local-materials').value='';setBusy(false);render();}
};
function showCourses(library){
  registerCourseRoutes(library.courses);$('material-course').replaceChildren();
  const placeholder=node('option','Choose a course…');placeholder.value='';$('material-course').append(placeholder);
  for(const c of library.courses){const option=node('option',c.name);option.value=c.courseKey;$('material-course').append(option);}
  courseKey='';localPending.clear();$('material-course').disabled=!library.courses.length;courseDropdown.sync();$('inspect-course').disabled=true;
}
$('fetch-courses').onclick=async()=>{
  if(busy)return;
  // Request access directly from this click so the browser can show its permission prompt.
  const permission=chrome.permissions.request({origins:[ORIGIN+'/*']});
  setBusy(true);say('Connecting to Brightspace and finding your courses…');
  try{
    if(!await permission)throw Error('Brightspace access was not allowed. Click Fetch courses to try again.');
    tabId=await connectBrightspace();
    const library=await fetchCourses(tabId,message=>say(message));
    items=[];saved=[];brainItems=[];$('material-review').hidden=true;showCourses(library);
    say('Courses updated. Choose a course to see what is already in Brain. Click Load course materials to fetch new materials.');
  }catch(e){say(e.message,true);}
  finally{setBusy(false);$('material-course').disabled=!$('material-course').options.length||$('material-course').options.length===1;courseDropdown.sync();}
};
const ready=(async()=>{try{showCourses(await readLibrary());say('Fetch your courses here, or choose a saved course to see what is already in Brain.');}catch(e){say(e.message,true);}})();
export async function openCourseMaterials(selected){
 await ready;
 if(![...$('material-course').options].some(option=>option.value===selected)){say('That course is not in your library. Fetch courses to update it.',true);return;}
 if(busy){queuedCourse=selected;return;}
 $('material-course').value=selected;courseDropdown.sync();
 await showSavedCourse();
}

