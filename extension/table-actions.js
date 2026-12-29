// Table actions use rendered cell text, never model-supplied HTML.
export function tableActions(table){
 const bar=document.createElement('div');bar.className='tutor-table-actions tutor-chart-header';
 const trigger=document.createElement('button');trigger.type='button';trigger.className='tutor-chart-menu-trigger';const dots=document.createElementNS('http://www.w3.org/2000/svg','svg');for(const [key,value] of Object.entries({width:28,height:28,viewBox:'0 0 28 28','aria-hidden':'true',fill:'currentColor'}))dots.setAttribute(key,value);for(const cx of [5,14,23]){const dot=document.createElementNS(dots.namespaceURI,'circle');dot.setAttribute('cx',cx);dot.setAttribute('cy',14);dot.setAttribute('r',2.5);dots.append(dot);}trigger.append(dots);trigger.setAttribute('aria-label','Table options');trigger.setAttribute('aria-haspopup','menu');trigger.setAttribute('aria-expanded','false');
 const menu=document.createElement('div');menu.className='tutor-chart-menu';menu.setAttribute('popover','auto');menu.setAttribute('role','menu');
 const status=document.createElement('span');status.className='tutor-table-status';status.setAttribute('role','status');
 bar.append(status,trigger,menu);
 const buttons=['Copy table','Download as CSV'].map((label,index)=>{
  const button=document.createElement('button');button.type='button';button.setAttribute('role','menuitem');
  const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
  for(const [key,value] of Object.entries({width:20,height:20,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.6,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))icon.setAttribute(key,value);
  const path=document.createElementNS(icon.namespaceURI,'path');path.setAttribute('d',index?'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5':'M8 8V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-3M5 8h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z');icon.append(path);
  const text=document.createElement('span');text.textContent=label;button.append(icon,text);menu.append(button);return button;
 });
 const close=()=>{if(menu.matches(':popover-open'))menu.hidePopover();};
 trigger.onclick=()=>{
  if(menu.matches(':popover-open')){close();return;}
  menu.showPopover();const rect=trigger.getBoundingClientRect(),box=menu.getBoundingClientRect();menu.style.left=`${Math.max(8,Math.min(rect.right-box.width,innerWidth-box.width-8))}px`;menu.style.top=`${rect.bottom+6+box.height>innerHeight-8?Math.max(8,rect.top-box.height-6):rect.bottom+6}px`;buttons[0].focus();
 };
 menu.addEventListener('toggle',()=>trigger.setAttribute('aria-expanded',String(menu.matches(':popover-open'))));
 menu.addEventListener('keydown',event=>{
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();trigger.focus();}
  else if(event.key==='Tab')close();
  else if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();buttons[event.key==='Home'?0:event.key==='End'?1:(buttons.indexOf(document.activeElement)+1)%2].focus();}
 });
 menu.addEventListener('focusout',event=>{if(event.relatedTarget&&!menu.contains(event.relatedTarget)&&event.relatedTarget!==trigger)close();});
 const rows=()=>Array.from(table.rows,row=>Array.from(row.cells,cell=>cell.textContent));
 buttons[0].onclick=async()=>{
  close();status.textContent='';
  try{
   const text=rows().map(row=>row.map(cell=>cell.replace(/[\t\r\n]+/g,' ')).join('\t')).join('\n');
   if(navigator.clipboard?.write&&typeof ClipboardItem!=='undefined'){
    const clean=table.cloneNode(true);clean.querySelectorAll('.tutor-colour-swatch').forEach(node=>node.remove());
    await navigator.clipboard.write([new ClipboardItem({'text/plain':new Blob([text],{type:'text/plain'}),'text/html':new Blob([clean.outerHTML],{type:'text/html'})})]);
   }else await navigator.clipboard.writeText(text);
   status.textContent='';
  }catch{status.textContent='Could not copy the table. Try Download as CSV.';}
  trigger.focus();
 };
 buttons[1].onclick=()=>{
  close();status.textContent='';
  const csv=rows().map(row=>row.map(cell=>'"'+cell.replace(/"/g,'""')+'"').join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download='table.csv';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);trigger.focus();
 };
 return bar;
}
