// Runs in the head so a saved local choice is applied before the page renders.
(()=>{
 const key='uniHubThemeV1';
 let theme='light',revision=0;
 const apply=value=>{
  theme=value==='dark'?'dark':'light';
  document.documentElement.dataset.theme=theme;
  const valueLabel=document.getElementById('theme-choice-value');if(valueLabel)valueLabel.textContent=theme==='dark'?'Dark':'Light';
  for(const option of document.querySelectorAll('#theme-choice-menu [role="option"]'))option.setAttribute('aria-selected',String(option.dataset.themeValue===theme));
 };
 try{apply(localStorage.getItem(key));}catch{apply('light');}
 const initialRevision=revision;
 const initialTheme=chrome.storage.local.get(key).then(saved=>{
  if(revision!==initialRevision)return;
  if(saved[key]==='light'||saved[key]==='dark'){
   apply(saved[key]);try{localStorage.setItem(key,theme);}catch{}
  }
 }).catch(()=>{});
 window.uniHubStartup?.track('theme',initialTheme);
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=='local'||!changes[key])return;
  revision++;apply(changes[key].newValue);
  try{localStorage.setItem(key,theme);}catch{}
 });
 window.addEventListener('storage',event=>{if(event.key===key){revision++;apply(event.newValue);}});
 document.addEventListener('DOMContentLoaded',()=>{
  const picker=document.getElementById('theme-choice'),menu=document.getElementById('theme-choice-menu');if(!picker||!menu)return;
  const options=[...menu.querySelectorAll('[role="option"]')];apply(theme);
  const position=()=>{
   const rect=picker.getBoundingClientRect();menu.style.width=`${rect.width}px`;menu.style.left=`${rect.left}px`;
   const height=menu.getBoundingClientRect().height;
   menu.style.top=`${rect.bottom+6+height>innerHeight-8?Math.max(8,rect.top-height-6):rect.bottom+6}px`;
  };
  const open=()=>{if(!menu.matches(':popover-open'))menu.showPopover();position();options.find(option=>option.dataset.themeValue===theme)?.focus();};
  const close=focus=>{if(menu.matches(':popover-open'))menu.hidePopover();if(focus)picker.focus();};
  picker.onclick=()=>{if(menu.matches(':popover-open'))close(false);else open();};
  picker.onkeydown=event=>{if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();open();if(event.key==='Home')options[0].focus();if(event.key==='End')options.at(-1).focus();}};
  menu.addEventListener('toggle',()=>picker.setAttribute('aria-expanded',String(menu.matches(':popover-open'))));
  menu.addEventListener('keydown',event=>{
   event.stopPropagation();const index=options.indexOf(document.activeElement);
   if(event.key==='Escape'){event.preventDefault();close(true);}
   else if(event.key==='Tab')close(false);
   else if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){
    event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?options.length-1:(index+(event.key==='ArrowDown'?1:-1)+options.length)%options.length;options[next].focus();
   }
  });
  for(const option of options)option.onclick=async()=>{
   revision++;apply(option.dataset.themeValue);close(true);
   try{
    localStorage.setItem(key,theme);await chrome.storage.local.set({[key]:theme});
    document.getElementById('theme-status').textContent='';
   }catch{document.getElementById('theme-status').textContent='Theme applied here, but could not be saved. Please try again.';}
  };
  menu.addEventListener('focusout',event=>{if(event.relatedTarget&&!menu.contains(event.relatedTarget)&&event.relatedTarget!==picker)close(false);});
  document.getElementById('tutor-settings-dialog')?.addEventListener('close',()=>close(false));
  window.addEventListener('resize',()=>{if(menu.matches(':popover-open'))position();});
 });
})();
