import {getBrainRecord,putBrainRecord} from './brain-state.js';
import {courseBrainItems} from './desktop-brain.js';
import {node,action,showCitation} from './brain-view.js';

const basis={excluded:'Explicit exclusion',scope:'Stated scope',past:'Past exam',practice:'Practice',none:'Course material'};
const weight={excluded:5,scope:4,past:2,practice:1,none:0};
const normalize=s=>s.trim().replace(/\s+/g,' ').toLowerCase();
export function studyPlan(entries,items,ratings,now=Date.now(),skills=[]){
 const current=new Map(items.map(i=>[i.sourceKey,i.versions.at(-1)]));
 const topics=new Map();
 for(const entry of entries){
  const v=current.get(entry.sourceKey);
  if(!v||v.id!==entry.versionId||(v.path||'')!==(entry.sourcePath||''))continue;
  const name=entry.title,key=normalize(name);
  if(!topics.has(key))topics.set(key,{name,key,notes:[],basis:'none',requires:new Set()});
  const t=topics.get(key);
  t.notes.push({entry,v});
  if(weight[entry.assessment]>weight[t.basis])t.basis=entry.assessment;
  if(entry.prerequisite&&normalize(entry.prerequisite)!==key)t.requires.add(entry.prerequisite);
 }
 const observations=new Map(skills.map(s=>[normalize(s.topic),s]));
 for(const t of topics.values()){
  t.practice=observations.get(t.key)?.assessment;
  t.needsReview=['needs review','assisted practice'].includes(t.practice);
  const rating=Object.hasOwn(ratings,t.key)?ratings[t.key]:null;
  t.confidence=rating?.level||'New';
  t.due=rating?.due||0;
  t.score=t.basis==='excluded'?-100:t.needsReview?20+weight[t.basis]:weight[t.basis]+(t.due>now?-10:t.confidence==='Review'?8:t.confidence==='Unsure'?5:0);
 }
 return [...topics.values()].sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name));
}
export function rateTopic(level,now=Date.now()){
 const delay={Review:0,Unsure:1,Confident:4}[level];
 if(!Number.isFinite(delay))throw Error('Choose a confidence level.');
 return {level,due:now+delay*86400000};
}
export async function showMap(key,build){
 const items=await courseBrainItems(key),ratings=await getBrainRecord(key,'study-ratings','topics')||{};
 const {studyRecords}=await import('./brain-memory.js');
 const {projectStudy}=await import('./study-tracker.js');
 let skills=[],historyWarning='';
 try{skills=projectStudy(await studyRecords(key)).skills;}
 catch{historyWarning='Practice history unavailable. ';}
 const dialog=node('dialog'),list=node('div'),search=node('input'),onlyExam=node('input'),label=node('label'),notice=node('p');
 dialog.className='brain-reader brain-map';dialog.setAttribute('aria-label','Topic and exam map');
 search.type='search';search.placeholder='Find a topic';search.setAttribute('aria-label',search.placeholder);
 onlyExam.type='checkbox';label.append(onlyExam,' Exam and practice only');
 notice.setAttribute('role','status');
 dialog.append(action('Close',()=>dialog.close()),node('h2',build.status==='partial'?'Partial topic map':'Topic and exam map'),
  node('p','Review weak topics first. Scope comes from the cited material. Past papers and practice tasks can differ from this year’s exam.'),search,label,notice,list);
 const roadmap=(build.roadmap||[]).filter(m=>items.some(i=>i.sourceKey===m.sourceKey&&i.versions.at(-1)?.id===m.versionId));
 if(roadmap.length){
  const plan=node('details');plan.append(node('summary','Suggested study order'));
  const steps=node('ol');
  for(const m of roadmap)steps.append(node('li',m.title+' · '+m.method));
  plan.append(steps);dialog.insertBefore(plan,search);
 }
 function paint(){
  list.replaceChildren();
  const topics=studyPlan(build.entries,items,ratings,Date.now(),skills).filter(t=>(!onlyExam.checked||t.basis!=='none')&&[t.key,...t.notes.map(({entry,v})=>normalize([entry.questionLabel,entry.content,v.title].join(' ')))].some(h=>h.includes(normalize(search.value))));
  const due=topics.filter(t=>t.basis!=='excluded'&&(t.needsReview||t.due<=Date.now()));
  notice.textContent=historyWarning+(!topics.length?'No matching topics with current originals.':due.length?'Review next · '+due.slice(0,3).map(t=>t.name).join(' → '):'No topics due today.');
  for(const t of topics){
   const section=node('details');
   section.append(node('summary',t.name+' · '+basis[t.basis]+' · '+t.confidence+(t.practice?' · '+t.practice:'')));
   if(t.requires.size)section.append(node('p','Suggested prerequisites · '+[...t.requires].join(', ')));
   for(const {entry,v} of t.notes){
    section.append(node('p',[entry.questionLabel,entry.content].filter(Boolean).join(' · ')));
    for(const location of entry.locations||[]){
     const title=v.fileName||v.title;
     section.append(action((basis[entry.assessment]||'Original')+' · '+title+' · '+(location.label||'p. '+location.page),()=>showCitation(key,{
      courseKey:key,sourceKey:entry.sourceKey,versionId:v.id,title,label:location.label,page:location.page,text:entry.quote
     })));
    }
   }
   if(t.due>Date.now())section.append(node('p','Next review · '+new Date(t.due).toLocaleDateString()));
   const quiz=tracked=>{
    const input=document.getElementById('tutor-question');
    if(!input||input.disabled||input.value.trim()){notice.textContent='Finish your current message before starting a quiz.';return;}
    if(tracked&&!['auto','web'].includes(document.getElementById('tutor-scope')?.value)){
     notice.textContent='Choose Automatic mode in chat to include study memory.';return;
    }
    dialog.close();
    window.dispatchEvent(new CustomEvent('tutor-topic-quiz',{detail:{courseKey:key,tracked,topic:t.name,confidence:t.needsReview?'Review':t.confidence,versions:t.notes.map(n=>n.v.id)}}));
   };
   section.append(action('Quiz me · sources only',()=>quiz(false)),action('Practice with tracking',()=>quiz(true)));
   section.append(node('p','How well can you explain this topic?'));
   for(const level of ['Review','Unsure','Confident'])section.append(action(level,async()=>{
    try{
     const updated={...ratings,[t.key]:rateTopic(level)};
     await putBrainRecord(key,'study-ratings','topics',updated);
     Object.defineProperty(ratings,t.key,{value:updated[t.key],enumerable:true,configurable:true});
     paint();search.focus();
    }catch(e){notice.textContent=e.message;}
   }));
   list.append(section);
  }
 }
 search.oninput=onlyExam.onchange=paint;
 dialog.onclose=()=>dialog.remove();document.body.append(dialog);paint();dialog.showModal();search.focus();
}
