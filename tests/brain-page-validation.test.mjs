import test from 'node:test';
import assert from 'node:assert/strict';
import {excerpt} from '../extension/brain-excerpts.js';
import {archiveChoices,elapsedLabel,scheduleLink} from '../extension/brain-coverage-options.js';
import {pdfPageText,needsPdfRefresh,PDF_TEXT_VERSION} from '../extension/pdf-text.js';
globalThis.self=globalThis;
globalThis.DOMMatrix??=class{};
const {focusCourse,needsImage}=await import('../extension/brain-focus.js');
const {indexBrain}=await import('../extension/tutor-brain.js');

test('only embedded TeX math glyphs are repaired and unknown operators need a visual',()=>{
 const line=[['I'],['p','math'],['x'],['q','math'],['data'],['‰','math'],['information'],['ě P Ñ','math'],['5‰ Ñ P']];
 const fonts=id=>id==='math'?'ABCDEF+TeX-matha10':'Regular';
 const result=pdfPageText(line.map(([str,fontName])=>({str,fontName})),fonts);
 assert.equal(result.text.trim(),'I(x) data ≠ information ≥ ∈ → 5‰ Ñ P');
 assert.equal(result.requiresVisual,false);
 const large=pdfPageText([{str:'ż ř ÿ ś'}],()=> 'TeX-mathx10');
 assert.equal(large.requiresVisual,true);
 assert.equal(large.text.trim(),'∫ ∑ ∑ ∏');
 const old={format:'pdf',engine:'unihub-text-v1',segments:[{text:'data ‰ information'}]};
 assert.equal(needsPdfRefresh(old),true);
 assert.equal(needsPdfRefresh({...old,engine:PDF_TEXT_VERSION}),false);
 assert.equal(needsPdfRefresh({...old,segments:[{text:'Genuine ordinary text'}]}),false);
});
test('excerpts keep headings intact, skip unrelated text and do not splice words',()=>{
 const heading='Exercise 14 - Geometric Transformation: Image Rotation';
 const raw='Introduction. '.repeat(11)+'\n\n'+heading+'\n\n'+'Use interpolation on pixels. '.repeat(120);
 const sample=excerpt(raw);
 assert.ok(sample.includes(heading));
 assert.ok(sample.length<850);
 for(const part of sample.split(' … '))assert.ok(raw.replace(/\s+/gu,' ').includes(part));
 assert.doesNotMatch(sample,/Transform … ation/);
});
const courseKey='7741',body='Lecture content on image processing. '.repeat(8);
const source=(id,lines)=>({courseKey,sourceKey:id,versions:[{id,fileId:id,title:id+'.pdf',extraction:{segments:lines.map((text,i)=>({text,page:i+1,label:'Page '+(i+1)}))}}]});
async function map(items,ask,extra={}){
 const index=await indexBrain(items,courseKey,{preferVisual:true});
 return focusCourse({items,index,ask,read:()=>null,save:()=>{},visual:assert.fail,settings:{},...extra});
}
test('quotes must match the full cited page and errors report the selected page, not the group start',async()=>{
 const quote='Create JAR from Modules',item=source('java',[body,body.repeat(2)+quote+' '+body.repeat(5),body]);
 const result=await map([item],(_,data)=>{
  assert.ok(!data.groups[0].excerpts[1].text.includes(quote));
  return {rows:[['g0','p1','Artifacts','none',quote]]};
 });
 assert.equal(result.entries[0].locations[0].page,2);
 const bad=await map([item],()=>({rows:[['g0','p2','Artifacts','none',quote]]}));
 assert.equal(bad.gaps[0].page,3);assert.equal(bad.stats.requests,1);
 assert.equal(bad.entries.length,0);
});
test('a figure reference or journal title alone does not require visual evidence',async()=>{
 assert.equal(needsImage(body+'See (Figure 1 (a)).'),false);
 assert.equal(needsImage(body+'The heat equation shrinks curves. Journal'),false);
 assert.equal(needsImage(body+'\nFigure 1: Structure'),true);
 const item=source('unreadable',[body]);item.versions[0].extraction.segments[0].requiresVisual=true;
 const result=await map([item],()=>({rows:[['g0','p0','Lecture','none','Lecture content']]}),{visual:async()=> 'image'});
 assert.match(result.gaps[0].reason,/visual description/);
});
test('schedule navigation is explicit and other link-only material still blocks completion',async()=>{
 const link=(title,id)=>({courseKey,sourceKey:id,versions:[{id,title,reference:'https://example.org/'}]});
 const schedule=link('Link to Schedule','schedule');
 assert.equal(scheduleLink({...schedule.versions[0],text:'Exam chapters'}),false);
 const r=await map([schedule,link('Exam syllabus','examlink')],assert.fail);
 assert.deepEqual(r.stats.scheduleLinks,['Link to Schedule']);
 assert.deepEqual(r.gaps.map(g=>g.title),['Exam syllabus']);
});
test('ZIP image choices are independent and identified by the original version',async()=>{
 const items=['a','b'].map(id=>({courseKey,sourceKey:id,versions:[{id,title:id+'.zip',fileId:id,extraction:{segments:[{text:'file',label:'input.png',asset:true,archivePath:'input.png'}]}}]}));
 assert.deepEqual(archiveChoices(items).map(a=>a.count),[1,1]);
 const r=await map(items,assert.fail,{practiceVersions:['b']});
 assert.deepEqual(r.gaps.map(g=>g.title),['a.zip']);
 assert.equal(r.stats.assets,2);
});
test('wall clock labels include the final seconds even after timer throttling',()=>{
 assert.equal(elapsedLabel(215085),'3m 35s');
 assert.equal(elapsedLabel(1200000),'20m 0s');
});
