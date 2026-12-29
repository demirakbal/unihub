// Test the real review, pin handlers and IndexedDB transaction logic with
// disposable records. No helper, user profile or model connection.
import test,{beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {reviewBrains} from '../extension/brain-retention.js';
import {readLibrary,setPin} from '../extension/library.js';
import {generatedBrainKeys,clearReviewedBrain} from '../extension/brain-state.js';

// Node 20 has no Web Locks. Newer test runtimes exercise their native locks.
globalThis.navigator ??= {};
if(!navigator.locks){
 const held=new Set();
 navigator.locks={async request(key,options,work){
  if(typeof options==='function')work=options;
  if(held.has(key))return work(null);
  held.add(key);
  try{return await work({name:key});}finally{held.delete(key);}
 }};
}
const records=new Map(),storage={},messages=[],dialogs=[],choices=[];
const id=(course,type,key='current')=>JSON.stringify([course,type,key]);
const add=(course,type,value={},key)=>records.set(id(course,type,key),value);
globalThis.chrome={storage:{local:{
 async get(k){return k===null?structuredClone(storage):{[k]:storage[k]};},
 async set(values){Object.assign(storage,values);}
}}};
const request=result=>{const r={result};queueMicrotask(()=>r.onsuccess());return r;};
globalThis.indexedDB={open:()=>request({transaction(_,mode){
 const deleting=[];
 const tx={objectStore:()=>({
  get:key=>request({value:records.get(key)}),
  index:()=>({getAllKeys:course=>request([...records.keys()].filter(k=>JSON.parse(k)[0]===course))}),
  delete:key=>{assert.equal(mode,'readwrite');deleting.push(key);}
 }),abort(){tx.aborted=true;}};
 setImmediate(()=>{
  if(tx.aborted)return tx.onabort();
  for(const k of deleting)records.delete(k);
  tx.oncomplete?.();
 });
 return tx;
}})};
globalThis.window=new EventTarget();
globalThis.document={body:{append(){}},createElement(tag){
 return {tag,children:[],append(...nodes){this.children.push(...nodes);},setAttribute(){},focus(){},remove(){},
  close(value){this.returnValue=value;this.onclose();},
  showModal(){
   const buttons=this.children.at(-1).children;
   const click=text=>buttons.find(button=>button.textContent===text).onclick();
   dialogs.push(this.children[1].textContent);
   const choice=choices.shift();
   if(choice==='escape')return this.close();
   if(typeof choice==='function')return choice(click);
   if(choice==='clear'){click('Clear generated data');click('Permanently clear');}
   else click(choice);
  }};
}};
const run=async manual=>reviewBrains((await readLibrary()).courses,m=>messages.push(m),{manual});
beforeEach(()=>{
 records.clear();choices.length=dialogs.length=messages.length=0;
 for(const key of Object.keys(storage))delete storage[key];
 storage.uniHubCoursesV1={version:1,courses:['1','2','3'].map(courseKey=>({courseKey,pinned:courseKey==='3',name:'Course '+courseKey}))};
});

test('one prompt per unpinned Brain, including old drafts, never pinned or empty courses',async()=>{
 add('1','draft');add('1','progress',{done:12,total:50});add('2','build');add('3','active');
 choices.push('Keep Brain','clear');await run();
 assert.equal(dialogs.length,2);assert.match(dialogs[0],/Course 1.*12 of 50/);assert.match(dialogs[1],/Course 2/);
 assert.equal(records.has(id('2','build')),false);
 assert.ok(records.has(id('1','draft'))&&records.has(id('3','active')));
 await run();assert.equal(dialogs.length,2);
 choices.push('Keep Brain');await run(true);assert.equal(dialogs.length,3);
 await setPin('1',true);await setPin('1',false);
 choices.push('Keep Brain');await run();assert.equal(dialogs.length,4);
});
test('clear retains user data, job references and unrecognized records',async()=>{
 const preserve=['exchange','prompt','placement','action','selection','request-transport','local-original','study-recovery','maintenance','new-record'];
 for(const t of preserve)add('1',t);
 const before=new Map(records);
 for(const t of ['draft','progress','active','build','batch','document-review','original-verification-attempt','course-connections','exam-analysis','coverage-packet'])add('1',t);
 choices.push('clear');await run();assert.deepEqual(records,before);
 await run();assert.equal(dialogs.length,1);
});
test('first clear click, dismissal and deferral never delete',async()=>{
 add('1','draft');
 choices.push(click=>{click('Clear generated data');click('Ask later');},'escape','Keep Brain');
 await run();await run();await run();
 assert.equal(dialogs.length,3);assert.equal(records.size,1);
});
test('active build or maintenance prevents clearing',async()=>{
 add('1','draft');
 for(const scope of ['uni-hub-brain-build:','uni-hub-brain-maintenance:']){
  choices.push('clear');
  await navigator.locks.request(scope+'1',()=>run());
  assert.match(messages.at(-1),/busy/);assert.equal(records.size,1);
 }
});
test('repinning while reviewing prevents clearing',async()=>{
 add('1','draft');choices.push(click=>{click('Clear generated data');storage['pin:1']=true;click('Permanently clear');});
 await run();assert.equal(records.size,1);assert.match(messages.at(-1),/pin changed/);
});
test('a stale snapshot or foreign key cannot clear a different build',async()=>{
 add('1','draft');const keys=await generatedBrainKeys('1');add('1','build');add('2','draft');
 await assert.rejects(clearReviewedBrain('1',keys),/changed/);
 await assert.rejects(clearReviewedBrain('2',keys),/changed/);assert.equal(records.size,3);
});
test('a newer checkpoint under the same key invalidates confirmation',async()=>{
 add('1','progress',{updatedAt:'first'});
 choices.push(click=>{
  click('Clear generated data');add('1','progress',{updatedAt:'second'});click('Permanently clear');
 });
 await run();assert.equal(records.get(id('1','progress')).updatedAt,'second');
 assert.match(messages.at(-1),/build changed/);
});

test('manual Delete Brain is course-scoped, confirms pinned courses and preserves personal data',async()=>{
 const {deleteCourseBrain}=await import('../extension/brain-retention.js');
 for(const t of ['lesson','lesson-generation','focus','focus-preview','progress','active','build'])add('3',t);
 for(const t of ['study-ratings','exchange','study-recovery','selection','request-transport','local-original'])add('3',t);
 add('2','focus');storage['uniHubLearningMemory:3']=[{kind:'preference',text:'Keep me'}];
 const count=records.size;
 await deleteCourseBrain('3',async(name,n)=>{assert.equal(name,'Course 3');assert.equal(n,7);return null;});
 assert.equal(records.size,count);
 await deleteCourseBrain('3',async()=>({archive:false}));
 assert.equal(records.size,count-7);
 assert.deepEqual(await generatedBrainKeys('3'),[]);
 assert.ok(records.has(id('2','focus')));
 assert.equal(storage['uniHubLearningMemory:3'][0].text,'Keep me');
});
test('manual deletion refuses a concurrent lecture and a superseded checkpoint',async()=>{
 const {deleteCourseBrain}=await import('../extension/brain-retention.js');
 add('3','progress',{updatedAt:'original'});
 const confirm=()=>({archive:false});
 await navigator.locks.request('uni-hub-brain-lesson:3',()=>assert.rejects(deleteCourseBrain('3',confirm),/busy/));
 await assert.rejects(deleteCourseBrain('3',()=>{add('3','progress',{updatedAt:'changed'});return confirm();}),/changed/);
 assert.equal(records.size,1);
});
test('the Delete Brain dialog defaults to browser-only and closing it never clears data',async()=>{
 const {deleteCourseBrain}=await import('../extension/brain-retention.js');
 add('3','focus');
 choices.push('escape','Cancel','Delete Brain');
 await deleteCourseBrain('3');assert.equal(records.size,1);
 await deleteCourseBrain('3');assert.equal(records.size,1);
 await deleteCourseBrain('3');assert.equal(records.size,0);
 assert.equal(dialogs.length,3);
});
