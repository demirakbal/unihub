export const ORIGIN='https://brightspace.rug.nl';
export function safeLink(value,base=ORIGIN){
  if(typeof value!=='string'||!value.trim())return null;
  try{const u=new URL(value,base);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
export function courseFile(url,key){
  try{const u=new URL(url);return u.origin===ORIGIN&&!u.username&&!u.password&&(!u.search||u.search==='?isCourseFile=true')&&!u.hash&&new RegExp(`^/content/enforced/${key}[-/]`).test(u.pathname)&&!/%2e|%2f|%5c/i.test(u.pathname);}catch{return false;}
}
export function htmlContent(html,base){
  // Never attach fetched markup to the live document. Only plain text and safe links survive.
  const template=document.createElement('template');template.innerHTML=html;
  const doc=template.content;
  doc.querySelectorAll('script,style,noscript,form,nav,iframe,object,embed,svg').forEach(e=>e.remove());
  doc.querySelectorAll('img').forEach(e=>e.replaceWith(e.getAttribute('alt')||''));
  const links=[...doc.querySelectorAll('a[href]')].map(a=>({title:(a.textContent||'Linked material').trim(),url:safeLink(a.getAttribute('href'),base)})).filter(a=>a.url);
  doc.querySelectorAll('br').forEach(e=>e.replaceWith('\n'));
  doc.querySelectorAll('p,div,li,h1,h2,h3,h4,tr,section').forEach(e=>e.append('\n'));
  return {text:(doc.textContent||'').replace(/[ \t]+/g,' ').replace(/\n\s*\n\s*\n/g,'\n\n').trim(),links};
}
export function richContent(description,base){
  if(typeof description?.Html==='string'&&description.Html)return htmlContent(description.Html,base);
  return {text:typeof description?.Text==='string'?description.Text.trim():'',links:[]};
}
export function catalogue(data,key){
  if(!Array.isArray(data?.Modules))throw Error('Brightspace did not return a supported course structure.');
  const result=[],seen=new Set();
  function visit(module,parents,depth){
    if(depth>30||result.length>3000)throw Error('This course structure is too large to inspect in one session.');
    const mid=String(module.ModuleId);if(!/^[1-9][0-9]{0,17}$/.test(mid))throw Error('Invalid module in course structure.');
    if(seen.has('module:'+mid))return;seen.add('module:'+mid);
    if(module.IsHidden||module.IsLocked)return;
    const title=String(module.Title||'Untitled module').slice(0,500),path=[...parents,title];
    // Empty container descriptions are already known from the listing; keep their children.
    const hasDescription=Object.prototype.hasOwnProperty.call(module,'Description');
    const description=hasDescription?richContent(module.Description,ORIGIN):null;
    if(description&&(description.text||description.links.length))result.push({sourceKey:'module:'+mid,id:mid,kind:'module',title,links:description.links,path:parents.join(' / '),url:`${ORIGIN}/d2l/le/lessons/${key}/units/${mid}`});
    for(const topic of module.Topics||[]){
      if(result.length>=3000)throw Error('This course structure exceeds 3,000 entries. Nothing was saved.');
      const tid=String(topic.TopicId);if(!/^[1-9][0-9]{0,17}$/.test(tid))throw Error('Invalid topic in course structure.');
      if(seen.has('topic:'+tid)||topic.IsHidden||topic.IsLocked||topic.IsBroken===true)continue;seen.add('topic:'+tid);
      result.push({sourceKey:'topic:'+tid,id:tid,kind:'topic',title:String(topic.Title||'Untitled topic').slice(0,500),path:path.join(' / '),url:`${ORIGIN}/d2l/le/lessons/${key}/topics/${tid}`,fileUrl:safeLink(topic.Url),links:richContent(topic.Description,ORIGIN).links,broken:topic.IsBroken===true});
    }
    for(const child of module.Modules||[])visit(child,path,depth+1);
  }
  for(const module of data.Modules)visit(module,[],0);
  return result;
}
export function category(item){
  if(item.kind==='module'||item.kind==='overview')return 'Page text';
  if(/book|reading|literature|textbook|reader|\.epub/i.test(item.title+' '+(item.fileUrl||'')))return 'Books & readings';
  if(/slide|lecture|\.pptx?($|\?)/i.test(item.title+' '+(item.fileUrl||'')))return 'Slides & lectures';
  if(/\.html?($|\?)/i.test(item.fileUrl||''))return 'Page text';
  return 'Other materials';
}
