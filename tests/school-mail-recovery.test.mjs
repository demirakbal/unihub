import test from 'node:test';
import assert from 'node:assert/strict';
import {
 fetchSchoolMail,fetchFullSchoolMail,reconnectSchoolMail,requestSchoolMailAccess,
 SCHOOL_INBOX,schoolMessageUrl,MAIL_STORE
} from '../extension/school-mail.js';

const item={id:'a123',messageId:'b456',url:'https://mail.google.com/mail/u/9/#inbox/a123'};
const permission={origins:['https://mail.google.com/*']};
const raw='Cannot access contents of the page. Extension manifest must request permission to access the respective host.';
function fixture(t){
 const state={granted:true,url:'https://mail.google.com/mail/u/2/#inbox',created:[],closed:[],injected:[],store:{}};
 const event=()=>{const listeners=new Set();return {listeners,addListener:fn=>listeners.add(fn),removeListener:fn=>listeners.delete(fn)};};
 const tabs={
  onUpdated:event(),onRemoved:event(),
  async get(id){return {id,status:'complete',url:state.url};},
  async create(options){state.created.push(options);return {id:state.created.length};},
  async remove(id){state.closed.push(id);}
 };
 const browser={
  runtime:{getManifest:()=>({optional_host_permissions:permission.origins}),sendMessage:async()=>({enabled:true})},
  permissions:{
   async contains(spec){assert.deepEqual(spec,permission);return state.granted;},
   async request(spec){assert.deepEqual(spec,permission);return state.granted=!!state.allow;}
  },
  tabs,
  storage:{local:{get:async()=>state.store,set:async patch=>Object.assign(state.store,patch)},onChanged:event()},
  scripting:{async executeScript(script){
   state.injected.push(script);
   if(state.execute)return state.execute(script);
   return [{result:script.files?undefined:script.args.length===2?{text:'Room changed'}:{match:true,items:[item]}}];
  }}
 };
 globalThis.chrome=browser;
 globalThis.document=Object.assign(new EventTarget(),{hidden:false});
 t.after(()=>{
  assert.equal(tabs.onUpdated.listeners.size,0);
  assert.equal(tabs.onRemoved.listeners.size,0);
  delete globalThis.chrome;delete globalThis.document;
 });
 return state;
}
test('inbox and message redirects offer reconnect without injecting into a sign-in page',async t=>{
 const state=fixture(t);
 for(const url of [undefined,'https://accounts.google.com/signin','https://sso.example.org/login']){
  state.url=url;
  await assert.rejects(fetchSchoolMail(),{mailAction:'reconnect'});
  await assert.rejects(fetchFullSchoolMail(item),{mailAction:'reconnect'});
 }
 assert.equal(state.injected.length,0);
 assert.deepEqual(state.closed,[1,2,3,4,5,6]);
 assert.deepEqual(state.store,{});
});
test('permission denial offers Gmail-only access, cached messages survive revocation',async t=>{
 const state=fixture(t);state.granted=false;
 await assert.rejects(fetchFullSchoolMail(item),{mailAction:'allow'});
 await assert.rejects(requestSchoolMailAccess(),{mailAction:'allow'});
 assert.equal(state.created.length,0);
 state.allow=true;await requestSchoolMailAccess();
 assert.equal(await fetchFullSchoolMail(item),'Room changed');
 assert.deepEqual(state.created,[{active:false,url:SCHOOL_INBOX+'/a123'}]);
 assert.equal(schoolMessageUrl(item),SCHOOL_INBOX+'/a123');
 state.granted=false;
 assert.equal(await fetchFullSchoolMail(item),'Room changed');
 assert.equal(state.created.length,1);
});
test('permission loss and redirects during injection do not leak the browser error',async t=>{
 const state=fixture(t);
 state.execute=()=>{state.granted=false;throw Error(raw);};
 await assert.rejects(fetchSchoolMail(),{mailAction:'allow'});
 state.granted=true;
 state.execute=()=>{throw Error(raw);};
 await assert.rejects(fetchFullSchoolMail(item),e=>e.mailAction==='reconnect'&&e.message.includes('site access')&&!e.message.includes('manifest'));
 state.execute=()=>{state.url=undefined;throw Error(raw);};
 await assert.rejects(fetchSchoolMail(),{mailAction:'reconnect'});
 assert.deepEqual(state.closed,[1,2,3]);
});
test('wrong account requests sign-in, ordinary message errors keep their own explanation',async t=>{
 const state=fixture(t);
 state.execute=()=>[{result:{needsLogin:true}}];
 await assert.rejects(fetchFullSchoolMail(item),{mailAction:'reconnect'});
 state.execute=()=>[{result:{error:'Gmail has clipped this message.'}}];
 await assert.rejects(fetchFullSchoolMail(item),e=>!e.mailAction&&e.message.includes('clipped'));
 await assert.rejects(fetchFullSchoolMail({...item,url:'https://example.org/mail/u/0/#inbox/a123'}),/invalid school mail link/);
 assert.equal(state.created.length,2);
});
test('reconnect opens a visible Google account chooser, never closes it and refreshes once on return',async t=>{
 const state=fixture(t);let returned=0;
 const change=hidden=>{document.hidden=hidden;document.dispatchEvent(new Event('visibilitychange'));};
 await reconnectSchoolMail(()=>returned++);
 const tab=state.created[0],url=new URL(tab.url);
 assert.equal(tab.active,true);assert.equal(url.origin,'https://accounts.google.com');
 assert.equal(url.pathname,'/AccountChooser');
 assert.equal(url.searchParams.get('continue'),SCHOOL_INBOX);
 change(false);change(true);assert.equal(returned,0);
 change(false);change(true);change(false);assert.equal(returned,1);
 assert.deepEqual(state.closed,[]);assert.deepEqual(state.injected,[]);
 assert.equal((await fetchSchoolMail()).match,true);
 assert.deepEqual(state.closed,[2]);
});

test('Announcements offers the right controls and reopens the failed message after returning from Google',async t=>{
 const state=fixture(t);
 const saved={...item,title:'New classroom',sender:'Instructor'};
 state.store[MAIL_STORE]={version:1,items:[saved],read:{},fetchedAt:new Date().toISOString()};
 class Element extends EventTarget{
  children=[];style={};dataset={};isConnected=true;
  classList={add(){},remove(){}};
  content={cloneNode:()=>new Element()};
  append(...nodes){this.children.push(...nodes);}
  before(node){this.previous=node;}
  closest(){return new Element();}
  replaceChildren(...nodes){this.children=nodes;}
  getBoundingClientRect(){return {height:30};}
  setAttribute(){}
  removeAttribute(){}
  click(){this.dispatchEvent(new Event('click'));}
  set open(value){if(value!==this.expanded){this.expanded=value;this.dispatchEvent(new Event('toggle'));}}
  get open(){return this.expanded;}
  find(text){return this.textContent===text?this:this.children.map(node=>node.find(text)).find(Boolean);}
 }
 const controls=new Map(),id=name=>{
  if(!controls.has(name))controls.set(name,new Element());
  return controls.get(name);
 };
 Object.assign(document,{getElementById:id,querySelector:id,createElement:()=>new Element(),
  createTextNode:text=>Object.assign(new Element(),{textContent:text})});
 let initialized;
 globalThis.window={uniHubStartup:{track:(_,ready)=>initialized=ready}};
 globalThis.ResizeObserver=class{observe(){}disconnect(){}};
 globalThis.getComputedStyle=()=>({});
 globalThis.matchMedia=()=>({matches:true});
 t.mock.method(globalThis,'setInterval',()=>null);
 const timeout=globalThis.setTimeout;
 t.mock.method(globalThis,'setTimeout',(...args)=>timeout(...args).unref());
 t.after(()=>{for(const key of ['window','ResizeObserver','getComputedStyle','matchMedia'])delete globalThis[key];});
 await import('../extension/announcements-ui.js');
 await initialized;
 const inbox=id('home-announcements');
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 state.granted=false;
 await id('refresh-announcements').onclick();
 assert.ok(inbox.previous.find('Allow Gmail access'));
 state.allow=true;state.url=undefined;
 await inbox.previous.find('Allow Gmail access').onclick();
 assert.ok(inbox.previous.find('Reconnect school Gmail'));
 assert.equal(state.store[MAIL_STORE].items.length,1);
 inbox.children[0].children[0].children[0].click();
 await settle();
 const reconnect=inbox.find('Reconnect school Gmail');
 assert.ok(reconnect);
 await reconnect.onclick();
 assert.equal(state.created.at(-1).active,true);
 state.url='https://mail.google.com/mail/u/2/#inbox';
 state.execute=script=>[{result:script.files?undefined:script.args.length===2?{text:'Room changed'}:
  {match:true,items:[saved],inboxUrl:state.url}}];
 for(const hidden of [true,false]){
  document.hidden=hidden;document.dispatchEvent(new Event('visibilitychange'));
 }
 await settle();await settle();
 assert.ok(inbox.find('Room changed'));
 assert.equal(inbox.previous.children.length,0);
 assert.equal(state.created.filter(t=>t.active).length,1);
});
