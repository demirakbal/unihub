import {getDocument,GlobalWorkerOptions} from './vendor/pdfjs/pdf.mjs';
GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/pdf.worker.mjs',import.meta.url).href;
export async function renderPdfViewer(file,body){
 const dialog=body.closest('dialog');body.classList.add('attachment-pdf-body');body.textContent='Loading PDF…';
 const task=getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useWasm:false,stopAtErrors:true,cMapUrl:new URL('./vendor/pdfjs/cmaps/',import.meta.url).href,cMapPacked:true,standardFontDataUrl:new URL('./vendor/pdfjs/standard_fonts/',import.meta.url).href});
 let closed=false,observer,resize,zoomHandler,zoom=Number(body.style.getPropertyValue('--viewer-scale'))||1,revision=0;const entries=[],renders=new Set();
 const cleanup=()=>{if(closed)return;closed=true;body.classList.remove('attachment-pdf-body');dialog.querySelector('.attachment-pdf-navigation')?.remove();body.removeEventListener('viewerreset',cleanup);if(zoomHandler)body.removeEventListener('viewerzoom',zoomHandler);observer?.disconnect();resize?.disconnect();for(const render of renders)render.cancel();task.destroy();};
 dialog.addEventListener('close',cleanup,{once:true});body.addEventListener('viewerreset',cleanup,{once:true});
 try{
  const pdf=await task.promise;if(closed)return;
  const toolbar=document.createElement('div');toolbar.className='attachment-pdf-navigation';
  const previous=document.createElement('button');previous.type='button';previous.setAttribute('aria-label','Previous page');
  const next=document.createElement('button');next.type='button';next.setAttribute('aria-label','Next page');
  for(const [button,d] of [[previous,'m15 6-6 6 6 6'],[next,'m9 6 6 6-6 6']]){
   const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');for(const [key,value] of Object.entries({width:18,height:18,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':2,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))icon.setAttribute(key,value);const path=document.createElementNS(icon.namespaceURI,'path');path.setAttribute('d',d);icon.append(path);button.append(icon);
  }
  const input=document.createElement('input');input.type='number';input.min=1;input.max=pdf.numPages;input.value=1;input.setAttribute('aria-label','PDF page number');
  const count=document.createElement('span');count.textContent=`of ${pdf.numPages}`;toolbar.append(previous,input,count,next);dialog.querySelector('header').insertBefore(toolbar,dialog.querySelector('header').children[1]);
  const pages=document.createElement('div');pages.className='attachment-pdf-pages';body.replaceChildren(pages);
  const go=value=>{const number=Math.max(1,Math.min(pdf.numPages,Number(value)||1));input.value=number;entries[number-1]?.element.scrollIntoView({block:'start'});};
  input.onchange=()=>go(input.value);previous.onclick=()=>go(Number(input.value)-1);next.onclick=()=>go(Number(input.value)+1);
  function size(entry){const fit=Math.min(1100,Math.max(200,body.clientWidth-48))/entry.width;entry.scale=fit*zoom;entry.element.style.width=`${entry.width*entry.scale}px`;entry.element.style.height=`${entry.height*entry.scale}px`;}
  async function paint(entry){
   if(closed||entry.busy||entry.rendered===revision)return;
   entry.busy=true;const current=revision;let render;
   try{
    const page=await pdf.getPage(entry.number);if(closed||current!==revision)return;
    const ratio=Math.min(devicePixelRatio||1,2),viewport=page.getViewport({scale:entry.scale*ratio}),canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
    render=page.render({canvasContext:canvas.getContext('2d'),viewport,background:'white'});renders.add(render);await render.promise;
    if(!closed&&current===revision){entry.element.replaceChildren(canvas);entry.rendered=current;}else canvas.width=canvas.height=0;
   }catch(error){if(!closed&&current===revision&&error.name!=='RenderingCancelledException')entry.element.textContent=`Page ${entry.number} could not be rendered.`;}
   finally{renders.delete(render);entry.busy=false;if(!closed&&entry.visible&&entry.rendered!==revision&&current!==revision)paint(entry);}
  }
  observer=new IntersectionObserver(changes=>{for(const change of changes){const entry=entries[Number(change.target.dataset.page)-1];entry.visible=change.isIntersecting;if(entry.visible)paint(entry);else{for(const canvas of entry.element.querySelectorAll('canvas'))canvas.width=canvas.height=0;entry.element.textContent=`Page ${entry.number}`;entry.rendered=-1;}}const visible=entries.filter(entry=>entry.visible);if(visible.length)input.value=visible[0].number;},{root:body,rootMargin:'300px 0px'});
  for(let number=1;number<=pdf.numPages;number++){
   const page=await pdf.getPage(number);if(closed)return;const viewport=page.getViewport({scale:1});
   const element=document.createElement('section');element.className='attachment-pdf-page';element.dataset.page=number;element.setAttribute('aria-label',`Page ${number}`);element.textContent=`Page ${number}`;
   const entry={number,element,width:viewport.width,height:viewport.height,rendered:-1,busy:false,visible:false};entries.push(entry);size(entry);pages.append(element);observer.observe(element);
  }
  const update=()=>{revision++;for(const entry of entries){size(entry);if(entry.visible)paint(entry);}};
  zoomHandler=event=>{zoom=event.detail;update();};body.addEventListener('viewerzoom',zoomHandler);
  resize=new ResizeObserver(update);resize.observe(body);
 }catch(error){if(!closed)body.textContent='The PDF could not be loaded. Use Open in to view the original.';}
}
