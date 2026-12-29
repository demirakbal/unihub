import test from 'node:test';
import assert from 'node:assert/strict';
import {sourceScope,scopeAnswer} from '../extension/tutor-scope.js';
import {studyTutorInstructions} from '../extension/study-tracker.js';

globalThis.self=globalThis;
globalThis.DOMMatrix??=class{};
const {brainMessages,validateAnswer}=await import('../extension/tutor-brain.js');
const index={documents:new Map(),unavailable:[]};
const page={id:'S1',title:'Lesson',label:'Page 3',text:'Material from the selected page.',image:'data:image/jpeg;base64,YQ=='};
const instructions=messages=>messages.filter(m=>m.role==='system').map(m=>m.content).join('\n');

for(const mode of ['auto','web','course','selected']){
 test(`${mode} gets the shared teaching method with its own source limits`,()=>{
  const scope=sourceScope(mode,['version']);
  const messages=brainMessages('Teach me this page',[page],[],index,scope);
  const system=instructions(messages);
  assert.match(system,/one concept at a time/i);
  assert.match(system,/define each symbol/i);
  assert.match(system,/independent attempt/i);
  assert.match(system,/deferred practice/i);
  assert.match(system,/later recall/i);
  assert.match(system,/apply feedback immediately/i);
  assert.equal(system.includes(studyTutorInstructions),!scope.strict);
  assert.equal(system.includes('Use only the supplied saved originals'),scope.strict);
  if(scope.strict)assert.match(system,/every paragraph/);
  assert.deepEqual(messages[1].images,['YQ==']);
  assert.equal(JSON.parse(messages[1].content).EVIDENCE[0].id,'S1');
 });
}

test('a selected-source quiz can wait for an answer with a cited context paragraph',()=>{
 const scope=sourceScope('selected',['version']);
 const system=instructions(brainMessages('Quiz me',[page],[],index,scope));
 assert.match(system,/quiz include a cited paragraph/i);
 const quiz={insufficient:false,question:'Which approach applies?',choices:[{id:'A',label:'First'},{id:'B',label:'Second'}]};
 const answer=paragraphs=>scopeAnswer(validateAnswer({...quiz,paragraphs},[page]),[page],scope);
 assert.equal(answer([{text:'Use the example on page 3.',sources:['S1']}]).question,quiz.question);
 assert.throws(()=>answer([]),/citation/);
});

test('new chats get the same defaults without personal data, course exceptions or prompt interpolation',()=>{
 const scope=sourceScope('auto');
 const start=brainMessages('Hello',[],[],index,scope);
 const follow=brainMessages('next',[page],[{role:'user',text:'My private checkpoint'}],index,scope);
 const system=instructions(start);
 assert.equal(system,instructions(follow));
 assert.doesNotMatch(system,/Demir|Lecture [18]\b|Computer Graphics|Information Retrieval|private checkpoint|Material from the selected page/i);
 assert.match(system,/direct questions/i);
 assert.match(system,/I know/i);
 assert.match(system,/idk/i);
 assert.match(system,/next.*optional question/i);
 assert.match(JSON.parse(follow[1].content).CONVERSATION[0].text,/private checkpoint/);
});
