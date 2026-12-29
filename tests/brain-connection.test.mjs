import test from 'node:test';
import assert from 'node:assert/strict';
import {brainClient,connectBrain} from '../extension/brain-client.js';
const settings={model:'gpt-6.3-astra',reasoningEffort:'high'};
const rejected=()=>new Response(JSON.stringify({error:'Request not allowed.'}),{status:403,headers:{'content-type':'application/json'}});
const records=new Map();
const request=result=>{const r={result};queueMicrotask(()=>r.onsuccess());return r;};
globalThis.indexedDB={open:()=>request({transaction(){
 const tx={objectStore:()=>({get:k=>request(records.get(k)),put:r=>records.set(r.key,r)})};
 setImmediate(()=>tx.oncomplete?.());return tx;
}})};
const accepted=(result={message:{content:'{"entries":[]}'}})=>Response.json({state:'completed',result});
function fixture(t,{key='fresh',reconnect}={}){
 records.clear();
 const old={fetch:globalThis.fetch,chrome:globalThis.chrome,document:globalThis.document};
 let connections=0;globalThis.document={documentElement:{dataset:{theme:'dark'}}};
 globalThis.chrome={runtime:{sendMessage:async m=>{connections++;return reconnect?reconnect(m):{state:'running',bridgeKey:key,protocolVersion:30,brainFolders:true,brainJobs:true};}}};
 t.after(()=>Object.assign(globalThis,old));return ()=>connections;
}
test('refreshes stale helper key once and retains identical request body',async t=>{
 const connections=fixture(t),sent=[];globalThis.fetch=async(_url,options)=>{sent.push(options);return options.headers['X-UniHub-Key']==='stale'?rejected():accepted();};
 const client=brainClient('123','stale',{settings});
 assert.deepEqual(await client.ask('test',{units:[]}),{entries:[]});
 await client.ask('test',{units:[]});
 assert.equal(connections(),1);assert.equal(sent.length,3);assert.equal(sent[0].body,sent[1].body);assert.equal(sent[2].headers['X-UniHub-Key'],'fresh');
});
test('same-key rejection stops without replay',async t=>{
 const connections=fixture(t,{key:'stale'});let calls=0;globalThis.fetch=async()=>{calls++;return rejected();};
 await assert.rejects(brainClient('123','stale',{settings}).ask('test',{}),/helper connection/);assert.equal(calls,1);assert.equal(connections(),1);
});
test('provider denial stops and uncertain status checks never start a second inference',async t=>{
 const connections=fixture(t);let calls=0;globalThis.fetch=async()=>{calls++;return new Response(JSON.stringify({error:'ChatGPT did not permit this request for your account.'}),{status:403,headers:{'content-type':'application/json'}});};
 await assert.rejects(brainClient('123','stale',{settings}).ask('test',{}),/ChatGPT did not permit/);
 const requests=[];
 globalThis.fetch=async(_,options)=>{
  const body=JSON.parse(options.body);requests.push(body);
  if(requests.length===1)return Response.json({state:'missing'});
  if(requests.length===2)return Response.json({state:'running'});
  throw new TypeError('fetch failed');
 };
 await assert.rejects(brainClient('123','stale',{settings}).ask('test',{}),/local connection is unavailable/);
 assert.equal(connections(),0);assert.equal(calls,1);
 assert.equal(requests.filter(r=>r.action==='start').length,1);
 assert.equal(new Set(requests.map(r=>r.id)).size,1);
});
test('Pause cancels waiting for reconnect and prevents replay',async t=>{
 const controller=new AbortController();fixture(t,{reconnect:()=>new Promise(()=>{})});let calls=0;
 globalThis.fetch=async(_,options)=>{
  if(JSON.parse(options.body).action==='cancel')return Response.json({state:'cancelled'});
  calls++;setTimeout(()=>controller.abort(),10);return rejected();
 };
 await assert.rejects(brainClient('123','stale',{settings,signal:controller.signal}).ask('test',{}),{name:'AbortError'});assert.equal(calls,1);
});
test('second local rejection stops after one refreshed attempt',async t=>{
 const connections=fixture(t);let calls=0;globalThis.fetch=async()=>{calls++;return rejected();};
 await assert.rejects(brainClient('123','stale',{settings}).ask('test',{}),/helper connection/);assert.equal(calls,2);assert.equal(connections(),1);
});
test('folder sync requests recover a stale key without changing the action',async t=>{
 const connections=fixture(t,{reconnect:m=>{
  assert.equal(m.action,'status');
  return {state:'stopped',signedIn:false,bridgeKey:'fresh',protocolVersion:30,brainFolders:true,brainJobs:true};
 }});globalThis.chrome.storage={local:{get:async()=>({})}};const sent=[];
 globalThis.fetch=async(_url,options)=>{
  sent.push(options);
  if(options.headers['X-UniHub-Key']==='stale')return rejected();
  return JSON.parse(options.body).action==='status'?Response.json({state:'missing'}):accepted({files:[],entries:[]});
 };
 const response=await brainClient('123','stale',{settings}).folder({action:'scan'});
 assert.deepEqual(response.files,[]);assert.deepEqual(response.entries,[]);
 assert.equal(connections(),1);assert.equal(sent.length,3);assert.equal(sent[0].body,sent[1].body);
 assert.equal(JSON.parse(sent[2].body).body.action,'scan');
});
test('local connection skips sign-in, while Build Brain still surfaces renewal failure',async t=>{
 const actions=[];
 fixture(t,{reconnect:({action})=>{
  actions.push(action);
  return action==='status'?{state:'stopped',signedIn:false,bridgeKey:'local',protocolVersion:30,brainFolders:true,brainJobs:true}:{state:'error',message:'ChatGPT rejected the saved sign-in renewal (400).'};
 }});
 assert.equal(await connectBrain({localOnly:true}),'local');
 await assert.rejects(connectBrain(),/sign-in renewal/);
 assert.deepEqual(actions,['status','start']);
});
test('local saves still require a valid helper key and compatible helper',async t=>{
 let response={state:'stopped',protocolVersion:30,brainFolders:true,brainJobs:true};
 fixture(t,{reconnect:()=>response});
 await assert.rejects(connectBrain({localOnly:true}),/folder helper/);
 response={...response,bridgeKey:'test',protocolVersion:28};
 await assert.rejects(connectBrain({localOnly:true}),/updated Brain helper/);
});
