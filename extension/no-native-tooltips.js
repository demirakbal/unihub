// Shared by every Uni Hub page. Keep accessible names without native hover bubbles.
(()=>{
 function strip(element){
  if(!(element instanceof Element))return;
  if(element.hasAttribute('title')){
   const label=element.getAttribute('title').trim();
   if(label&&!element.hasAttribute('aria-label')&&!element.hasAttribute('aria-labelledby')&&!element.textContent.trim()&&!element.getAttribute('alt'))element.setAttribute('aria-label',label);
   element.removeAttribute('title');
  }
  if(element.localName==='title'&&element.parentElement?.namespaceURI==='http://www.w3.org/2000/svg'){
   const svg=element.parentElement,label=element.textContent.trim();
   if(label&&!svg.hasAttribute('aria-label')&&!svg.hasAttribute('aria-labelledby'))svg.setAttribute('aria-label',label);
   element.remove();
  }
 }
 function scan(root){strip(root);for(const element of root.querySelectorAll?.('[title],svg title')||[])strip(element);}
 const observer=new MutationObserver(records=>{
  for(const record of records){if(record.type==='attributes')strip(record.target);else for(const node of record.addedNodes)if(node instanceof Element)scan(node);}
 });
 observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['title']});
 scan(document.documentElement);
})();
