import {highlightedCode} from './code-preview.js';
function appIcon(name,source){
 const fallback=()=>{const badge=document.createElement('span');badge.className='viewer-app-initial';badge.textContent=Array.from(name.trim())[0]?.toUpperCase()||'?';badge.setAttribute('aria-hidden','true');return badge;};
 if(!source)return fallback();
 const image=document.createElement('img');image.src=source;image.alt='';image.onerror=()=>image.replaceWith(fallback());return image;
}
let nativeAction;
export function configureAttachmentViewer(action){nativeAction=action;}
export function openAttachmentViewer({source,name,render,markdown:markdownFile=false,code:codeFile=false}){
 const texFile=/\.tex$/i.test(name);let activeSource=source,activeName=name,appsRevision=0;
 const previous=document.activeElement,dialog=document.createElement('dialog');dialog.className='attachment-viewer';dialog.setAttribute('aria-label',name);
 const header=document.createElement('header'),title=document.createElement('span');title.textContent=name;
 const zoom=document.createElement('button');zoom.type='button';const zoomLabel=document.createElement('span');zoomLabel.textContent='100%';zoom.append(zoomLabel);zoom.className='attachment-viewer-choice';
 const open=document.createElement('button');open.type='button';open.textContent='Open in';open.className='attachment-viewer-choice';open.disabled=true;
 const close=document.createElement('button');close.type='button';const closeSvg=document.createElementNS('http://www.w3.org/2000/svg','svg');for(const [key,value] of Object.entries({width:18,height:18,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.7,'stroke-linecap':'round','aria-hidden':'true'}))closeSvg.setAttribute(key,value);const closePath=document.createElementNS(closeSvg.namespaceURI,'path');closePath.setAttribute('d','m6 6 12 12M18 6 6 18');closeSvg.append(closePath);close.append(closeSvg);close.setAttribute('aria-label','Close preview');
 const download=document.createElement('button');download.type='button';download.className='attachment-viewer-download';download.setAttribute('aria-label','Download attachment');
 const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');for(const [key,value] of Object.entries({width:22,height:22,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.7,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))icon.setAttribute(key,value);const path=document.createElementNS(icon.namespaceURI,'path');path.setAttribute('d','M12 3v12m-5-5 5 5 5-5M4 20h16');icon.append(path);download.append(icon);
 header.append(title,zoom,open,download,close);const body=document.createElement('div');body.className='attachment-viewer-body';const status=document.createElement('p');status.setAttribute('role','status');status.className='attachment-viewer-status';dialog.append(header,body,status);
 function chevron(button){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');for(const [key,value] of Object.entries({width:14,height:14,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':2,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d','m6 9 6 6 6-6');svg.append(path);svg.classList.add('viewer-chevron');button.append(svg);
 }
 chevron(zoom);
 const urls=[],menus=[];
 function dropdown(trigger,options){
  const menu=document.createElement('div');menu.className='attachment-viewer-menu';menu.setAttribute('popover','auto');menu.setAttribute('role','menu');dialog.append(menu);menus.push(menu);if(trigger===open)menu.dataset.appMenu='true';
  trigger.setAttribute('aria-haspopup','menu');trigger.setAttribute('aria-expanded','false');
  const buttons=options.map(option=>{const button=document.createElement('button');button.type='button';button.setAttribute('role','menuitem');button.disabled=typeof option.disabled==='function'?option.disabled():Boolean(option.disabled);if(option.app)button.append(appIcon(option.label,option.icon));const label=document.createElement('span');label.textContent=option.label;button.append(label);if(typeof option.selected==='function'?option.selected():option.selected){const tick=document.createElement('span');tick.textContent='✓';tick.className='viewer-menu-tick';button.append(tick);}button.onclick=()=>{menu.hidePopover();option.select();trigger.focus();};menu.append(button);return button;});
  trigger.onclick=()=>{if(menu.matches(':popover-open')){menu.hidePopover();return;}const rect=trigger.getBoundingClientRect();menu.style.width=`${Math.max(rect.width,trigger===open?230:160)}px`;menu.showPopover();const box=menu.getBoundingClientRect();menu.style.left=`${Math.max(8,Math.min(rect.left,innerWidth-box.width-8))}px`;menu.style.top=`${rect.bottom+6}px`;
   buttons.forEach((button,index)=>{button.disabled=typeof options[index].disabled==='function'?options[index].disabled():Boolean(options[index].disabled);button.querySelector('.viewer-menu-tick')?.remove();if(typeof options[index].selected==='function'?options[index].selected():options[index].selected){const tick=document.createElement('span');tick.className='viewer-menu-tick';tick.textContent='✓';button.append(tick);}});
   const selected=options.findIndex(option=>typeof option.selected==='function'?option.selected():option.selected);buttons[Math.max(0,selected)]?.focus();};
  menu.addEventListener('toggle',()=>trigger.setAttribute('aria-expanded',String(menu.matches(':popover-open'))));
  menu.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Escape'){event.preventDefault();menu.hidePopover();trigger.focus();}else if(event.key==='Tab')menu.hidePopover();else if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();const current=buttons.indexOf(document.activeElement);const enabled=buttons.filter(button=>!button.disabled),index=enabled.indexOf(document.activeElement);enabled[event.key==='Home'?0:event.key==='End'?enabled.length-1:(index+(event.key==='ArrowUp'?-1:1)+enabled.length)%enabled.length]?.focus();}});
 }
 let scale=100;
 dropdown(zoom,[25,50,75,100].map(value=>({label:`${value}%`,selected:()=>scale===value,select:()=>{scale=value;zoomLabel.textContent=`${value}%`;body.style.setProperty('--viewer-scale',scale/100);body.dispatchEvent(new CustomEvent('viewerzoom',{detail:scale/100}));}})));

 const getFile=async()=>{
  if(activeSource instanceof Blob)return activeSource;
  const match=/^data:([^;,]+);base64,([A-Za-z0-9+/=]+)$/.exec(activeSource);
  if(!match)throw Error('The original attachment is unavailable.');
  const bytes=Uint8Array.from(atob(match[2]),character=>character.charCodeAt(0));return new Blob([bytes],{type:match[1]});
 };
 if(markdownFile||codeFile){
  const mode=document.createElement('button');mode.type='button';mode.className='attachment-viewer-choice';mode.setAttribute('aria-label',texFile?'LaTeX or PDF view':'Markdown view');
  const modeLabel=document.createElement('span');modeLabel.textContent=texFile?'LaTeX':'Preview';mode.append(modeLabel);chevron(mode);if(markdownFile||texFile)header.insertBefore(mode,zoom);
  const copy=document.createElement('button');copy.type='button';copy.className='attachment-viewer-download';copy.setAttribute('aria-label',markdownFile?'Copy Markdown source':'Copy source code');
  const copyIcon=icon.cloneNode(true);copyIcon.querySelector('path').setAttribute('d','M8 8V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-3M5 8h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z');copy.append(copyIcon);header.insertBefore(copy,download);
  let compiled=null,recompile;
  const sourceFile=getFile();
  if(texFile){recompile=document.createElement('button');recompile.type='button';recompile.textContent='Compile';header.insertBefore(recompile,zoom);}
  let rawText=null;
  const raw=sourceFile.then(file=>file.text()).then(text=>{rawText=text;return text;});let selected=markdownFile?'Preview':'Code',version=0;
  // Native selection-copy must preserve Markdown just like the toolbar Copy action.
  const copySource=event=>{
   if(selected==='PDF'||rawText===null||!event.clipboardData)return;
   const selection=window.getSelection();
   if(!body.contains(selection?.anchorNode)&&!body.contains(document.activeElement))return;
   event.preventDefault();event.stopPropagation();event.clipboardData.clearData();event.clipboardData.setData('text/plain',rawText);
  };
  document.addEventListener('copy',copySource,true);
  dialog.addEventListener('close',()=>document.removeEventListener('copy',copySource,true),{once:true});
  async function showMarkdown(){
   const current=++version;body.dispatchEvent(new Event('viewerreset'));body.classList.remove('attachment-pdf-body');
   if(texFile){
    if(selected==='PDF'){
     if(!compiled){status.textContent='Choose Compile to create the PDF first.';selected='Code';modeLabel.textContent='LaTeX';}
     else{
      activeSource=compiled;activeName=compiled.name;title.textContent=activeName;copy.hidden=true;recompile.hidden=true;body.classList.remove('attachment-code-body');body.replaceChildren();refreshApps();
      const {renderPdfViewer}=await import('./attachment-pdf-viewer.js');if(dialog.isConnected&&current===version)await renderPdfViewer(compiled,body);return;
     }
    }
    activeSource=source;activeName=name;title.textContent=name;copy.hidden=false;recompile.hidden=false;refreshApps();
   }
   body.textContent='Loading source…';
   try{
    const text=await raw;if(!dialog.isConnected||current!==version)return;
    if(selected==='Code'){body.classList.add('attachment-code-body');body.replaceChildren(highlightedCode(text,name));}
    else{body.classList.remove('attachment-code-body');const {markdown}=await import('./tutor-markdown.js');if(!dialog.isConnected||current!==version)return;const document=markdown(text);document.classList.add('attachment-markdown-document');body.replaceChildren(document);}
   }catch{body.textContent='The Markdown file could not be loaded.';}
  }
  dropdown(mode,(texFile?['Code','PDF']:['Preview','Code']).map(value=>({label:texFile&&value==='Code'?'LaTeX':value,disabled:()=>texFile&&value==='PDF'&&!compiled,selected:()=>selected===value,select:()=>{selected=value;modeLabel.textContent=texFile&&value==='Code'?'LaTeX':value;showMarkdown();}})));
  if(texFile)recompile.onclick=async()=>{
   recompile.disabled=true;recompile.textContent='Compiling…';status.textContent='';
   try{
    const result=await nativeAction({action:'compile',name,file:await sourceFile});
    const bytes=Uint8Array.from(atob(result.data),character=>character.charCodeAt(0));compiled=new File([bytes],result.name,{type:'application/pdf'});
    if(dialog.isConnected){selected='PDF';modeLabel.textContent='PDF';await showMarkdown();}
   }catch(error){if(dialog.isConnected)status.textContent=error.message;}
   finally{recompile.disabled=Boolean(compiled);recompile.textContent='Compile';}
  };
  copy.onclick=async()=>{try{await navigator.clipboard.writeText(await raw);status.textContent='';}catch{status.textContent='Could not copy the source code.';}};
  // Load after the modal has been attached, so it can be safely dismissed during loading.
  queueMicrotask(showMarkdown);
 }
 else if(render)render(body);
 else{const image=document.createElement('img');image.alt=name;if(source instanceof Blob){const url=URL.createObjectURL(source);urls.push(url);image.src=url;}else image.src=source;body.append(image);}
 close.onclick=()=>dialog.close();
 dialog.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();dialog.close();}});
 dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});
 dialog.addEventListener('close',()=>{for(const url of urls)URL.revokeObjectURL(url);dialog.remove();if(previous?.isConnected)previous.focus();},{once:true});
 // Materials is visible while the course workspace is hidden. Mount outside both routes.
 document.body.append(dialog);
 try{dialog.showModal();close.focus();}catch(error){dialog.remove();throw error;}
 async function perform(action,appPath,makeDefault=false){
  status.textContent='';
  try{const result=await nativeAction({action,name:activeName,file:await getFile(),appPath,makeDefault});if(result.defaultWarning)status.textContent=result.defaultWarning;return true;}
  catch(error){status.textContent=error.message;return false;}
 }
 download.onclick=()=>perform('save');
 function refreshApps(){
 const revision=++appsRevision;open.disabled=true;
 if(nativeAction)nativeAction({action:'app',name:activeName}).then(result=>{
  if(!dialog.isConnected||revision!==appsRevision)return;
  let savedPath;const fileType=activeName.split('.').at(-1).toLowerCase();
  try{savedPath=JSON.parse(localStorage.getItem('uniHubPreferredAppsV1')||'{}')[fileType];}catch{}
  const apps=[...(result.apps||[])],preferred=apps.find(app=>app.path===savedPath)||apps.find(app=>app.isDefault)||apps[0];
  apps.sort((a,b)=>Number(b===preferred)-Number(a===preferred));open.replaceChildren();
  if(preferred)open.append(appIcon(preferred.name,preferred.icon));
  const label=document.createElement('span');label.textContent='Open in';open.append(label);chevron(open);open.disabled=!apps.length;if(!apps.length)status.textContent='The helper has not loaded the app menu update. Reload the Uni Hub extension.';
  if(preferred)open.setAttribute('aria-label',`Open in ${preferred.name}`);
  for(const menu of menus.filter(menu=>menu.dataset.appMenu==='true'))menu.remove();
  dropdown(open,apps.map(app=>({label:app.name,icon:app.icon,app:true,selected:app===preferred,select:async()=>{
   const chosenType=activeName.split('.').at(-1).toLowerCase();
   if(await perform('open',app.path,true)){
    try{const preferences=JSON.parse(localStorage.getItem('uniHubPreferredAppsV1')||'{}');preferences[chosenType]=app.path;localStorage.setItem('uniHubPreferredAppsV1',JSON.stringify(preferences));}catch{}
    if(dialog.isConnected)refreshApps();
   }
  }})));
 }).catch(error=>{if(dialog.isConnected&&revision===appsRevision)status.textContent=error.message;});
 }
 refreshApps();
}
export function clickablePreview(element,action){
 element.tabIndex=0;element.setAttribute('role','button');element.setAttribute('aria-label',`Enlarge ${element.getAttribute('alt')||element.textContent||'attachment'}`);
 element.addEventListener('click',event=>{event.stopPropagation();action();});
 element.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();action();}});
 return element;
}
