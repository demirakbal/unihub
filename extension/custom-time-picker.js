const make=(tag,text,className)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n;};
const pad=value=>String(value).padStart(2,'0');
const parse=value=>{const m=value.trim().match(/^(\d{1,2}):([0-5]\d)$/);return m&&Number(m[1])<24?[Number(m[1]),Number(m[2])]:null;};
export function customTimePicker(input,label){
 // Retain the same field and HH:MM values used by calendar storage and validation.
 input.type='text';input.inputMode='numeric';input.maxLength=5;input.placeholder='HH:MM';input.autocomplete='off';input.removeAttribute('step');input.setAttribute('aria-label',label+' (24-hour time)');
 const wrap=make('span',undefined,'hub-time-field');input.before(wrap);wrap.append(input);
 const toggle=make('button',undefined,'hub-time-toggle');toggle.type='button';toggle.setAttribute('aria-label','Choose '+label.toLowerCase());toggle.innerHTML='<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';wrap.append(toggle);
 const popup=make('div',undefined,'hub-time-picker');popup.id=input.id+'-picker';popup.setAttribute('popover','auto');popup.setAttribute('role','dialog');popup.setAttribute('aria-label','Choose '+label.toLowerCase());
 (input.closest('dialog')||document.body).append(popup);toggle.setAttribute('aria-haspopup','dialog');toggle.setAttribute('aria-controls',popup.id);toggle.setAttribute('aria-expanded','false');
 let draft=[0,0];
 const close=(focus=false)=>{if(popup.matches(':popover-open'))popup.hidePopover();if(focus)toggle.focus();};
 function set(value){input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));close(true);}
 function position(){const r=wrap.getBoundingClientRect(),width=Math.min(Math.max(r.width,200),innerWidth-16);popup.style.width=width+'px';popup.style.left=Math.max(8,Math.min(r.left,innerWidth-width-8))+'px';const h=popup.getBoundingClientRect().height;popup.style.top=(r.bottom+h+6>innerHeight-8?Math.max(8,r.top-h-6):r.bottom+6)+'px';}
 function render(){
  popup.replaceChildren();const title=make('div',label,'hub-time-title'),columns=make('div',undefined,'hub-time-columns');popup.append(title,columns);
  for(const [part,count] of [24,60].entries()){
   const column=make('div',undefined,'hub-time-column'),heading=make('span',part?'Minute':'Hour','hub-time-column-label'),list=make('div',undefined,'hub-time-options');list.setAttribute('role','group');list.setAttribute('aria-label',part?'Minute':'Hour');column.append(heading,list);columns.append(column);
   for(let i=0;i<count;i++){
    const button=make('button',pad(i));button.type='button';button.dataset.part=String(part);button.dataset.value=String(i);button.setAttribute('aria-label',`${part?'Minute':'Hour'} ${pad(i)}`);button.setAttribute('aria-pressed',String(draft[part]===i));button.tabIndex=draft[part]===i?0:-1;
    button.onclick=()=>{draft[part]=i;for(const other of list.children){const active=other===button;other.setAttribute('aria-pressed',String(active));other.tabIndex=active?0:-1;}button.focus();};
    button.onkeydown=event=>{
     let next;if(event.key==='ArrowDown')next=(i+1)%count;else if(event.key==='ArrowUp')next=(i+count-1)%count;else if(event.key==='Home')next=0;else if(event.key==='End')next=count-1;
     if(next!==undefined){event.preventDefault();list.children[next].click();list.children[next].scrollIntoView({block:'nearest'});}
     else if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();popup.querySelector(`[data-part="${1-part}"][aria-pressed="true"]`)?.focus();}
    };list.append(button);
   }
  }
  const footer=make('div',undefined,'hub-time-footer'),clear=make('button','Clear'),done=make('button','Done');clear.type=done.type='button';clear.onclick=()=>set('');done.onclick=()=>set(draft.map(pad).join(':'));footer.append(clear,done);popup.append(footer);
 }
 function open(){if(input.disabled)return;draft=parse(input.value)||[0,0];render();popup.showPopover();position();for(const selected of popup.querySelectorAll('[aria-pressed="true"]'))selected.scrollIntoView({block:'nearest'});popup.querySelector('[data-part="0"][aria-pressed="true"]').focus();}
 toggle.onclick=()=>popup.matches(':popover-open')?close():open();
 input.addEventListener('keydown',event=>{if(event.key==='ArrowDown'){event.preventDefault();open();}});
 input.addEventListener('blur',()=>{const time=parse(input.value);if(time&&input.value!==time.map(pad).join(':')){input.value=time.map(pad).join(':');input.dispatchEvent(new Event('change',{bubbles:true}));}});
 popup.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Escape'){event.preventDefault();close(true);}});
 popup.addEventListener('toggle',()=>toggle.setAttribute('aria-expanded',String(popup.matches(':popover-open'))));
 popup.addEventListener('focusout',event=>{if(event.relatedTarget&&!popup.contains(event.relatedTarget)&&event.relatedTarget!==toggle)close();});
 input.form?.addEventListener('reset',()=>close());input.closest('dialog')?.addEventListener('close',()=>close());input.closest('dialog')?.addEventListener('scroll',()=>close(),{passive:true});window.addEventListener('resize',()=>{if(popup.matches(':popover-open'))position();});
 new MutationObserver(()=>{toggle.disabled=input.disabled;if(input.disabled)close();}).observe(input,{attributes:true,attributeFilter:['disabled']});toggle.disabled=input.disabled;
}
