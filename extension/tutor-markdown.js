import {tableActions} from './table-actions.js';
// Render model Markdown through DOM nodes only. Raw HTML is always literal text.
function swatch(hex){
 const node=document.createElement('span');node.className='tutor-colour-swatch';
 node.style.backgroundColor=hex;node.title=hex;node.setAttribute('role','img');node.setAttribute('aria-label',`Colour ${hex}`);return node;
}
function plain(parent,text){
 let position=0;
 for(const match of text.matchAll(/(?<![\w#])#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{4}|[\da-f]{3})(?![\w])/gi)){
  parent.append(document.createTextNode(text.slice(position,match.index)+match[0]),swatch(match[0]));position=match.index+match[0].length;
 }
 parent.append(document.createTextNode(text.slice(position)));
}
// Split only actual table delimiters, preserving escaped pipes and code spans.
function cells(line){
 const result=[];let value='',ticks=0,delimiters=0;
 for(let i=0;i<line.length;i++){
  if(line[i]==='\\'&&i+1<line.length){value+=line[i]+line[++i];continue;}
  if(line[i]==='`'){
   let end=i;while(line[end]==='`')end++;const count=end-i;
   if(!ticks)ticks=count;else if(ticks===count)ticks=0;
   value+=line.slice(i,end);i=end-1;continue;
  }
  if(line[i]==='|'&&!ticks){result.push(value.trim());value='';delimiters++;}else value+=line[i];
 }
 result.push(value.trim());
 if(line.trimStart().startsWith('|'))result.shift();
 if(line.trimEnd().endsWith('|')&&result.at(-1)==='')result.pop();
 return delimiters?result:null;
}
function inline(parent,text,depth=0){
 if(depth>8){parent.append(document.createTextNode(text));return;}
 const tokens=/\\([\\`*_{}\[\]()#+.!>~|\-])|(`+)([^\n]*?)\2|\[([^\]\n]+)\]\(([^\s)]+)\)|\*\*\*([^\n]+?)\*\*\*|\*\*([^\n]+?)\*\*|__([^\n]+?)__|\*([^*\n]+?)\*|(?<!\w)_([^_\n]+?)_(?!\w)|~~([^\n]+?)~~/g;
 let position=0;
 for(const match of text.matchAll(tokens)){
  plain(parent,text.slice(position,match.index));position=match.index+match[0].length;
  if(match[1]){parent.append(document.createTextNode(match[1]));continue;}
  let element;
  if(match[2]){element=document.createElement('code');element.textContent=match[3];}
  else if(match[4]){
   let url;try{url=new URL(match[5]);}catch{}
   if(!url||!['https:','http:','mailto:'].includes(url.protocol)){parent.append(document.createTextNode(match[0]));continue;}
   element=document.createElement('a');element.href=url.href;element.target='_blank';element.rel='noopener noreferrer';inline(element,match[4],depth+1);
  }else if(match[6]){element=document.createElement('strong');const em=document.createElement('em');inline(em,match[6],depth+1);element.append(em);}
  else{const value=match[7]||match[8]||match[9]||match[10]||match[11];element=document.createElement(match[7]||match[8]?'strong':match[11]?'del':'em');inline(element,value,depth+1);}
  parent.append(element);
  if(match[2]&&/^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.test(match[3]))parent.append(swatch(match[3]));
 }
 plain(parent,text.slice(position));
}
function writingCard(content){
 const card=document.createElement('section');card.className='tutor-writing-card';card.setAttribute('aria-label','Writing');
 const header=document.createElement('div');header.className='tutor-writing-header';const label=document.createElement('span');label.textContent='Writing';header.append(label);
 const action=(name,path)=>{const button=document.createElement('button');button.type='button';button.setAttribute('aria-label',name);const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');for(const [key,value] of Object.entries({width:20,height:20,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.7,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);const shape=document.createElementNS(svg.namespaceURI,'path');shape.setAttribute('d',path);svg.append(shape);button.append(svg);header.append(button);return button;};
 const copy=action('Copy writing','M8 8V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-3M5 8h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z');
 const expand=action('Expand writing','M14 3h7v7m0-7-8 8M10 21H3v-7m0 7 8-8');
 const body=markdown(content);body.classList.add('tutor-writing-body');const status=document.createElement('p');status.className='tutor-writing-status';status.setAttribute('role','status');card.append(header,body,status);
 copy.onclick=async()=>{try{await navigator.clipboard.writeText(body.innerText);status.textContent='';}catch{status.textContent='Could not copy the writing.';}};
 expand.onclick=()=>{
  const dialog=document.createElement('dialog');dialog.className='tutor-writing-dialog';dialog.setAttribute('aria-label','Expanded writing');
  const close=document.createElement('button');close.type='button';close.className='tutor-writing-close';close.textContent='×';close.setAttribute('aria-label','Close writing');close.onclick=()=>dialog.close();
  dialog.append(close,writingCard(content));dialog.querySelector('[aria-label="Expand writing"]').remove();
  dialog.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();dialog.close();}});
  dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});dialog.addEventListener('close',()=>{dialog.remove();expand.focus();},{once:true});
  (document.getElementById('course-tutor')||document.body).append(dialog);dialog.showModal();close.focus();
 };
 return card;
}
export function markdown(text){
 const root=document.createElement('div');root.className='tutor-markdown';
 const lines=String(text).replace(/\r\n?/g,'\n').split('\n');
 let paragraph=[],list=null;
 const flush=()=>{if(paragraph.length){const p=document.createElement('p');inline(p,paragraph.join('\n'));root.append(p);paragraph=[];}list=null;};
 for(let i=0;i<lines.length;i++){
  const line=lines[i],fence=line.match(/^\s*(`{3,}|~{3,})([^\s]*)\s*$/);
  if(fence){
   flush();const code=[],marker=fence[1][0],length=fence[1].length;
   for(i++;i<lines.length;i++){const closing=lines[i].trim();if(closing.length>=length&&[...closing].every(c=>c===marker))break;code.push(lines[i]);}
   const pre=document.createElement('pre'),element=document.createElement('code');element.textContent=code.join('\n');pre.append(element);root.append(pre);continue;
  }
  if(/^\s*:::writing(?:\{[^\n]*\})?\s*$/.test(line)){
   flush();const content=[];for(i++;i<lines.length;i++){if(/^\s*:::\s*$/.test(lines[i]))break;content.push(lines[i]);}root.append(writingCard(content.join('\n')));continue;
  }
  if(!line.trim()){flush();continue;}
  const headers=cells(line),separators=cells(lines[i+1]||'');
  if(headers?.length&&separators?.length===headers.length&&separators.every(cell=>/^:?-{3,}:?$/.test(cell))){
   flush();const wrap=document.createElement('div'),table=document.createElement('table'),head=document.createElement('thead'),body=document.createElement('tbody');
   wrap.className='tutor-table-scroll';wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label','Response table');
   const row=(values,header=false)=>{
    const tr=document.createElement('tr');headers.forEach((_,index)=>{
     const cell=document.createElement(header?'th':'td');if(header)cell.scope='col';
     const marker=separators[index];cell.style.textAlign=marker.endsWith(':')?(marker.startsWith(':')?'center':'right'):'left';
     inline(cell,values[index]||'');tr.append(cell);
    });return tr;
   };
   head.append(row(headers,true));i++;
   while(i+1<lines.length&&lines[i+1].trim()){
    const values=cells(lines[i+1]);if(!values)break;body.append(row(values));i++;
   }
   table.append(head,body);wrap.append(table);const section=document.createElement('div');section.className='tutor-table';section.append(tableActions(table),wrap);root.append(section);continue;
  }
  if(/^\s*#{1,6}\s*$/.test(line)){flush();continue;}
  const heading=line.match(/^(#{1,6})\s+(.+)$/);
  if(heading){flush();const h=document.createElement('h'+heading[1].length);inline(h,heading[2]);root.append(h);continue;}
  const bullet=line.match(/^\s*(?:([-+*])|(\d+)[.)])\s+(.+)$/);
  if(bullet){
   if(paragraph.length)flush();const tag=bullet[2]?'OL':'UL';
   if(!list||list.tagName!==tag){list=document.createElement(tag);if(bullet[2])list.start=Number(bullet[2]);root.append(list);}
   const item=document.createElement('li');inline(item,bullet[3]);list.append(item);continue;
  }
  const quote=line.match(/^>\s?(.*)$/);
  if(quote){flush();const block=document.createElement('blockquote');inline(block,quote[1]);root.append(block);continue;}
  if(/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)){flush();root.append(document.createElement('hr'));continue;}
  list=null;paragraph.push(line);
 }
 flush();return root;
}
