const make=(tag,text,className)=>{const node=document.createElement(tag);node.textContent=text;if(className)node.className=className;return node;};
const dateKey=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
const parse=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)?new Date(value+'T12:00:00'):null;
export function customDatePicker(input){
 const trigger=make('button','','hub-select-trigger hub-date-trigger');trigger.type='button';
 const value=make('span',''),icon=make('span','','hub-date-icon');icon.setAttribute('aria-hidden','true');icon.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 11h18"/></svg>';trigger.append(value,icon);
 const popup=make('div','','hub-date-picker');popup.id=input.id+'-picker';popup.setAttribute('popover','auto');popup.setAttribute('role','dialog');popup.setAttribute('aria-label','Choose event date');
 trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-controls',popup.id);input.hidden=true;input.after(trigger,popup);
 let month=new Date(),monthView=false;
 function button(text,label,action,className){const element=make('button',text,className);element.type='button';if(label)element.setAttribute('aria-label',label);element.onclick=action;return element;}
 function sync(){const selected=parse(input.value);value.textContent=selected?selected.toLocaleDateString('en-GB'):'Choose a date';trigger.setAttribute('aria-label',`Date: ${value.textContent}`);trigger.disabled=input.disabled;}
 function close(focus=false){if(popup.matches(':popover-open'))popup.hidePopover();if(focus)trigger.focus();}
 function choose(date){input.value=date?dateKey(date):'';input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));sync();close(true);}
 function position(){
  const rect=trigger.getBoundingClientRect(),width=Math.min(310,innerWidth-16);popup.style.width=`${width}px`;popup.style.left=`${Math.max(8,Math.min(rect.left,innerWidth-width-8))}px`;
  const height=popup.getBoundingClientRect().height;popup.style.top=`${rect.bottom+height+6>innerHeight-8?Math.max(8,rect.top-height-6):rect.bottom+6}px`;
 }
 function moveMonth(delta){month=new Date(month.getFullYear(),month.getMonth()+delta,1,12);render();position();}
 function render(focusDate){
  popup.replaceChildren();
  const heading=make('div','','hub-date-heading'),title=button(monthView?String(month.getFullYear()):month.toLocaleDateString('en-GB',{month:'long',year:'numeric'}),'Choose month',()=>{monthView=!monthView;render();position();popup.querySelector('.hub-date-month-title').focus();},'hub-date-month-title');title.setAttribute('aria-live','polite');
  heading.append(title,button('‹',monthView?'Previous year':'Previous month',()=>moveMonth(monthView?-12:-1)),button('›',monthView?'Next year':'Next month',()=>moveMonth(monthView?12:1)));popup.append(heading);
  if(monthView){
   const months=make('div','','hub-date-months');
   for(let index=0;index<12;index++){
    const name=new Date(2026,index,1).toLocaleDateString('en-GB',{month:'short'});
    months.append(button(name,null,()=>{month=new Date(month.getFullYear(),index,1,12);monthView=false;render();position();popup.querySelector('[data-date]')?.focus();}));
   }popup.append(months);
  }else{
   const weekdays=make('div','','hub-date-weekdays');for(const day of ['M','T','W','T','F','S','S'])weekdays.append(make('span',day));popup.append(weekdays);
   const grid=make('div','','hub-date-days');grid.setAttribute('role','group');grid.setAttribute('aria-label',month.toLocaleDateString('en-GB',{month:'long',year:'numeric'}));
   const first=new Date(month.getFullYear(),month.getMonth(),1,12),start=new Date(first);start.setDate(1-(first.getDay()+6)%7);
   const today=dateKey(new Date()),selected=input.value;
   for(let index=0;index<42;index++){
    const date=new Date(start);date.setDate(start.getDate()+index);const key=dateKey(date);
    const day=button(String(date.getDate()),date.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'}),()=>choose(date),'hub-date-day');day.dataset.date=key;day.dataset.outside=String(date.getMonth()!==month.getMonth());day.setAttribute('aria-pressed',String(key===selected));if(key===today)day.setAttribute('aria-current','date');
    day.tabIndex=key===(focusDate||selected||today)?0:-1;
    day.onkeydown=event=>{
     let next=new Date(date),handled=true;
     if(event.key==='ArrowLeft')next.setDate(next.getDate()-1);
     else if(event.key==='ArrowRight')next.setDate(next.getDate()+1);
     else if(event.key==='ArrowUp')next.setDate(next.getDate()-7);
     else if(event.key==='ArrowDown')next.setDate(next.getDate()+7);
     else if(event.key==='Home')next.setDate(next.getDate()-(next.getDay()+6)%7);
     else if(event.key==='End')next.setDate(next.getDate()+6-(next.getDay()+6)%7);
     else if(event.key==='PageUp'||event.key==='PageDown'){next.setDate(1);next.setMonth(next.getMonth()+(event.key==='PageUp'?-1:1)*(event.shiftKey?12:1));}
     else handled=false;
     if(handled){event.preventDefault();month=new Date(next.getFullYear(),next.getMonth(),1,12);render(dateKey(next));popup.querySelector(`[data-date="${dateKey(next)}"]`)?.focus();}
    };grid.append(day);
   }
   if(!grid.querySelector('[tabindex="0"]'))grid.querySelector('[data-outside="false"]').tabIndex=0;
   popup.append(grid);
  }
  const footer=make('div','','hub-date-footer');footer.append(button('Clear',null,()=>choose(null)),button('Today',null,()=>choose(new Date())));popup.append(footer);
 }
 function open(){sync();month=parse(input.value)||new Date();month=new Date(month.getFullYear(),month.getMonth(),1,12);monthView=false;render();popup.showPopover();position();popup.querySelector('.hub-date-day[tabindex="0"]')?.focus();}
 trigger.onclick=()=>popup.matches(':popover-open')?close():open();
 trigger.onkeydown=event=>{if(event.key==='ArrowDown'){event.preventDefault();open();}};
 popup.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Escape'){event.preventDefault();close(true);}});
 popup.addEventListener('toggle',()=>trigger.setAttribute('aria-expanded',String(popup.matches(':popover-open'))));
 popup.addEventListener('focusout',event=>{if(event.relatedTarget&&!popup.contains(event.relatedTarget)&&event.relatedTarget!==trigger)close();});
 input.addEventListener('change',sync);input.addEventListener('invalid',event=>{event.preventDefault();open();});input.form?.addEventListener('reset',()=>queueMicrotask(sync));input.closest('dialog')?.addEventListener('close',()=>close());input.closest('dialog')?.addEventListener('scroll',()=>close(),{passive:true});window.addEventListener('resize',()=>{if(popup.matches(':popover-open'))position();});
 sync();return {sync};
}
