// Widen conversations while retaining side padding equal to the composer's bottom gap.
const layout=document.querySelector('.chat-layout');
const history=layout?.querySelector('.chat-history');
if(layout&&history){
 const storageKey='uniHubTutorSidebarExtraV1',desktop=matchMedia('(min-width:901px)');
 let preferredExtra=0,appliedExtra=0,drag=null;
 try{const value=Number(localStorage.getItem(storageKey));if(Number.isFinite(value))preferredExtra=Math.max(0,value);}catch{}
 const measure=document.createElement('span');measure.className='chat-sidebar-padding-measure';measure.setAttribute('aria-hidden','true');
 const handle=document.createElement('div');handle.className='chat-sidebar-resizer';handle.tabIndex=0;
 handle.setAttribute('role','separator');handle.setAttribute('aria-orientation','vertical');handle.setAttribute('aria-label','Resize conversation sidebar');
 history.id='tutor-chat-history';handle.setAttribute('aria-controls',history.id+' tutor-answer');
 handle.title='Drag to resize conversations. Arrow keys resize; Home or double-click resets.';
 layout.append(measure,handle);
 function bounds(){
  const minimum=parseFloat(getComputedStyle(layout).getPropertyValue('--chat-sidebar-min'))||225;
  const padding=measure.getBoundingClientRect().width;
  const form=layout.querySelector('#tutor-form'),status=layout.querySelector('#tutor-status');
  const bottom=(form?parseFloat(getComputedStyle(form).paddingBottom)||0:0)+(status?.getBoundingClientRect().height||0);
  const floor=Math.min(padding,bottom);
  return {minimum,floor,extra:Math.max(0,Math.min((padding-floor)*2,layout.clientWidth-minimum-1))};
 }
 function sync(){
  if(!desktop.matches||!layout.clientWidth){
   appliedExtra=0;layout.style.setProperty('--chat-sidebar-extra','0px');layout.style.setProperty('--chat-sidebar-padding-used','0px');return;
  }
  const {minimum,extra,floor}=bounds();appliedExtra=Math.min(preferredExtra,extra);
  layout.style.setProperty('--chat-sidebar-padding-floor',floor+'px');
  layout.style.setProperty('--chat-sidebar-extra',appliedExtra+'px');
  layout.style.setProperty('--chat-sidebar-padding-used',appliedExtra/2+'px');
  handle.setAttribute('aria-valuemin',String(Math.round(minimum)));
  handle.setAttribute('aria-valuemax',String(Math.round(minimum+extra)));
  handle.setAttribute('aria-valuenow',String(Math.round(minimum+appliedExtra)));
  handle.setAttribute('aria-valuetext',Math.round(minimum+appliedExtra)+' pixels');
 }
 function resize(extra){preferredExtra=Math.max(0,Math.min(extra,bounds().extra));sync();}
 function save(){try{localStorage.setItem(storageKey,String(preferredExtra));}catch{}}
 function finish(event){
  if(!drag||event.pointerId!==drag.id)return;
  if(event.type==='pointercancel')resize(drag.extra);
  drag=null;layout.classList.remove('chat-sidebar-dragging');save();
 }
 handle.addEventListener('pointerdown',event=>{
  if(event.button!==0||!desktop.matches)return;
  event.preventDefault();handle.focus();drag={id:event.pointerId,x:event.clientX,extra:appliedExtra};
  handle.setPointerCapture(event.pointerId);layout.classList.add('chat-sidebar-dragging');
 });
 handle.addEventListener('pointermove',event=>{if(drag&&event.pointerId===drag.id)resize(drag.extra+event.clientX-drag.x);});
 for(const name of ['pointerup','pointercancel','lostpointercapture'])handle.addEventListener(name,finish);
 handle.addEventListener('dblclick',()=>{resize(0);save();});
 handle.addEventListener('keydown',event=>{
  const amount=event.shiftKey?32:8;
  if(event.key==='ArrowLeft')resize(appliedExtra-amount);
  else if(event.key==='ArrowRight')resize(appliedExtra+amount);
  else if(event.key==='Home')resize(0);
  else if(event.key==='End')resize(bounds().extra);
  else return;
  event.preventDefault();save();
 });
 const observer=new ResizeObserver(sync);observer.observe(layout);observer.observe(measure);
 const status=layout.querySelector('#tutor-status');if(status)observer.observe(status);
 desktop.addEventListener('change',sync);sync();
}
