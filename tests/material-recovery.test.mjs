import test from 'node:test';
import assert from 'node:assert/strict';
import {pendingOriginals,finishPending,importSummary} from '../extension/material-recovery.js';
import {STAGING} from '../extension/desktop-originals.js';
import {connectBrain} from '../extension/brain-client.js';
import fs from 'node:fs/promises';

test('29 pending files and one Brightspace 404 are different outcomes',async()=>{
 const active=Array.from({length:29},(_,i)=>({sourceKey:'s'+i,versions:[{id:'v'+i,...(i%2?{storage:STAGING}:{})}]}));
 const records=active.filter((_,i)=>!(i%2)).map(i=>({id:i.sourceKey,value:{versionId:i.versions[0].id,status:'pending'}}));
 records.push({id:'archived',value:{versionId:'v',status:'pending'}},{id:'changed',value:{versionId:'old',status:'pending'}});
 active.push({sourceKey:'changed',versions:[{id:'new'}]});
 const keys=[...pendingOriginals(active,records)];
 assert.equal(keys.length,29);
 const result=importSummary({added:0,updated:0,unchanged:0,missing:1,pending:keys.length,failed:0});
 assert.equal(result.error,true);assert.match(result.message,/29 saved in browser, pending on Desktop/);
 assert.match(result.message,/1 unavailable on Brightspace \(404\)/);
 assert.doesNotMatch(result.message,/30 failed|now Build Brain/);
 const calls=[];
 const finished=await finishPending(keys,{save:async k=>calls.push(k),finish:async()=>calls.push('finish')});
 assert.equal(finished.done,29);assert.deepEqual(calls,[...keys,'finish']);
 assert.deepEqual(finished.errors,[]);
});
test('a stopped recovery flushes inventory and leaves the rest untouched',async()=>{
 const calls=[];const result=await finishPending(['s1','s2'],{save:async k=>calls.push(k),finish:async()=>calls.push('finish')},{stopped:()=>calls.length>0});
 assert.deepEqual(calls,['s1','finish']);assert.equal(result.done,1);
});
test('a shared helper failure stops the queue, while isolated file failures leave other saves possible',async()=>{
 const calls=[];const result=await finishPending(['bad','good','broken','untouched'],{
  save:async key=>{calls.push(key);if(key==='bad')throw Error('Desktop file changed');if(key==='broken')throw Error('helper unavailable');},
  finish:async()=>calls.push('finish')
 });
 assert.deepEqual(calls,['bad','good','broken','finish']);assert.equal(result.done,1);assert.equal(result.errors.length,2);
});
test('outdated helper blocks Add all before Brightspace or any local write',async t=>{
 const source=await fs.readFile(new URL('../extension/materials.js',import.meta.url),'utf8');
 const block=source.slice(source.indexOf("$('material-add-all').onclick="),source.indexOf("$('material-build-brain').onclick="));
 const check=source.slice(source.indexOf('async function checkFolderHelper()'),source.indexOf('function nameFetchedFiles()'));
 const calls=[],button={};
 const globals={chrome:{runtime:{sendMessage:async m=>{calls.push(m.action);return {state:'stopped',protocolVersion:29,brainFolders:true,brainJobs:true,bridgeKey:'old'};}},permissions:{contains:async()=>calls.push('brightspace')}},document:{documentElement:{dataset:{}}}};
 Object.assign(globalThis,globals);t.after(()=>{for(const k of Object.keys(globals))delete globalThis[k];});
 const stubs={$:()=>button,courseKey:'991',setBusy:()=>{},render:()=>{},say:(text,error)=>{if(error)calls.push(text);},connectBrain,requestCache:new Map(),refreshSaved:async()=>[],localSaveBatch:()=>calls.push('write')};
 const run=new Function(...Object.keys(stubs),'let busy=false,stopping=false,requestCacheSize=0,saved,batchTabId,collectionController;'+check+block+'return $("material-add-all").onclick();');
 await run(...Object.values(stubs));
 assert.equal(calls.length,2);assert.equal(calls[0],'status');assert.match(calls[1],/brave:\/\/extensions/);
});
