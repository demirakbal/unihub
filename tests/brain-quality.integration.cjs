// Isolated browser + real module/IndexedDB flow. Model and local-folder jobs are
// fixtures. Does not access the user's browser profile, helper or course files.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),http=require('node:http'),path=require('node:path');
(async()=>{
 const root=path.resolve(__dirname,'../extension'),jobs=new Map(),writes=new Map(),calls=[],originalReads=[];let registered=[],browser,server,malformedNextVerification=false;
 const model=body=>{
  const prompt=body.messages[0].content,d=JSON.parse(body.messages.slice(1).map(m=>m.content).join(''));calls.push({prompt,d});
  if(prompt.startsWith('Identify assessment'))return {sourceKeys:[],uncertainties:['Unknown scope']};
  if(prompt.startsWith('Understand this COMPLETE'))return {entries:[{title:d.material.title,content:d.units.map(u=>u.text).join('\n'),role:'lecture',weeks:[],topics:['Coordinates'],sources:d.units.map(u=>u.id),generatedExplanation:false}],omitted:'',coverage:d.units.map(u=>({id:u.id,decision:'keep',reason:'Evidence retained'})),needsReview:[]};
  if(prompt.startsWith('Independently verify')&&malformedNextVerification){malformedNextVerification=false;return {checks:d.units.map(u=>({unitId:u.id,status:'corrected',reason:'Synthetic missing correction'})),corrections:[],additions:[]};}
  if(prompt.startsWith('Independently verify'))return {checks:d.units.map(u=>({unitId:u.id,status:'verified',reason:'Matches original'})),corrections:[],additions:[]};
  if(prompt.startsWith('Connect the supplied')){const ids=d.entries?.map(e=>e.id)||[...new Set(d.cards.flatMap(c=>c.entryIds))];return {summary:'Coordinate conventions and their exceptions.',connections:[{text:'Directions have w=0; point normalization requires nonzero w.',entryIds:ids}],openQuestions:[]};}
  if(prompt.startsWith('Organize the COMPLETE'))return {materials:d.inventory.map(n=>({sourceKey:n.sourceKey,weeks:[],topics:['Coordinates'],role:'lecture',purpose:'Coordinate evidence'})),groups:[],overview:'Course navigation'};
  throw Error('Unexpected prompt '+prompt.slice(0,80));
 };
 try{
  server=http.createServer(async(req,res)=>{try{if(req.url==='/'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><title>Isolated quality fixture</title>');}const p=path.resolve(root,'.'+req.url);if(!p.startsWith(root+path.sep))throw Error();res.setHeader('Content-Type','text/javascript');res.end(await fs.readFile(p));}catch{res.writeHead(404);res.end();}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  browser=await chromium.launch({executablePath:'/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',headless:true});const context=await browser.newContext();
  await context.route('http://127.0.0.1:11435/**',async route=>{
   try{assert.ok(route.request().url().endsWith('/api/brain-job'));const r=route.request().postDataJSON();let result=jobs.get(r.id)||{state:'missing'};
    if(r.action==='start'){let data;
     if(r.route==='/api/chat')data={message:{content:JSON.stringify(model(r.body))}};
     else{const b=r.body;if(b.action==='catalogue')data={entries:registered.map(v=>({sourceKey:v.sourceKey,versionId:v.id,path:v.sourceKey+'.txt',fileHash:'fixture-hash'}))};
      else if(b.action==='read-source'){originalReads.push(b.sourceKey);const v=registered.find(x=>x.sourceKey===b.sourceKey&&x.id===b.versionId);assert.ok(v);data={hash:'fixture-hash',data:Buffer.from(v.text).toString('base64')};}
      else if(b.action==='derived-write'){writes.set(b.path,b.content);data={ok:true};}
      else if(b.action==='derived-inventory'){writes.set('Brain-contents.txt',b.content);data={ok:true};}
      else if(b.action==='derived-publish')data={ok:true};else throw Error('Unexpected folder action '+b.action);
     }result={state:'completed',result:data};jobs.set(r.id,result);
    }
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(result)});
   }catch(e){await route.fulfill({status:400,contentType:'application/json',body:JSON.stringify({error:e.message})});}
  });
  await context.addInitScript(()=>{const store={};const area={async get(keys){if(typeof keys==='string')return {[keys]:store[keys]};return {...store};},async set(values){Object.assign(store,values);},async remove(keys){for(const k of [keys].flat())delete store[k];}};window.chrome={storage:{local:area,session:area,onChanged:{addListener(){},removeListener(){}}},runtime:{getURL:p=>location.origin+'/'+p,onMessage:{addListener(){},removeListener(){}}}};});
  const page=await context.newPage();await page.exposeFunction('registerFixture',items=>{registered=items;});await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const first=await page.evaluate(async()=>{
   const mats=await import('/material-store.js'),{buildBrain}=await import('/brain-detailed.js');
   await chrome.storage.local.set({uniHubCoursesV1:{version:1,courses:[{courseKey:'991188',name:'Fixture'}]}});
   await mats.saveMaterial({courseKey:'991188',sourceKey:'lecture',title:'Coordinates',text:'A direction has w=0. Never divide a direction by w. '+ 'Supporting detail. '.repeat(650)+' LAST ORIGINAL EXCEPTION',kind:'local'});
   await window.registerFixture((await mats.listMaterials('991188')).map(i=>i.versions.at(-1)));
   const before=JSON.stringify(await mats.listMaterials('991188'));const build=await buildBrain('991188',['lecture'],'fixture');
   if(JSON.stringify(await mats.listMaterials('991188'))!==before)throw Error('Original store changed');
   const {indexBrain}=await import('/tutor-brain.js'),{organizedContext}=await import('/brain-context.js');const index=await indexBrain(await mats.listMaterials('991188'),'991188');
   const context=await organizedContext('991188','Directions coordinates',index);
   const {createCourseTools}=await import('/tutor-course-tools.js'),tool=createCourseTools({index,evidence:[],courseKey:'991188'});
   const note=await tool('read_brain_note',{entryId:build.entries[0].id});const original=await tool('read_saved_page',{documentId:note.documentId,page:1,visual:false});
   if(!original.text.includes('w=0'))throw Error('Original unavailable to tutor');
   if(!original.nextOffset)throw Error('Long original has no continuation');
   const rest=await tool('read_saved_excerpt',{documentId:note.documentId,page:1,offset:original.nextOffset});
   if(!rest.text.includes('LAST ORIGINAL EXCEPTION'))throw Error('Original tail is inaccessible');
   return {id:build.id,entries:build.entries.length,policy:build.qualityPolicy,connections:context.courseUnderstanding.connections.length,checked:Object.keys(build.verification.documents).length};
  });
  assert.equal(first.entries,1);assert.equal(first.connections,1);assert.equal(first.checked,1);assert.ok([...writes.keys()].some(k=>k.endsWith('Original-verification.json')));
  const before=calls.length;
  await page.evaluate(async()=>{const {buildBrain}=await import('/brain-detailed.js');await buildBrain('991188',['lecture'],'fixture');});assert.equal(calls.length,before,'Complete build reuses all model work');
  const oldReadCount=originalReads.filter(k=>k==='lecture').length;
  const second=await page.evaluate(async()=>{const mats=await import('/material-store.js');await mats.saveMaterial({courseKey:'991188',sourceKey:'practice',title:'Practice',text:'Explain why a direction has w=0.',kind:'local'});await window.registerFixture((await mats.listMaterials('991188')).map(i=>i.versions.at(-1)));return (await(await import('/brain-detailed.js')).buildBrain('991188',['lecture','practice'],'fixture')).entries.length;});
  assert.equal(second,2);
  assert.equal(originalReads.filter(k=>k==='lecture').length,oldReadCount,'Adding a new source must not read an unchanged original again');
  assert.equal(calls.filter(c=>c.prompt.startsWith('Independently verify')&&c.d.material.sourceKey==='lecture').length,1,'Adding a document preserves verified findings for unchanged originals');
  const previousActive=await page.evaluate(async()=> (await(await import('/brain-state.js')).getBrainRecord('991188','active','current')).id);
  malformedNextVerification=true;
  await assert.rejects(page.evaluate(async()=>{const mats=await import('/material-store.js');await mats.saveMaterial({courseKey:'991188',sourceKey:'new',title:'New example',text:'A point can use w=1.',kind:'local'});await window.registerFixture((await mats.listMaterials('991188')).map(i=>i.versions.at(-1)));await(await import('/brain-detailed.js')).buildBrain('991188',['lecture','practice','new'],'fixture');}),/no supported correction/);
  assert.equal(await page.evaluate(async()=> (await(await import('/brain-state.js')).getBrainRecord('991188','active','current')).id),previousActive,'Failed verification preserves previous active Brain');
  const readingsBeforeResume=calls.filter(c=>c.prompt.startsWith('Understand this COMPLETE')).length;
  await page.evaluate(async()=>{await(await import('/brain-detailed.js')).buildBrain('991188',['lecture','practice','new'],'fixture');});
  assert.equal(calls.filter(c=>c.prompt.startsWith('Understand this COMPLETE')).length,readingsBeforeResume,'Resume repairs verification without repeating document reads');
  const priorReads=originalReads.filter(k=>k==='lecture').length;
  const updated=await page.evaluate(async()=>{
   const mats=await import('/material-store.js'),items=await mats.listMaterials('991188'),old=items.find(i=>i.sourceKey==='lecture').versions.at(-1);
   await mats.saveMaterial(old,{forceVersion:true,restoreVersion:true});
   const current=await mats.listMaterials('991188'),revised=current.find(i=>i.sourceKey==='lecture');
   if(revised.versions.length!==2||revised.versions.at(-1).id===old.id)throw Error('Explicit revision did not preserve old version and create a new one');
   await window.registerFixture(current.map(i=>i.versions.at(-1)));
   return (await(await import('/brain-detailed.js')).buildBrain('991188',['lecture','practice','new'],'fixture')).entries.length;
  });
  assert.match(writes.get('Brain-contents.txt'),/Included/);assert.doesNotMatch(writes.get('Brain-contents.txt'),/Updated — waiting/);
  assert.equal(updated,3);assert.ok(originalReads.filter(k=>k==='lecture').length>priorReads,'Explicit update rereads the original');
  console.log('PASS malformed verification preserves active Brain and repairs on Resume without repeating readings.');
  console.log('PASS isolated full build, publication, tutor note/original access, unchanged rebuild, incremental source addition. Simulated model only.');
 }finally{await browser?.close();await new Promise(r=>server?server.close(r):r());}
})().catch(e=>{console.error(e);process.exitCode=1;});
