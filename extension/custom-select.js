// Keep the existing form field as the data model; never show its native menu.
export function customSelect(select,label,ownerDialog=select.closest('dialog')){
 if(!select.id)select.id=`hub-select-${crypto.randomUUID()}`;
 const events=new AbortController(),signal=events.signal;
 const trigger=document.createElement('button');trigger.type='button';trigger.className='hub-select-trigger';
 const value=document.createElement('span'),arrow=document.createElement('span');arrow.innerHTML='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';arrow.className='hub-select-arrow';arrow.setAttribute('aria-hidden','true');trigger.append(value,arrow);
 const menu=document.createElement('div');menu.id=select.id+'-menu';menu.className='hub-select-menu';menu.setAttribute('popover','auto');menu.setAttribute('role','listbox');menu.setAttribute('aria-label',label);
 trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-controls',menu.id);trigger.setAttribute('aria-expanded','false');
 trigger.setAttribute('aria-label',label);select.hidden=true;select.after(trigger,menu);
 let options=[],search='',searchTimer;
 function position(){
  const rect=trigger.getBoundingClientRect();menu.style.width=`${rect.width}px`;menu.style.left=`${Math.max(8,Math.min(rect.left,innerWidth-rect.width-8))}px`;
  const below=innerHeight-rect.bottom-14,above=rect.top-14,up=below<140&&above>below;
  menu.style.maxHeight=`${Math.max(80,Math.min(Number(menu.dataset.maxHeight)||280,up?above:below))}px`;
  menu.style.top=`${up?Math.max(8,rect.top-menu.getBoundingClientRect().height-6):rect.bottom+6}px`;
 }
 function close(focus=false){if(menu.matches(':popover-open'))menu.hidePopover();if(focus)trigger.focus();}
 function sync(){
  value.textContent=select.selectedOptions[0]?.textContent||'Choose an option';trigger.disabled=select.disabled;trigger.setAttribute('aria-label',`${label}: ${value.textContent}`);
  const focused=document.activeElement?.dataset.optionValue;
  menu.replaceChildren();options=[];
  for(const option of select.options){
   const button=document.createElement('button');button.type='button';button.setAttribute('role','option');button.tabIndex=-1;button.dataset.optionValue=option.value;
   button.disabled=option.disabled||Boolean(select.required&&!option.value);button.setAttribute('aria-selected',String(option.selected));
   const text=document.createElement('span'),tick=document.createElement('span');text.textContent=option.textContent;tick.textContent='✓';tick.className='hub-select-tick';tick.setAttribute('aria-hidden','true');button.append(text,tick);
   button.onclick=()=>{select.value=option.value;select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));sync();close(true);};
   options.push(button);menu.append(button);
  }
  if(menu.matches(':popover-open')){position();options.find(option=>option.dataset.optionValue===focused&&!option.disabled)?.focus();}
 }
 function open(){
  sync();if(trigger.disabled)return;
  if(!menu.matches(':popover-open'))menu.showPopover();position();
  (options.find(option=>option.getAttribute('aria-selected')==='true'&&!option.disabled)||options.find(option=>!option.disabled))?.focus();
 }
 trigger.onclick=()=>menu.matches(':popover-open')?close():open();
 trigger.onkeydown=event=>{if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();open();const enabled=options.filter(option=>!option.disabled);if(event.key==='Home')enabled[0]?.focus();if(event.key==='End')enabled.at(-1)?.focus();}};
 menu.addEventListener('keydown',event=>{
  event.stopPropagation();const enabled=options.filter(option=>!option.disabled),index=enabled.indexOf(document.activeElement);
  if(event.key==='Escape'){event.preventDefault();close(true);}
  else if(event.key==='Tab')close();
  else if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){
   event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?enabled.length-1:(index+(event.key==='ArrowDown'?1:-1)+enabled.length)%enabled.length;enabled[next]?.focus();
  }else if(event.key.length===1&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&event.key!==' '){
   event.preventDefault();clearTimeout(searchTimer);search+=event.key.toLowerCase();enabled.find(option=>option.textContent.toLowerCase().startsWith(search))?.focus();searchTimer=setTimeout(()=>search='',700);
  }
 });
 menu.addEventListener('toggle',()=>trigger.setAttribute('aria-expanded',String(menu.matches(':popover-open'))));
 menu.addEventListener('focusout',event=>{if(event.relatedTarget&&!menu.contains(event.relatedTarget)&&event.relatedTarget!==trigger)close();});
 select.addEventListener('change',sync);
 select.addEventListener('invalid',event=>{event.preventDefault();trigger.focus();open();});
 select.form?.addEventListener('reset',()=>queueMicrotask(sync),{signal});
 ownerDialog?.addEventListener('close',()=>close(),{signal});
 const observer=new MutationObserver(sync);observer.observe(select,{childList:true,subtree:true,attributes:true});
 window.addEventListener('resize',()=>{if(menu.matches(':popover-open'))position();},{signal});
 ownerDialog?.addEventListener('scroll',()=>close(),{passive:true,signal});
 sync();return {sync,menu,focus:()=>trigger.focus(),destroy:()=>{close();events.abort();observer.disconnect();clearTimeout(searchTimer);trigger.remove();menu.remove();select.hidden=false;}};
}
