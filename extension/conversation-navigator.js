const bookmarkIcon='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v16l-6-4-6 4Z"/></svg>';
function textOf(element){
 // Use the already-rendered answer so Markdown syntax never leaks into previews.
 const copy=element.cloneNode(true);
 for(const control of copy.querySelectorAll('.message-toolbar,button,svg,.sr-only,[hidden]'))control.remove();
 const walker=document.createTreeWalker(copy,NodeFilter.SHOW_TEXT),parts=[];
 while(walker.nextNode())parts.push(walker.currentNode.nodeValue);
 return parts.join(' ').replace(/\s+/g,' ').trim();
}

export function createConversationNavigator(log){
 const main=log.parentElement,rail=document.createElement('nav');rail.className='tutor-turn-navigator';rail.setAttribute('aria-label','Conversation positions');rail.hidden=true;
 const wheel=document.createElement('div');wheel.className='tutor-turn-wheel';rail.append(wheel);
 const preview=document.createElement('div');preview.className='tutor-turn-preview';preview.setAttribute('popover','manual');preview.setAttribute('role','group');preview.setAttribute('aria-label','Conversation position preview');
 const header=document.createElement('div');header.className='tutor-turn-preview-heading';
 const title=document.createElement('button');title.type='button';title.className='tutor-turn-preview-title';
 const bookmark=document.createElement('button');bookmark.type='button';bookmark.className='tutor-turn-bookmark';bookmark.innerHTML=bookmarkIcon;
 const excerpt=document.createElement('p');excerpt.className='tutor-turn-preview-excerpt';
 const status=document.createElement('span');status.className='sr-only';status.setAttribute('role','status');
 header.append(title,bookmark);preview.append(header,excerpt,status);main.append(rail,preview);
 let turns=[],buttons=[],saved=new Set(),chatId=null,saveBookmark=null,selected=-1,closeTimer,scrollFrame;
 const reduced=()=>matchMedia('(prefers-reduced-motion:reduce)').matches;
 function isOpen(){return preview.matches(':popover-open');}
 function close(){clearTimeout(closeTimer);if(isOpen())preview.hidePopover();selected=-1;animateLines(-1);}
 function scheduleClose(){clearTimeout(closeTimer);closeTimer=setTimeout(()=>{const keyboardFocus=preview.contains(document.activeElement)&&document.activeElement.matches(':focus-visible');if(!preview.matches(':hover')&&!rail.matches(':hover')&&!keyboardFocus)close();},140);}
 function animateLines(index){
  buttons.forEach((button,i)=>button.style.setProperty('--turn-near',index<0?0:Math.max(0,1-Math.abs(i-index)/3)));
 }
 function updateSaved(){
  buttons.forEach((button,index)=>{const marked=saved.has(turns[index].id);button.dataset.saved=String(marked);button.setAttribute('aria-label',`Go to exchange ${index+1}${marked?', saved position':''}: ${turns[index].question.slice(0,100)}`);});
  if(selected>=0){const marked=saved.has(turns[selected].id);bookmark.setAttribute('aria-pressed',String(marked));bookmark.setAttribute('aria-label',marked?'Remove saved position':'Save this position');bookmark.title=marked?'Remove saved position':'Save this position';}
 }
 function positionPreview(){
  const button=buttons[selected];if(!button||!isOpen())return;
  const target=button.getBoundingClientRect(),box=preview.getBoundingClientRect();
  preview.style.left=Math.max(8,Math.min(target.left+48,innerWidth-box.width-12))+'px';
  preview.style.top=Math.max(8,Math.min(target.top+target.height/2-box.height/2,innerHeight-box.height-12))+'px';
 }
 function show(index){
  if(!turns[index])return;clearTimeout(closeTimer);selected=index;animateLines(index);
  title.textContent=turns[index].question||'Attached message';title.title=turns[index].question||'Go to attached message';
  excerpt.textContent=turns[index].response||'No response yet.';status.textContent='';updateSaved();
  if(!isOpen())preview.showPopover();positionPreview();
 }
 function jump(index){
  const turn=turns[index];if(!turn)return;
  const element=turn.elements.find(element=>element.isConnected);if(element){const top=element.getBoundingClientRect().top-log.getBoundingClientRect().top+log.scrollTop-20;log.scrollTo({top:Math.max(0,top),behavior:reduced()?'instant':'smooth'});}
 }
 title.addEventListener('click',()=>jump(selected));
 bookmark.addEventListener('click',async()=>{
  const turn=turns[selected],currentChat=chatId,save=saveBookmark;if(!turn||!save)return;
  bookmark.disabled=true;const next=!saved.has(turn.id);
  try{
   const actual=await save(turn.id,next);
   if(currentChat!==chatId)return;
   if(actual)saved.add(turn.id);else saved.delete(turn.id);
   updateSaved();status.textContent=actual?'Position saved.':'Saved position removed.';
  }catch(error){if(currentChat===chatId)status.textContent=error.message||'Position could not be saved.';}
  finally{bookmark.disabled=false;}
 });
 preview.addEventListener('pointerenter',()=>clearTimeout(closeTimer));preview.addEventListener('pointerleave',scheduleClose);
 preview.addEventListener('focusout',scheduleClose);rail.addEventListener('pointerleave',()=>{animateLines(-1);scheduleClose();});
 for(const element of [rail,preview])element.addEventListener('keydown',event=>{if(event.key==='Escape'&&isOpen()){event.preventDefault();event.stopPropagation();const button=buttons[selected];close();button?.focus({preventScroll:true});}});
 wheel.addEventListener('wheel',event=>event.stopPropagation(),{passive:true});
 function updateActive(){
  const target=log.getBoundingClientRect().top+Math.min(100,log.clientHeight*.25);let active=0;
  turns.forEach((turn,index)=>{if(turn.elements[0]?.getBoundingClientRect().top<=target)active=index;});
  buttons.forEach((button,index)=>{if(index===active)button.setAttribute('aria-current','location');else button.removeAttribute('aria-current');});
  if(!rail.matches(':hover')&&!rail.contains(document.activeElement)){
   const button=buttons[active];if(button){const top=button.offsetTop-wheel.clientHeight/2+button.offsetHeight/2;wheel.scrollTop=top;}
  }
 }
 function wheelDepth(){
  const box=wheel.getBoundingClientRect(),half=Math.max(1,box.height/2);
  buttons.forEach(button=>{const y=button.getBoundingClientRect().top+button.offsetHeight/2-box.top;const edge=Math.min(1,Math.abs(y-half)/half);button.style.setProperty('--turn-edge',edge);});
  if(isOpen())positionPreview();
 }
 wheel.addEventListener('scroll',wheelDepth,{passive:true});
 log.addEventListener('scroll',()=>{cancelAnimationFrame(scrollFrame);scrollFrame=requestAnimationFrame(updateActive);},{passive:true});
 function geometry(){
  const height=Math.min(Math.max(0,log.clientHeight-40),turns.length*13+24);
  rail.style.height=height+'px';rail.style.top=log.offsetTop+(log.clientHeight-height)/2+'px';
  if(isOpen())positionPreview();wheelDepth();
 }
 const observer=new ResizeObserver(geometry);observer.observe(log);window.addEventListener('resize',geometry);
 return {render({chatId:nextChat,messages,bookmarks=[],onBookmark}){
  const changed=nextChat!==chatId;close();chatId=nextChat;saveBookmark=onBookmark;saved=new Set(bookmarks);turns=[];buttons=[];wheel.replaceChildren();
  const articles=new Map([...log.querySelectorAll('.chat-message[data-message-id]')].map(element=>[element.dataset.messageId,element]));
  let turn=null;
  for(const message of messages){
   const element=articles.get(message.id);if(!element)continue;
   if(message.role==='user'){turn={id:message.id,question:textOf(element)||'Attached message',response:'',elements:[element]};turns.push(turn);}
   else if(turn){turn.elements.push(element);if(message.role==='assistant')turn.response+=(turn.response?'\n':'')+textOf(element);}
  }
  rail.hidden=!turns.length||!chatId;
  turns.forEach((turn,index)=>{
   const button=document.createElement('button');button.type='button';button.className='tutor-turn-tick';button.dataset.saved=String(saved.has(turn.id));
   const line=document.createElement('span');line.setAttribute('aria-hidden','true');button.append(line);buttons.push(button);wheel.append(button);
   button.addEventListener('pointerenter',()=>show(index));button.addEventListener('focus',()=>{if(button.matches(':focus-visible'))show(index);});
   button.addEventListener('blur',scheduleClose);button.addEventListener('click',()=>{show(index);jump(index);});
   button.addEventListener('keydown',event=>{
    let next=index;if(event.key==='ArrowUp')next=Math.max(0,index-1);else if(event.key==='ArrowDown')next=Math.min(buttons.length-1,index+1);else if(event.key==='Home')next=0;else if(event.key==='End')next=buttons.length-1;else return;
    event.preventDefault();buttons[next].focus({preventScroll:true});buttons[next].scrollIntoView({block:'nearest'});show(next);
   });
  });
  updateSaved();requestAnimationFrame(()=>{geometry();updateActive();if(changed)wheel.scrollTop=wheel.scrollHeight;wheelDepth();});
 }};
}
