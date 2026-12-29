import test from 'node:test';
import assert from 'node:assert/strict';
import {calculate} from '../tutor-host/tutor-compute.mjs';
import {tutorTools,parseTutorCall} from '../tutor-host/tutor-tools.mjs';
import {TutorToolBroker} from '../tutor-host/tutor-tool-broker.mjs';
import {TutorWebResponse} from '../tutor-host/tutor-web.mjs';
const call=(id,name,args)=>({type:'function_call',call_id:id,name,arguments:typeof args==='string'?args:JSON.stringify(args)});
const message=text=>({type:'message',role:'assistant',content:[{type:'output_text',text}]});
function fixture(frames,overrides={}){
 const requests=[],controller=new AbortController();
 const session=new TutorWebResponse({access:'unused-fixture',signal:controller.signal,providerError:()=>'',request:{model:'gpt-6.2-sol',instructions:'Return JSON.',input:[{role:'user',content:'Synthetic test.'}]},createResponse:options=>{requests.push(structuredClone(options.request));const output=frames.shift();if(!output)throw Error('Unexpected provider call');return {result:Promise.resolve({output}),timeline:()=>[],failures:[],summaries:new Map(),progressEntries:new Map()};},...overrides});
 return {session,requests,controller};
}
test('calculator computes expressions and rejects code, attributes and unsafe numbers',async()=>{
 assert.equal((await calculate('sqrt(81) + mean([2, 4, 6])')).result,13);
 assert.equal((await calculate('comb(10,3)')).result,120);
 assert.equal((await calculate('sin(pi/2)')).result,1);
 for(const value of ['__import__("os").system("id")','(1).__class__','[1][0]','True+1','10**100000','1/0'])await assert.rejects(calculate(value));
});
test('tool validation rejects malformed, unknown and extra arguments',()=>{
 const tools=tutorTools({course:true});
 assert.throws(()=>parseTutorCall(call('x','calculate','{} {}'),tools),/one valid JSON/);
 assert.throws(()=>parseTutorCall(call('x','calculate',{expression:'1',path:'/tmp'}),tools),/Unknown/);
 assert.throws(()=>parseTutorCall(call('x','edit_source',{}),tools),/unavailable/);
 assert.throws(()=>parseTutorCall(call('x','read_saved_page',{documentId:'x',page:1.2,visual:true}),tools),/Invalid/);
});
test('regular tutor completes search, page read, computation and course retrieval before JSON answer',async()=>{
 const webCalls=[],courseCalls=[];
 const f=fixture([
  [call('1','web_search',{query:'public math'})],
  [call('2','read_web_page',{url:'https://example.org/paper.pdf',page:2})],
  [call('3','calculate',{expression:'6*7'})],
  [call('4','search_saved_materials',{query:'diagrams'})],
  [call('5','read_saved_page',{documentId:'doc-1',page:2,visual:true})],
  [message('{"updates":[],"insufficient":false,"paragraphs":[{"text":"42","sources":["S1"]}]}')]
 ],{web:async a=>{webCalls.push(a);return {url:'https://example.org/paper.pdf',pages:[{page:2,text:'public reference'}]};},courseTool:async(name,args)=>{courseCalls.push({name,args});return name==='read_saved_page'?{id:'S1',image:'data:image/jpeg;base64,YQ==',text:'diagram'}:{sources:[]};}});
 const output=await f.session.result;
 assert.equal(output.output[0].type,'message');assert.equal(webCalls.length,2);assert.equal(webCalls[1].page,2);assert.equal(webCalls[1].allowPDF,true);
 assert.equal(courseCalls.length,2);
 const last=f.requests.at(-1).input;assert.ok(last.some(i=>i.type==='function_call_output'&&JSON.parse(i.output).result===42));
 assert.ok(last.some(i=>Array.isArray(i.content)&&i.content.some(c=>c.type==='input_image')));
 assert.ok(f.requests[0].tools.every(t=>!['edit_source','run_command','browser_action'].includes(t.name)));
});
test('a malformed tool call returns an error and allows a final answer',async()=>{
 const f=fixture([[call('bad','calculate','{} {}')],[message('{}')]]);await f.session.result;
 assert.match(JSON.parse(f.requests[1].input.find(i=>i.call_id==='bad'&&i.type==='function_call_output').output).error,/JSON/);
});
test('duplicate memory calls do not repeat a write',async()=>{
 let writes=0;const c=call('same','update_learning_memory',{id:null,kind:'goal',text:'learn vectors'});
 const f=fixture([[c],[c],[message('{}')]],{courseTool:async()=>{writes++;return {saved:true};}});await f.session.result;assert.equal(writes,1);
});
test('cancellation prevents a tool action after the provider finishes',async()=>{
 const controller=new AbortController();let calls=0;
 const f=fixture([[call('x','calculate',{expression:'1+2'})]],{signal:controller.signal,createResponse:()=>({result:Promise.resolve().then(()=>{controller.abort();return {output:[call('x','calculate',{expression:'1+2'})]};}),timeline:()=>[],failures:[]}),compute:async()=>{calls++;}});
 await assert.rejects(f.session.result);assert.equal(calls,0);
});
test('course tool broker delivers result and rejects expired/cancelled requests',async()=>{
 const controller=new AbortController(),broker=new TutorToolBroker({signal:controller.signal});
 const pending=broker.perform('read_saved_page',{page:1});const request=broker.requests()[0];broker.receive({requestId:request.requestId,value:{id:'S1'}});assert.deepEqual(await pending,{id:'S1'});
 assert.throws(()=>broker.receive({requestId:request.requestId,value:{}}),/expired/);
 const stopped=broker.perform('read_learning_memory',{});controller.abort();await assert.rejects(stopped,/cancelled/);assert.equal(broker.requests().length,0);
});
test('source restrictions are enforced in the native tool list and dispatch',async()=>{
 let outbound=0;
 for(const strict of [false,true]){
  const f=fixture([[call('1','web_search',{query:'unavailable'})],[message('done')]],{strict,allowWeb:false,courseTool:async()=>({}),web:async()=>{outbound++;}});
  await f.session.result;
  const names=f.requests[0].tools.map(t=>t.name);
  assert.ok(names.includes('read_saved_page'));assert.ok(!names.includes('web_search'));assert.ok(!names.includes('read_web_page'));
  assert.equal(names.includes('read_learning_memory'),!strict);
 }
 assert.equal(outbound,0);
});
