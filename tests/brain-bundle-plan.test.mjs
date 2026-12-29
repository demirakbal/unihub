import test from 'node:test';
import assert from 'node:assert/strict';
import {relatedDocumentGroups,documentWorkWeight} from '../extension/brain-bundle-plan.js';
const text=(id,path='Course information')=>({v:{mime:'text/html'},metadata:{sourceKey:id,fileName:id+'.html',path:path+'/'+id+'.html',type:'text/html'},units:[{id:id+':1',text:'Official course requirement'}],bytes:200});
const pdf=id=>({v:{fileId:id,mime:'application/pdf'},metadata:{sourceKey:id,fileName:'CGexam2025'+id+'.pdf',type:'application/pdf'},units:[{id:id+':1',page:1,text:'Question 1'}],bytes:200000});
test('short course information bundles up to ten; unrelated files and long text remain separate',()=>{
 const docs=Array.from({length:12},(_,i)=>text('info'+i));
 const other=text('other','Other course materials'),long=text('long');long.units[0].text='x'.repeat(50000);
 assert.deepEqual(relatedDocumentGroups([...docs,other,long]).map(g=>g.length),[10,2]);
});
test('short PDFs obey attachment, output and byte budgets without dropping originals',()=>{
 const docs=Array.from({length:11},(_,i)=>pdf(String(i)));
 const groups=relatedDocumentGroups(docs);assert.deepEqual(groups.map(g=>g.length),[5,5]);
 assert.equal(new Set(groups.flat().map(d=>d.metadata.sourceKey)).size,10);
 docs.forEach(d=>d.bytes=20000000);assert.equal(relatedDocumentGroups(docs).length,0);
});
test('explicit saved links can bundle a short brief and rubric; filename guesses cannot',()=>{
 const a=text('brief','Assignments & practice'),b=text('rubric','Assignments & practice');
 assert.equal(relatedDocumentGroups([a,b], [{from:'brief',to:'rubric',basis:'unique filename candidate'}]).length,0);
 assert.equal(relatedDocumentGroups([a,b], [{from:'brief',to:'rubric',basis:'saved URL'}]).length,1);
 b.unavailable=true;assert.equal(relatedDocumentGroups([a,b], [{from:'brief',to:'rubric',basis:'saved URL'}]).length,0);
 assert.ok(documentWorkWeight({v:{size:90000000},chunks:[{units:[{page:1}]}]})>200000000);
});
