const $=id=>document.getElementById(id);
$('open-hub').addEventListener('click',()=>chrome.tabs.create({url:chrome.runtime.getURL('hub.html')}));
$('browse-materials').addEventListener('click',async()=>{
  try{await chrome.tabs.create({url:chrome.runtime.getURL('hub.html#materials')});}
  catch(error){$('browse-status').textContent=error.message;}
});
