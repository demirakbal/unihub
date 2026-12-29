import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

// Run the real panel with no browser profile, native helper, model or live files.
class Element extends EventTarget{
 constructor(tag){super();this.tag=tag;this.children=[];}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 setAttribute(name,value){this[name]=value;}
 removeAttribute(name){delete this[name];}
 showModal(){this.open=true;}
 close(){this.open=false;this.dispatchEvent(new Event('close'));}
 remove(){}
 focus(){}
 all(tag){return [this,...this.children.flatMap(n=>n instanceof Element?n.all(tag):[])].filter(n=>n.tag===tag);}
}
test('partial build restores coverage decisions and final time even without an interval tick',async t=>{
 const body=new Element('body');
 globalThis.document={body,createElement:name=>new Element(name)};
 const items=['Link to Schedule','a.zip','b.zip','Exam.pdf'].map((title,i)=>({sourceKey:'s'+i,versions:[{title,id:'v'+i,...(!i?{reference:'https://example.org/'}:{fileId:i})}]}));
 const state={progress:{mode:'focused',phase:'partial',algorithm:'course-map-5',generation:'a',elapsedMs:177000,stats:{done:216,groups:222},gaps:[{title:'a.zip',reason:'Check images'}]}};
 globalThis.panelFixture={
  courseBrainItems:async()=>items,
  getBrainRecord:async(c,t)=>state[t],
  putBrainRecord:async(c,t,k,value)=>{state[t]=value;},
  connectBrain:async()=>'fixture',deleteCourseBrain:assert.fail,confirmDialog:assert.fail,
  CORE_LIMIT:1200000,
  buildBrain:async(c,ids,k,options)=>{
   assert.deepEqual(options.practiceVersions,['v2']);
   state.progress={...state.progress,started:options.started,elapsedMs:215085,gaps:[{title:'Exam.pdf',page:53,reason:'Missing visual description'}]};
   options.onBuildProgress(state.progress);
   return {status:'partial',unavailable:state.progress.gaps};
  }
 };
 const stubs={'./brain-retention.js':'deleteCourseBrain','./confirm-dialog.js':'confirmDialog',
  './brain-state.js':'getBrainRecord,putBrainRecord','./desktop-brain.js':'courseBrainItems',
  './brain-client.js':'connectBrain','./brain-builder.js':'CORE_LIMIT,buildBrain'};
 const hook=registerHooks({resolve(name,context,next){
  if(context.parentURL?.endsWith('/brain-panel.js')&&Object.hasOwn(stubs,name)){
   return {url:'data:text/javascript,'+encodeURIComponent('export const {'+stubs[name]+'}=globalThis.panelFixture;'),shortCircuit:true};
  }
  return next(name,context);
 }});
 t.after(()=>{hook.deregister();delete globalThis.panelFixture;delete globalThis.document;});
 const {showBrainBuilder}=await import('../extension/brain-panel.js');
 await showBrainBuilder('123');
 const dialog=body.children.at(-1),checks=dialog.all('fieldset')[0].all('input');
 assert.ok(dialog.all('span').some(e=>e.textContent.includes('Navigation only')));
 assert.equal(checks.length,2);checks[1].checked=true;
 await dialog.all('button').find(b=>b.textContent==='Resume build').onclick();
 assert.ok(dialog.all('p').some(e=>e.textContent==='This session · 3m 35s'));
 assert.ok(dialog.all('p').some(e=>e.textContent?.includes('Exam.pdf p. 53')));
 assert.equal(dialog.all('progress')[0].hidden,true);
 dialog.close();await showBrainBuilder('123');
 const reopened=body.children.at(-1);
 assert.deepEqual(reopened.all('fieldset')[0].all('input').map(e=>e.checked),[false,true]);
 assert.ok(reopened.all('p').some(e=>e.textContent==='Last session · 3m 35s'));
});
