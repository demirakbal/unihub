import {rankBrainEntries} from './brain-retrieval.js';
import {getBrainRecord} from './brain-state.js';
import {currentCoordinator} from './brain-coordinator.js';
import {studyContext} from './brain-memory.js';
import {currentConnections} from './brain-course-layer.js';
export async function organizedContext(courseKey,question,index){
 const active=await getBrainRecord(courseKey,'active','current'),build=active?await getBrainRecord(courseKey,'build',active.id):null;
 // Only current, included original versions may support derived knowledge.
 const current=new Map([...index.documents.values()].map(d=>[d.version.sourceKey,d.version]));
 const entries=(build?.entries||[]).filter(e=>current.get(e.sourceKey)?.id===e.versionId&&(current.get(e.sourceKey)?.path||'')===(e.sourcePath||''));
 const connections=currentConnections(build?.courseLayer,entries,[...current.values()],question);
 const linked=new Set(connections.flatMap(c=>c.entryIds));
 const selected=rankBrainEntries(entries,question,{linked}).map(e=>({entryId:e.id,title:e.title,text:e.content.slice(0,4500),truncated:e.content.length>4500,readFullNoteWith:'read_brain_note',weeks:e.weeks,topics:e.topics,sourceKey:e.sourceKey,versionId:e.versionId,locations:e.locations,generatedExplanation:e.generatedExplanation,uncertainOriginals:e.uncertainOriginals||[]}));
 const coordinator=currentCoordinator(build,[...current.values()]);
 const examCurrent=build?.sources.length===current.size&&build?.sources.every(s=>current.get(s.sourceKey)?.id===s.versionId)&&coordinator.materials.every(m=>m.status==='built');
 const questionMap=Object.entries(build?.questionCoverage||{}).filter(([key])=>coordinator.materials.some(m=>m.sourceKey===key&&m.status==='built')).flatMap(([sourceKey,questions])=>questions.map(q=>({...q,sourceKey,documentId:current.get(sourceKey).id})));
 const importance=e=>Number(linked.has(e.entryId))+(e.basis==='excluded'?4:e.basis==='scope'?2:0);
 const prioritize=list=>[...list].sort((a,b)=>importance(b)-importance(a));
 for(const entry of selected)linked.add(entry.entryId);
 const exam=examCurrent?build?.examMap:null;
 const examFocus=Array.isArray(exam?.topics)?{...exam,topics:prioritize(exam.topics).slice(0,60),total:exam.topics.length}:exam;
 const roadmap=(build?.roadmap||[]).filter(m=>coordinator.materials.some(v=>v.sourceKey===m.sourceKey&&v.status==='built')).map(({title,versionId,method})=>({title,versionId,method}));
 return {examQuestions:prioritize(questionMap).slice(0,40),questionCount:questionMap.length,courseUnderstanding:{connections,roadmap:roadmap.slice(0,50),notice:'Generated cross-document connections. Follow entryId with read_brain_note, then documentId/page with read_saved_page to verify originals.'},originalVerification:examCurrent?{notice:build?.verification?.notice,documents:Object.values(build?.verification?.documents||{}).length}:null,examCoverage:examCurrent?build?.coverage||null:null,examFocus,coordinator:{...coordinator,materials:coordinator.materials.map(({description,links,...m})=>m),notice:'Complete current original inventory. Use documentId with read_saved_page; explicit saved URL links are confirmed references, filename candidates are uncertain. Generated purposes/groups are navigation, not source evidence. Changed/unbuilt materials need reading before claims. Deleted originals are absent.'},knowledge:{notice:'Generated study notes, not independent evidence. Verify course-specific claims against the supplied original sources or read_saved_page. Excluded or changed originals have been filtered out.',activeBuild:build?.id||null,entries:selected},study:await studyContext(courseKey,question)};
}
