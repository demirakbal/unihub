import {sourceRelations} from './brain-coordinator.js';

const key=s=>s.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu,' ');
const unique=values=>[...new Set(values.filter(Boolean))];
function unit(title){
 const match=title?.match(/(?:^|[^a-z])(week|lecture|unit|module|chapter)[ _-]*(\d+(?:[.-]\d+)?)/i);
 return match?match[1].toLowerCase()+' '+match[2]:'';
}
function approach(text){
 if(/\b(algorithm|implement|code|programming|debug|pseudocode)\b/i.test(text))return 'Trace an example, then implement or debug independently.';
 if(/\b(compute|calculate|derive|solve|matrix|transform|equation|formula|integral|probability|filtering)\b/i.test(text))return 'Define the notation, work a calculation, then try a fresh problem.';
 if(/\b(diagram|figure|graph|plot|draw|image|curve)\b/i.test(text))return 'Inspect the original figure, then explain or reconstruct it.';
 return 'Explain the core idea, compare examples and test recall.';
}

// Derive navigation from validated anchors. No additional inference or new
// claims about exam relevance. The cited document remains authoritative.
export function courseOutline(inventory,entries,stats){
 const order=new Map(inventory.map((s,i)=>[s.sourceKey,i]));
 const position=e=>e.locations[0].index;
 entries=[...entries].sort((a,b)=>order.get(a.sourceKey)-order.get(b.sourceKey)||position(a)-position(b));
 const bySource=Object.groupBy(entries,e=>e.sourceKey);
 const topics=Object.groupBy(entries,e=>key(e.title));
 const questions=[],groups=[],connections=[];
 const materials=inventory.map(m=>{
  const notes=bySource[m.sourceKey]||[],section=unit(m.title);
  for(const n of notes){
   n.weeks=section?[section]:[];
   if(['past','practice'].includes(n.assessment)){
    questions.push({sourceKey:m.sourceKey,entryId:n.id,label:n.questionLabel||n.locations[0].label,
     page:n.locations[0].page,topic:n.title,task:n.content,basis:n.assessment});
   }
  }
  const names=unique(notes.map(n=>n.title));
  const purpose=notes.length?approach(notes.map(n=>n.title+' '+n.content).join(' ')):'Reference only';
  if(names.length)groups.push({title:m.title,kind:section?'lecture':'topic',sourceKeys:[m.sourceKey],description:purpose});
  return {...m,role:notes[0]?.role||'other',weeks:section?[section]:[],topics:names.slice(0,20),purpose,entryIds:notes.map(n=>n.id)};
 });
 for(const notes of Object.values(topics)){
  const lesson=notes.find(n=>n.assessment==='none')||notes[0];
  for(const n of notes){
   if(n.sourceKey!==lesson.sourceKey)connections.push({text:lesson.title+' · '+n.role+' · '+n.content.slice(0,120),entryIds:[lesson.id,n.id]});
   const before=n.prerequisite&&topics[key(n.prerequisite)]?.[0];
   if(before&&key(before.title)!==key(n.title))connections.push({text:'Suggested prerequisite for '+n.title+' · '+before.title,entryIds:[before.id,n.id]});
  }
 }
 const roadmap=materials.filter(m=>m.entryIds.length&&m.role==='lecture')
  .sort((a,b)=>(a.weeks[0]||'~').localeCompare(b.weeks[0]||'~','en',{numeric:true}))
  .map(m=>({title:m.title,sourceKey:m.sourceKey,versionId:m.versionId,topics:m.topics,method:m.purpose}));
 const index=groups=>Object.fromEntries(Object.entries(groups).map(([k,es])=>[k,es.map(e=>e.id)]));
 const exam=entries.filter(e=>e.assessment!=='none');
 const summary=Object.keys(topics).length+' topics · '+exam.filter(e=>e.assessment==='scope').length+' scope references · '+questions.length+' exam or practice references. Past papers do not determine current scope.';
 return {entries,roadmap,overview:summary,
  coordinator:{materials,groups,relations:sourceRelations(inventory)},
  map:{weeks:index(Object.groupBy(entries.filter(e=>e.weeks.length),e=>e.weeks[0])),topics:index(Object.fromEntries(Object.values(topics).map(es=>[es[0].title,es]))),roles:index(Object.groupBy(entries,e=>e.role))},
  questionCoverage:Object.groupBy(questions,q=>q.sourceKey),
  courseLayer:{cards:[{summary:'',connections}]},
  coverage:{imagesByFilename:stats.assets,skippedProjectFiles:stats.metadata,pages:stats.pages,sampled:stats.sampled,visual:stats.visual,admin:stats.admin,notice:'Sampled map. Check original pages for complete coverage.'},
  examMap:{summary,topics:exam.map(e=>({topic:e.title,basis:e.assessment,entryId:e.id,versionId:e.versionId,page:e.locations[0].page,skill:e.content.slice(0,160)}))}};
}
