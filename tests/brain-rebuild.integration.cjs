// Isolated acceptance test: real UI/IndexedDB/folder helper; simulated Chrome and ChatGPT.
// Never connects to the user's Brave profile, native helper, ChatGPT account or Brain folders.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),http=require('node:http'),path=require('node:path'),os=require('node:os');
(async()=>{
 const root=path.resolve(__dirname,'../extension'),home=await fs.mkdtemp(path.join(os.tmpdir(),'unihub-brain-acceptance-'));
 process.env.HOME=home;await fs.mkdir(path.join(home,'Desktop'));
 const {brainFolderAction}=await import('../tutor-host/brain-folders.mjs');
 const errors=[],calls=[],course='991123',other='991124';let browser,server,failPublish=false;
 const jsonReply=data=>({status:200,contentType:'application/json',body:JSON.stringify(data)});
 try{
  server=http.createServer(async(req,res)=>{try{
   if(req.url==='/fixture.html'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><title>Isolated Brain test</title>');}
   const file=path.resolve(root,'.'+req.url.split('?')[0]);if(!file.startsWith(root+path.sep))throw Error('Invalid path');
   res.setHeader('Content-Type',/\.m?js$/.test(file)?'text/javascript':file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':'application/octet-stream');res.end(await fs.readFile(file));
  }catch{res.writeHead(404);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const origin=`http://127.0.0.1:${server.address().port}`;
  browser=await chromium.launch({executablePath:'/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',headless:true});
  const context=await browser.newContext();
  await context.route('http://127.0.0.1:11435/**',async route=>{try{
   const request=route.request(),body=request.postDataJSON()||{};
   if(request.url().endsWith('/api/brain')){
    if(failPublish&&body.action==='derived-publish'){failPublish=false;throw Error('Synthetic interrupted publication');}
    return route.fulfill(jsonReply(await brainFolderAction(body)));
   }
   if(request.url().endsWith('/api/chat')){
    const instruction=body.messages[0].content,payload=JSON.parse(body.messages.slice(1).map(m=>m.content).join(''));let value;
    calls.push({instruction,payload});
    if(instruction.startsWith('Identify assessment'))value={sourceKeys:[],uncertainties:['Synthetic scope unknown']};
    else if(instruction.startsWith('Understand this COMPLETE')){const units=payload.units||payload.outline;value={entries:[{title:payload.material.title,content:payload.units?payload.units.map(u=>u.text).join('\n'):'Document reconciliation of saved evidence.',role:'lecture',weeks:['Week 1'],topics:['Vectors'],sources:units.map(u=>u.id),generatedExplanation:false}],omitted:'',coverage:units.map(u=>({id:u.id,decision:'keep',reason:'Study evidence retained.'})),needsReview:[]};}
    else if(instruction.startsWith("Connect the complete document"))value={groups:[{title:payload.material.title,summary:payload.evidence.map(e=>e.content).join('\n'),evidenceIds:payload.evidence.map(e=>e.evidenceId)}],needsReview:[]};
    else if(instruction.startsWith('Organize the COMPLETE'))value={materials:payload.inventory.map(n=>({sourceKey:n.sourceKey,weeks:['Week 1'],topics:['Vectors'],role:'lecture',purpose:'Study the retained source.'})),groups:payload.inventory.length?[{title:'Week 1',kind:'week',sourceKeys:payload.inventory.map(n=>n.sourceKey),description:'Retained course originals.'}]:[],overview:'Coordinator for retained originals.'};
    else if(instruction.startsWith('Connect these knowledge'))value={text:'Study the retained entries and their original sources.'};
    else if(instruction.startsWith('Extract personal study memory'))value={learning:{plan:null,steps:[],checkpoint:null,quizzes:[]},summary:'The student requested vector practice.',notes:[{kind:'question',topic:'Vector practice',text:'The student requested practice.',status:'discussed',basis:'discussion',userQuote:payload.prompt,answerQuote:''}]};
    else throw Error('Unexpected model prompt: '+instruction.slice(0,60));
    const data={message:{content:JSON.stringify(value)}};
    return route.fulfill(body.brainProgress?{status:200,contentType:'application/x-ndjson',body:JSON.stringify({type:'progress'})+'\n'+JSON.stringify({type:'result',status:200,data})+'\n'}:jsonReply(data));
   }
   return route.fulfill(jsonReply({state:'running',signedIn:true,protocolVersion:30,brainFolders:true}));
  }catch(error){return route.fulfill({...jsonReply({error:error.message}),status:409});}});
  await context.addInitScript(()=>{
   const listeners=[],read=key=>JSON.parse(localStorage.getItem(key)||'{}');
   const makeStore=key=>({async get(keys){const data=read(key);if(keys===null)return data;if(Array.isArray(keys))return Object.fromEntries(keys.map(k=>[k,data[k]]));if(typeof keys==='object')return {...keys,...data};return {[keys]:data[keys]};},async set(values){const data=read(key),changes={};for(const[k,v]of Object.entries(values)){changes[k]={oldValue:data[k],newValue:v};data[k]=v;}localStorage.setItem(key,JSON.stringify(data));if(key==='fixtureChrome')for(const listener of listeners)listener(changes,'local');},async remove(keys){const data=read(key);for(const k of [keys].flat())delete data[k];localStorage.setItem(key,JSON.stringify(data));}});
   window.chrome={storage:{local:makeStore('fixtureChrome'),session:makeStore('fixtureSession'),onChanged:{addListener(fn){listeners.push(fn);},removeListener(){}}},runtime:{getURL:p=>location.origin+'/'+p,onMessage:{addListener(){},removeListener(){}},async sendMessage(){if(localStorage.getItem('fixtureOffline')==='yes')return {state:'stopped',message:'Synthetic offline helper'};return {state:'running',signedIn:true,bridgeKey:'fixture-key',brainFolders:true,protocolVersion:30};}},permissions:{async contains(){return true;},async request(){return true;},onAdded:{addListener(){}},onRemoved:{addListener(){}}},tabs:{async query(){return [];},async create(){return {id:1};}}};
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/fixture.html');
  await page.evaluate(async({course,other})=>{
   const materials=await import('/material-store.js'),chats=await import('/chat-store.js'),state=await import('/brain-state.js');
   await chrome.storage.local.set({uniHubCoursesV1:{version:1,imported:true,courses:[{courseKey:course,name:'Synthetic Brain Test',url:'https://brightspace.rug.nl/d2l/home/'+course,pinned:true},{courseKey:other,name:'Other Synthetic Course',url:'https://brightspace.rug.nl/d2l/home/'+other,pinned:false}]},['workspace:'+course]:{notes:[{id:'keep-note',title:'Keep note',text:'Personal note must survive'}]},'fixture-unrelated':{keep:true}});
   for(const[key,title,text]of [['remove-me','TEMP DELETE FIXTURE.txt','Only this temporary source will be deleted.'],['keep-me','Retained lecture.txt','Vectors have magnitude and direction.'],['unselected','Unselected reading.txt','This original remains in the library but outside the build.']])await materials.saveMaterial({courseKey:course,sourceKey:key,title,fileName:title,blob:new Blob([text],{type:'text/plain'}),text,mime:'text/plain',textExtracted:true,kind:'local'});
   await materials.saveMaterial({courseKey:other,sourceKey:'other-source',title:'Other course.txt',text:'Unrelated material must survive.',kind:'local'});
   for(const key of [course,other]){const c=await chats.createChat(key);await chats.appendMessage(key,c.id,{id:'old-user-'+key,role:'user',text:'I need more vector practice.',createdAt:'2026-10-01T10:00:00Z'});await chats.appendMessage(key,c.id,{id:'old-answer-'+key,role:'assistant',text:'Let us work through vectors.',createdAt:'2026-10-01T10:01:00Z'});}
   const {syncStudyHistory}=await import('/brain-memory.js');await syncStudyHistory(course,'fixture-key');
   const {buildBrain}=await import('/brain-detailed.js');await buildBrain(course,['remove-me','keep-me'],'fixture-key');
   const {syncDesktopBrain}=await import('/desktop-brain.js');await syncDesktopBrain(other,'fixture-key');
   window.fixtureBaseline={chats:JSON.stringify(await chats.listChats(course)),otherChats:JSON.stringify(await chats.listChats(other)),materials:JSON.stringify(await materials.listMaterials(course)),otherMaterials:JSON.stringify(await materials.listMaterials(other)),settings:await chrome.storage.local.get(['workspace:'+course,'fixture-unrelated','uniHubCoursesV1']),active:await state.getBrainRecord(course,'active','current')};
   await state.putBrainRecord(course,'fixture','baseline',window.fixtureBaseline);
  },{course,other});
  const snapshot=await brainFolderAction({courseKey:course,courseName:'Synthetic Brain Test',action:'scan'}),otherSnapshot=await brainFolderAction({courseKey:other,courseName:'Other Synthetic Course',action:'scan'});
  assert.equal(snapshot.files.length,3);const hashes=new Map(snapshot.entries.map(e=>[e.sourceKey,snapshot.files.find(f=>f.path===e.path).hash]));
  await page.goto(origin+'/hub.html#course/'+course);await page.waitForFunction(()=>!document.documentElement.dataset.startup,{timeout:45000});
  await page.locator('#tutor-brain').evaluate(e=>e.open=true);
  await page.getByText('Local Path:',{exact:false}).waitFor();
  const row=page.locator('.brain-item').filter({has:page.locator('strong',{hasText:'TEMP DELETE FIXTURE.txt'})});
  await row.getByRole('button',{name:'Delete TEMP DELETE FIXTURE.txt from Tutor’s brain',exact:true}).click();
  await row.getByRole('button',{name:'Delete material',exact:true}).click();
  await page.evaluate(async course=>{const m=await import('/brain-maintenance.js');const deadline=Date.now()+45000;while(Date.now()<deadline){const value=await m.brainUpdateState(course);if(value?.status==='complete')return;if(value?.status==='pending'&&value.message.includes('pending:'))throw Error(value.message);await new Promise(r=>setTimeout(r,50));}throw Error('Timed out waiting for completed deletion rebuild');},course);
  const verify=async()=>page.evaluate(async({course,other})=>{
   const mats=await import('/material-store.js'),chats=await import('/chat-store.js'),state=await import('/brain-state.js'),desktop=await import('/desktop-brain.js');
   const baseline=await state.getBrainRecord(course,'fixture','baseline'),active=await state.getBrainRecord(course,'active','current'),build=await state.getBrainRecord(course,'build',active.id);
   return {baseline,chats:JSON.stringify(await chats.listChats(course)),otherChats:JSON.stringify(await chats.listChats(other)),materials:JSON.stringify(await mats.listMaterials(course)),otherMaterials:JSON.stringify(await mats.listMaterials(other)),settings:await chrome.storage.local.get(['workspace:'+course,'fixture-unrelated','uniHubCoursesV1']),included:(await desktop.courseBrainItems(course)).map(i=>i.sourceKey).sort(),build,maintenance:await state.getBrainRecord(course,'maintenance','deletion')};
  },{course,other});
  let result=await verify();assert.equal(result.chats,result.baseline.chats);assert.equal(result.otherChats,result.baseline.otherChats);assert.equal(result.materials,result.baseline.materials);assert.equal(result.otherMaterials,result.baseline.otherMaterials);assert.deepEqual(result.settings,result.baseline.settings);assert.deepEqual(result.included,['keep-me','unselected']);assert.notEqual(result.build.id,result.baseline.active.id);assert.deepEqual(result.build.sources.map(s=>s.sourceKey),['keep-me']);assert.deepEqual(result.build.coordinator.materials.map(s=>s.sourceKey),['keep-me']);assert.equal(result.build.studyExchanges.length,1);
  let after=await brainFolderAction({courseKey:course,courseName:'Synthetic Brain Test',action:'scan'});
  assert.equal(after.files.length,2);for(const entry of after.entries)assert.equal(after.files.find(f=>f.path===entry.path).hash,hashes.get(entry.sourceKey));
  assert.deepEqual((await brainFolderAction({courseKey:other,courseName:'Other Synthetic Course',action:'scan'})).files,otherSnapshot.files);
  const archives=await fs.readdir(path.join(home,'Desktop/Uni Hub Brains/.unihub-trash',course));assert.equal(archives.length,1);
  assert.ok(calls.some(c=>c.payload.STUDY_HISTORY?.length===1&&c.payload.inventory?.length===1));
  console.log('PASS UI deletion -> new published Brain; remaining originals unchanged; previous chats, notes, settings and other course unchanged; deleted original archived; old chats included.');
  await page.reload();await page.waitForFunction(()=>!document.documentElement.dataset.startup,{timeout:45000});result=await verify();assert.equal(result.chats,result.baseline.chats);assert.deepEqual(result.included,['keep-me','unselected']);console.log('PASS reload retains rebuilt Brain, remaining materials and old chats.');
  // Failure after deletion must retain a retryable job and a usable prior Brain.
  await page.evaluate(()=>localStorage.setItem('fixtureOffline','yes'));
  const offline=await page.evaluate(async course=>{try{await(await import('/brain-maintenance.js')).deleteAndUpdateBrain(course,'unselected');return 'unexpected success';}catch(e){return e.message;}},course);assert.match(offline,/pending.*Synthetic offline/);
  await page.reload();await page.waitForFunction(()=>!document.documentElement.dataset.startup,{timeout:45000});await page.evaluate(()=>localStorage.removeItem('fixtureOffline'));
  await page.evaluate(async course=>(await import('/brain-maintenance.js')).resumeBrainUpdate(course),course);result=await verify();assert.equal(result.chats,result.baseline.chats);assert.equal(result.maintenance.status,'complete');assert.deepEqual(result.included,['keep-me']);console.log('PASS offline deletion survives reload and Resume completes without losing chats.');
  // Publication interruption, then final selected original removal -> valid empty build.
  failPublish=true;
  const interrupted=await page.evaluate(async course=>{try{await(await import('/brain-maintenance.js')).deleteAndUpdateBrain(course,'keep-me');return 'unexpected success';}catch(e){return e.message;}},course);assert.match(interrupted,/Synthetic interrupted publication/);
  await page.reload();await page.waitForFunction(()=>!document.documentElement.dataset.startup,{timeout:45000});
  await page.evaluate(async course=>(await import('/brain-maintenance.js')).resumeBrainUpdate(course),course);result=await verify();assert.equal(result.chats,result.baseline.chats);assert.deepEqual(result.included,[]);assert.deepEqual(result.build.sources,[]);assert.deepEqual(result.build.coordinator.materials,[]);assert.equal(result.maintenance.status,'complete');
  console.log('PASS interrupted publication resumes; last selected original removal publishes empty coordinator while retaining study history and chats.');
  assert.deepEqual(errors,[]);console.log('PASS no browser JavaScript errors.');
 }finally{await browser?.close();if(server)await new Promise(r=>server.close(r));await fs.rm(home,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
