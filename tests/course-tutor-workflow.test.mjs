import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.self=globalThis;
// The bundled Node 24 runtime predates the browser byte helpers PDF.js uses.
Uint8Array.prototype.toHex??=function(){return Buffer.from(this).toString('hex');};
globalThis.DOMMatrix??=class{};
const {prepareLesson,lessonTarget,lessonMessages}=await import('../extension/brain-lesson.js');
const {indexBrain}=await import('../extension/tutor-brain.js');
const {focusCourse}=await import('../extension/brain-focus.js');
const {coreSnapshot}=await import('../extension/brain-builder.js');
const {materialInventory}=await import('../extension/brain-coordinator.js');
const {currentConnections}=await import('../extension/brain-course-layer.js');
const {studyPlan,rateTopic}=await import('../extension/brain-map.js');
const {practiceSkills}=await import('../extension/study-tracker.js');
const {tutorUpdate}=await import('../extension/tutor-preferences.js');
const course='7764',settings={model:'fixture',reasoningEffort:'high'};
function doc(id,title,lines){
 return {courseKey:course,sourceKey:id,versions:[{id,title,fileName:title,fileId:id,extraction:{segments:lines.map((text,i)=>({text,page:i+1,label:'Page '+(i+1)}))}}]};
}
const segment='The histogram shows how many pixels have a particular intensity. This lesson discusses contrast.';
const lectures=()=>[doc('a','Lecture 2.pdf',[segment]),doc('b','Lecture 1.pdf',[segment]),doc('c','Exam.pdf',['Question 2. Compute the histogram. Question 3. Count pixels and determine contrast.'])];
const opts=(cache=new Map())=>({settings,read:k=>cache.get(k),save:(k,v)=>cache.set(k,v),visual:async()=>{throw Error('unexpected visual');}});
const tuple=({groups})=>({rows:groups.flatMap(({key,title,excerpts:[p]})=>title==='Exam.pdf'?
 [[key,p.pageId,'Histogram','past','Compute the histogram','Intensity','Compute the histogram','Question 2'],[key,p.pageId,'Contrast','past','determine contrast','','Determine contrast','Question 3']]:
 [[key,p.pageId,title==='Lecture 1.pdf'?'Intensity':'Histogram','none','The histogram']])});
async function map(items,extra={}){
 const index=await indexBrain(items,course,{preferVisual:true});
 return focusCourse({items,index,...opts(),ask:(_,data)=>tuple(data),...extra});
}
test('compact responses bind questions, links, study order and preview to real pages',async()=>{
 const items=lectures();let previews=0;
 const r=await map(items,{onPreview:entries=>{previews++;assert.equal(entries.length,4);}});
 assert.equal(previews,1);
 const b=coreSnapshot(course,materialInventory(items),r);
 assert.equal(b.status,'complete');assert.equal(b.questionCoverage.c.length,2);
 assert.equal(b.questionCoverage.c[0].page,1);assert.equal(b.questionCoverage.c[0].label,'Question 2');
 assert.deepEqual(b.roadmap.map(m=>m.title),['Lecture 1.pdf','Lecture 2.pdf']);
 const versions=items.map(i=>({...i.versions[0],sourceKey:i.sourceKey}));
 assert.ok(currentConnections(b.courseLayer,b.entries,versions,'Histogram').length>=2);
 assert.equal(currentConnections(b.courseLayer,b.entries,versions.slice(0,2),'Histogram').length,0);
});
test('false labels, missing visual descriptions, and missing groups stay incomplete',async()=>{
 for(const bad of [a=>a.rows[2][7]='Question 999',a=>a.rows.shift(),a=>a.rows[0][3]='unknown',a=>a.rows[1][4]='unsupported anchor']){
  const items=lectures(),r=await map(items,{ask:(_,data)=>{const a=tuple(data);bad(a);return a;}});
  assert.equal(coreSnapshot(course,materialInventory(items),r).status,'partial');
 }
 const scan=doc('scan','Scan.pdf',['']);
 const result=await map([scan],{visual:async()=> 'image',ask:()=>({rows:[['g0','p0','Scanned page','scope','']]})});
 assert.equal(result.gaps.length,1);
});
test('archive image filenames are indexed, never silently counted as reviewed',async()=>{
 const dataset=doc('archive','resources.zip',['Archive image filename only · dog.png']);
 Object.assign(dataset.versions[0].extraction.segments[0],{asset:true,archivePath:'dog.png'});
 const items=[...lectures(),dataset],r=await map(items);
 assert.equal(r.stats.assets,1);assert.equal(r.gaps.length,1);
 const opt=await map(items,{practiceImages:true});assert.equal(opt.gaps.length,0);assert.equal(opt.stats.assets,1);
 assert.ok(!opt.entries.some(e=>e.sourceKey==='archive'));
});
test('lesson analysis is explicit, scoped, includes all original text and reuses unchanged sections',async()=>{
 const material=doc('math','Lecture 3.pdf',[segment,'',segment+' extra']);
 const index=await indexBrain([material],course,{preferVisual:true});
 const v=lessonTarget('Teach me Lecture 3',index);assert.equal(v.id,'math');
 assert.equal(lessonTarget('Summarize lecture 3 in a sentence',index),null);
 assert.equal(lessonTarget('next',index,[{role:'assistant',lessonVersion:'stale'}]),null);
 const cache=new Map(),pages=[];
 const options={...opts(cache),visual:async page=>'image'+page,ask:async(_,{sections},{images})=>{
  pages.push(...sections);if(images.length)assert.deepEqual(images,['image2']);
  return {rows:sections.map(s=>[s.id,'Histogram','Frequency of pixels','Count intensity levels'])};
 }};
 const cold=await prepareLesson(v,options);assert.equal(cold.outline.length,3);assert.equal(cold.gaps.length,0);
 assert.equal(pages[0].text,segment);assert.equal(pages[1].imageIndex,1);
 assert.equal((await prepareLesson(v,{...options,ask:assert.fail,visual:assert.fail})).reused,3);
 const edited=structuredClone(v);edited.id='edited';edited.extraction.segments[0].text+=' different';
 const partial=await prepareLesson(edited,options);assert.equal(partial.reused,1);
 assert.equal(JSON.parse(lessonMessages(partial)[1].content).LESSON.documentId,'edited');
 assert.equal((await prepareLesson(edited,{...options,settings:{model:'other'}})).reused,0);
});
test('lesson responses cannot invent page IDs or retry failed requests',async()=>{
 const v=lectures()[0].versions[0];let calls=0;
 const invalid=await prepareLesson(v,{...opts(),ask:()=>({rows:[['s3','Example','Not here','Test']]})});
 assert.equal(invalid.gaps.length,1);assert.equal(invalid.outline.length,0);
 await assert.rejects(prepareLesson(v,{...opts(),ask:()=>{calls++;throw Error('offline');}}),/offline/);
 assert.equal(calls,1);
});
test('course update shortcut is explicit, editable and separate from normal questions',()=>{
 assert.equal(tutorUpdate('Update tutor: Explain symbols first.'),'Explain symbols first.');
 assert.equal(tutorUpdate('update tutor'),'');
 assert.equal(tutorUpdate('How should I update tutor?'),null);
});
test('assisted practice changes priority, separate later recall needs independent success, exclusions win',()=>{
 const attempt=(at,support,assessment='correct')=>({skills:['Histogram'],assessment,support,evidence:{at}});
 const earlier=attempt('2026-01-01','independent'),later=attempt('2026-01-03','independent');
 const help=attempt('2026-01-04','assisted');
 assert.equal(practiceSkills([earlier,later])[0].assessment,'later independent recall');
 const weak=practiceSkills([earlier,later,help]);assert.equal(weak[0].assessment,'assisted practice');
 const entries=[{title:'Histogram',sourceKey:'a',versionId:'a',assessment:'none'},{title:'Intensity',sourceKey:'b',versionId:'b',assessment:'scope'}];
 const ratings={histogram:rateTopic('Confident')};
 assert.equal(studyPlan(entries,lectures(),ratings,Date.now(),weak)[0].name,'Histogram');
 entries[0].assessment='excluded';
 assert.equal(studyPlan(entries,lectures(),ratings,Date.now(),weak)[0].name,'Intensity');
});

test('a later printed exam question cannot silently fall outside the excerpt or map',async()=>{
 const items=lectures();
 items[2].versions[0].extraction.segments[0].text='Question 2. Compute the histogram. '+'Work carefully. '.repeat(60)+'\nQuestion 3. Count pixels and determine contrast.';
 const bad=await map(items,{ask:(_,data)=>{
  const p=data.groups.at(-1).excerpts[0];
  assert.ok(p.text.includes('determine contrast'));
  assert.deepEqual(p.questionLabels,['Question 2','Question 3']);
  const a=tuple(data);a.rows.pop();return a;
 }});
 assert.match(bad.gaps[0].reason,/Question 3/);
 assert.equal(coreSnapshot(course,materialInventory(items),bad).status,'partial');
 assert.equal((await map(items)).gaps.length,0);
});
test('a ZIP practice-data decision cannot transfer to a changed version',async()=>{
 const item=doc('data','practice.zip',['Filename']);
 Object.assign(item.versions[0].extraction.segments[0],{asset:true,archivePath:'pixels.tif'});
 assert.equal((await map([item],{practiceVersions:['data']})).gaps.length,0);
 item.versions[0].id='updated';
 assert.equal((await map([item],{practiceVersions:['data']})).gaps.length,1);
});
test('teaching preferences persist in the specified course and remain editable and removable',async()=>{
 const {updateLearningMemory,readLearningMemory,deleteLearningMemory}=await import('../extension/tutor-learning.js');
 const store={};
 globalThis.chrome={storage:{local:{get:async key=>({[key]:store[key]}),set:async values=>Object.assign(store,values)}}};
 globalThis.navigator??={};
 if(!navigator.locks)navigator.locks={request:(_,fn)=>fn()};
 const added=await updateLearningMemory(course,{kind:'preference',text:'Always explain notation.'});
 assert.deepEqual(await readLearningMemory('4312'),[]);
 await updateLearningMemory(course,{...added,text:'Explain notation on the first use.'});
 assert.equal((await readLearningMemory(course))[0].text,'Explain notation on the first use.');
 await deleteLearningMemory(course,added.id);
 assert.deepEqual(await readLearningMemory(course),[]);
});

test('image-only PDFs retain their page numbers for visual study without claiming native text',async()=>{
 const {extractDocument}=await import('../extension/document-extractor.js');
 let pdf='%PDF-1.4\n';
 const offsets=[];
 for(const dict of ['/Type/Catalog/Pages 2 0 R','/Type/Pages/Count 1/Kids[3 0 R]','/Type/Page/Parent 2 0 R/MediaBox[0 0 100 100]/Resources<<>>']){
  offsets.push(pdf.length);
  pdf+=offsets.length+' 0 obj\n<<'+dict+'>>\nendobj\n';
 }
 const start=pdf.length;
 pdf+='xref\n0 4\n0000000000 65535 f \n'+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<</Size 4/Root 1 0 R>>\nstartxref\n'+start+'\n%%EOF';
 const blob=new Blob([pdf]),version={title:'scan.pdf'};
 await assert.rejects(extractDocument(blob,version),/No readable text/);
 const scan=await extractDocument(blob,version,{retainVisualPages:true});
 assert.equal(scan.characters,0);assert.equal(scan.segments[0].page,1);
});
