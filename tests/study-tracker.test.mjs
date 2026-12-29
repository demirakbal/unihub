import test from 'node:test';
import assert from 'node:assert/strict';
import {projectStudy,validateLearning} from '../extension/study-tracker.js';
const blank=()=>({plan:null,steps:[],checkpoint:null,quizzes:[]});
const plan=accepted=>({title:'Revision',examDate:'2026-11-01',accepted,userQuote:'yes',steps:[{id:'vectors',title:'Vectors',dueDate:'2026-10-25',minutes:30,criteria:'Solve independently',sourceKeys:['source']},{id:'matrices',title:'Matrices',dueDate:'2026-10-26',minutes:40,criteria:'Explain composition',sourceKeys:['source']}]});
const record=(id,learning)=>({id,chatId:'chat',userId:'u'+id,answerId:'a'+id,createdAt:'2026-10-25T12:00:00Z',notes:[],learning});
const now=new Date(2026,9,27,12);
test('a proposed plan is retained but cannot mark the student behind',()=>{
 const result=projectStudy([record('draft',{...blank(),plan:plan(false)})],now);
 assert.equal(result.plan,null);assert.equal(result.draftPlan.title,'Revision');assert.equal(result.schedule.status,'no agreed plan');
});
test('only incomplete steps before today are overdue; revised criteria invalidate old completion',()=>{
 const agreed=record('plan',{...blank(),plan:plan(true)}),progress=record('progress',{...blank(),steps:[{id:'vectors',status:'complete',userQuote:'done'}]});
 let result=projectStudy([agreed,progress],now);assert.deepEqual(result.schedule.overdue.map(s=>s.id),['matrices']);assert.equal(result.nextStep.id,'matrices');
 const changed=plan(true);changed.steps[0].criteria='Solve a harder unseen exercise';result=projectStudy([agreed,progress,record('revision',{...blank(),plan:changed})],now);
 assert.equal(result.plan.steps[0].status,'planned');assert.equal(result.nextStep.id,'vectors');
});
test('one correct answer is practice evidence, not mastery; an error makes review necessary',()=>{
 const attempt=assessment=>({...blank(),quizzes:[{assessment,skills:['Composition']}]});
 assert.equal(projectStudy([record('1',attempt('correct'))],now).skills[0].assessment,'some successful practice');
 assert.equal(projectStudy([record('1',attempt('correct')),record('2',attempt('incorrect'))],now).skills[0].assessment,'needs review');
});
test('quiz attempts require a real preceding question, user answer and grading quote',()=>{
 const context={prompt:'B',reply:'Incorrect: multiply.',conversation:[{id:'question',role:'assistant',text:'How do we compose?'}],prior:{plan:null},sourceKeys:new Set()};
 const valid={...blank(),quizzes:[{questionMessageId:'question',question:'How do we compose?',userAnswer:'B',assessment:'incorrect',feedback:'Use multiplication',skills:['Composition'],userQuote:'B',answerQuote:'Incorrect: multiply.'}]};
 assert.equal(validateLearning(valid,context).quizzes.length,1);
 for(const patch of [{questionMessageId:'invented'},{userAnswer:'A'},{answerQuote:'Correct!'}])assert.throws(()=>validateLearning({...valid,quizzes:[{...valid.quizzes[0],...patch}]},context),/evidence/);
});
test('no date means no invented overdue status; removed source references do not erase the plan',()=>{
 const p=plan(true);p.steps.forEach(s=>s.dueDate=null);
 const learning=validateLearning({...blank(),plan:p},{prompt:'yes',reply:'Agreed',conversation:[],prior:{plan:null},sourceKeys:new Set()});
 assert.deepEqual(learning.plan.steps[0].sourceKeys,[]);assert.deepEqual(learning.plan.steps[0].unavailableSourceKeys,['source']);
 assert.equal(projectStudy([record('plan',learning)],now).schedule.status,'dates not agreed');
});
