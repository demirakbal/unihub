// Isolated acceptance test: real UI/IndexedDB/folder helper; simulated Chrome and ChatGPT.
// Never connects to the user's Brave profile, native helper, ChatGPT account or Brain folders.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),http=require('node:http'),path=require('node:path'),os=require('node:os');
(async()=>{
 const root=path.resolve(__dirname,'../extension'),home=await fs.mkdtemp(path.join(os.tmpdir(),'unihub-brain-acceptance-'));
 process.env.HOME=home;await fs.mkdir(path.join(home,'Desktop'));
 const {brainFolderAction}=await import('../tutor-host/brain-folders.mjs');
 const pdf=makePDF(150);
 const errors=[],calls=[],course='991123',other='991124';let browser,server,failPublish=false,pausedCalls=0;
 const jsonReply=data=>({status:200,contentType:'application/json',body:JSON.stringify(data)});
 try{
  server=http.createServer(async(req,res)=>{try{
   if(req.url==='/fixture.html'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><title>Isolated Brain test</title>');}
   if(req.url==='/short.pdf'){res.setHeader('Content-Type','application/pdf');return res.end(makePDF(4));}
   if(req.url==='/fixture.pdf'){res.setHeader('Content-Type','application/pdf');return res.end(pdf);}
   if(req.url==='/brain-builder-baseline.js'){res.setHeader('Content-Type','text/javascript');return res.end(await fs.readFile(path.resolve(__dirname,'fixtures/brain-builder-sections.js')));}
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
    if(payload.material?.sourceKey==='paused'&&instruction.startsWith('Read every supplied section')&&++pausedCalls===2)throw Error('Synthetic interruption after the first saved batch');
    calls.push({instruction,payload,files:body.messages.flatMap(m=>m.files||[]),imageCount:body.messages.reduce((n,m)=>n+(m.images?.length||0),0)});
    if(instruction.startsWith('Analyze these related short assessment PDFs'))value={documents:payload.documents.map(d=>({sourceKey:d.sourceKey,entries:[{title:d.material.title,content:d.units.map(u=>u.text).join('\n'),role:'past paper',weeks:[],topics:['Projection'],sources:d.units.map(u=>u.id),generatedExplanation:false}],omitted:'',coverage:d.units.map(u=>({id:u.id,decision:'keep',reason:'Question evidence retained.'})),needsReview:[],questionCoverage:d.questionAnchors.map(a=>({...a,entryIndexes:[0]}))}))};
    else if(instruction.startsWith('Identify assessment'))value={sourceKeys:[],uncertainties:['Synthetic scope unknown']};
    else if(instruction.startsWith('Understand this COMPLETE')){const units=payload.units||payload.outline;value={entries:[{title:payload.material.title,content:payload.units?payload.units.map(u=>u.text).join('\n'):(payload.readings||[]).flatMap(r=>r.entries.map(e=>e.content)).join('\n'),role:'lecture',weeks:['Week 1'],topics:['Vectors'],sources:units.map(u=>u.id),generatedExplanation:false}],omitted:'',coverage:units.map(u=>({id:u.id,decision:'keep',reason:'Study evidence retained.'})),needsReview:[]};}
    else if(instruction.startsWith('Read every supplied section'))value={sections:payload.sections.map(s=>({id:s.id,decision:'keep',reason:'Retain distinct skill.',entries:[{title:payload.material.title,content:s.units.map(u=>u.text).join('\n')||'Original page evidence.',role:'lecture',weeks:[],topics:['Projection'],sources:s.units.map(u=>u.id),generatedExplanation:false}],omitted:''}))};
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
  const result=await page.evaluate(async course=>{
   const mats=await import('/material-store.js'),chats=await import('/chat-store.js'),state=await import('/brain-state.js');
   await chrome.storage.local.set({uniHubCoursesV1:{version:1,courses:[{courseKey:course,name:'Document architecture comparison'}]}});
   const blob=await(await fetch('/fixture.pdf')).blob();
   await mats.saveMaterial({courseKey:course,sourceKey:'lecture',title:'Lecture.pdf',fileName:'Lecture.pdf',mime:'application/pdf',kind:'local',blob});
   const chat=await chats.createChat(course);await chats.appendMessage(course,chat.id,{id:'old-user',role:'user',text:'Continue from my previous quiz.',createdAt:'2026-10-01T00:00:00Z'});
   const chatBefore=JSON.stringify(await chats.listChats(course));
   let start=performance.now();const old=await(await import('/brain-builder-baseline.js')).buildBrain(course,['lecture'],'fixture-key');const oldMs=performance.now()-start;
   const oldDraft=JSON.stringify(await state.getBrainRecord(course,'draft',old.signature));
   const materialBefore=JSON.stringify(await mats.listMaterials(course));
   start=performance.now();const current=await(await import('/brain-detailed.js')).buildBrain(course,['lecture'],'fixture-key');const newMs=performance.now()-start;
   if(JSON.stringify(await state.getBrainRecord(course,'draft',old.signature))!==oldDraft)throw Error('Old checkpoint changed');
   if(JSON.stringify(await mats.listMaterials(course))!==materialBefore)throw Error('Original metadata changed');
   if(JSON.stringify(await chats.listChats(course))!==chatBefore)throw Error('Old chat changed');
   const original=await mats.readMaterialFile((await mats.listMaterials(course))[0].versions.at(-1).fileId);
   const sameBytes=await original.arrayBuffer(),sourceBytes=await blob.arrayBuffer();
   if(new Uint8Array(sameBytes).some((b,i)=>b!==new Uint8Array(sourceBytes)[i]))throw Error('Original bytes changed');
   for(const fact of ['homogeneous','5 marks','w=0'])if(!current.entries.some(e=>e.content.toLowerCase().includes(fact)))throw Error('Missing exam fact: '+fact);
   const metrics=await state.getBrainRecord(course,'performance','requests');
   if(!metrics?.length||!metrics.every(m=>m.durationMs>=0&&m.wireBytes>0))throw Error('Missing safe request diagnostics');
   if(JSON.stringify(metrics).includes('Never divide by zero')||metrics.some(m=>'messages' in m||'images' in m||'content' in m))throw Error('Diagnostics contain source content');
   return {oldMs,newMs,oldEntries:old.entries.length,newEntries:current.entries.length,sections:current.batches.length,oldId:old.id,newId:current.id};
  },course);
  assert.equal(result.sections,150);assert.equal(result.oldEntries,150);assert.equal(result.newEntries,1);assert.notEqual(result.oldId,result.newId);
  const baseline=calls.filter(c=>c.instruction.startsWith('Read every supplied section')),documents=calls.filter(c=>(c.instruction.startsWith('Understand this COMPLETE')||c.instruction.startsWith('Connect the complete document')));
  assert.equal(baseline.length,5);assert.equal(documents.length,4);assert.equal(baseline.reduce((n,c)=>n+c.imageCount,0),150);
  assert.equal(documents[0].payload.outline.length,150);assert.ok(documents[0].payload.evidence,'Completed old readings are reconciled without re-reading the PDF');
  console.log('PASS comparison with simulated AI: 150 page notes -> one document summary; 5 baseline reading requests -> 4 bounded reconciliation requests; old checkpoints, chats, metadata and PDF bytes unchanged.',JSON.stringify(result));
  // Fresh document uses the actual whole-file transport rather than page images.
  const freshMs=await page.evaluate(async()=>{const store=await import('/material-store.js');await chrome.storage.local.set({uniHubCoursesV1:{version:1,courses:[{courseKey:'991125',name:'Fresh document'}]}});await store.saveMaterial({courseKey:'991125',sourceKey:'fresh',title:'Lecture.pdf',fileName:'Lecture.pdf',mime:'application/pdf',kind:'local',blob:await(await fetch('/fixture.pdf')).blob()});const start=performance.now();await(await import('/brain-detailed.js')).buildBrain('991125',['fresh'],'fixture-key');return performance.now()-start;});
  const whole=calls.filter(c=>c.files.length);assert.equal(whole.length,1);assert.equal(Buffer.compare(Buffer.from(whole[0].files[0].data,'base64'),pdf),0);assert.equal(whole[0].payload.units.length,150);assert.equal(whole[0].imageCount,0);
  await page.reload();
  const persisted=await page.evaluate(async()=>{const s=await import('/brain-state.js'),m=await import('/material-store.js');const a=await s.getBrainRecord('991125','active','current'),b=await s.getBrainRecord('991125','build',a.id);return {documents:b.documents,materials:(await m.listMaterials('991125')).length};});assert.equal(persisted.materials,1);assert.ok(persisted.documents.fresh);assert.deepEqual(errors,[]);
  console.log('LOCAL timings with simulated AI (not live model speed):',JSON.stringify({baselineMs:Math.round(result.oldMs),freshDocumentMs:Math.round(freshMs),resumedDocumentMs:Math.round(result.newMs)}));
  console.log('PASS full 150-page PDF bytes and page ledger sent once; document-level result survives reload; no browser errors.');
  const paused=await page.evaluate(async()=>{
   const mats=await import('/material-store.js'),state=await import('/brain-state.js');const course='991126';
   await chrome.storage.local.set({uniHubCoursesV1:{version:1,courses:[{courseKey:course,name:'Paused migration'}]}});
   await mats.saveMaterial({courseKey:course,sourceKey:'paused',title:'Lecture.pdf',fileName:'Lecture.pdf',mime:'application/pdf',kind:'local',blob:await(await fetch('/fixture.pdf')).blob()});
   try{await(await import('/brain-builder-baseline.js')).buildBrain(course,['paused'],'fixture-key');throw Error('Expected interruption');}catch(e){if(!e.message.includes('Synthetic interruption'))throw e;}
   const previous=(await state.brainRecords(course,'draft'))[0],before=JSON.stringify(previous);
   if(previous.batches.length!==32)throw Error('Expected 32 saved sections');
   const result=await(await import('/brain-detailed.js')).buildBrain(course,['paused'],'fixture-key');
   if(JSON.stringify(await state.getBrainRecord(course,'draft',previous.signature))!==before)throw Error('Paused old checkpoint changed');
   return {before:previous.batches.length,after:result.batches.length,content:result.entries.map(e=>e.content).join(' ')};
  });
  assert.equal(paused.before,32);assert.equal(paused.after,150);for(const fact of ['Homogeneous','5 marks','w=0'])assert.ok(paused.content.includes(fact));
  const resumedReads=calls.filter(c=>c.payload.material?.sourceKey==='paused'&&c.instruction.startsWith('Understand this COMPLETE')&&c.payload.units);
  assert.equal(resumedReads.reduce((n,c)=>n+c.payload.units.length,0),118);
  console.log('PASS migrated a real paused 32/150-section IndexedDB draft: read only remaining 118 sections, reconciled all 150, preserved old checkpoint byte-for-byte.');

  const groupStart=calls.length;
  const grouped=await page.evaluate(async()=>{
   const mats=await import('/material-store.js'),chats=await import('/chat-store.js');const course='991127';
   await chrome.storage.local.set({uniHubCoursesV1:{version:1,courses:[{courseKey:course,name:'Grouped exams fixture'}]}});
   const original=await(await fetch('/short.pdf')).blob();
   for(const [sourceKey,fileName]of [['exam','CGexam2025.pdf'],['solution','CGexam2025Sol.pdf']])await mats.saveMaterial({courseKey:course,sourceKey,title:fileName,fileName,mime:'application/pdf',kind:'local',blob:original});
   const chat=await chats.createChat(course);await chats.appendMessage(course,chat.id,{id:'old-exam-chat',role:'user',text:'Keep my quiz checkpoint.',createdAt:'2026-10-01T00:00:00Z'});
   const before=JSON.stringify(await chats.listChats(course));
   const originals=await mats.listMaterials(course),beforeMaterials=JSON.stringify(originals.map(m=>({sourceKey:m.sourceKey,versions:m.versions.map(v=>({id:v.id,fileId:v.fileId,title:v.title,userContext:v.userContext}))})));
   const result=await(await import('/brain-detailed.js')).buildBrain(course,['exam','solution'],'fixture-key');
   if(JSON.stringify(await chats.listChats(course))!==before)throw Error('Grouping changed old chats');
   const after=await mats.listMaterials(course);
   if(JSON.stringify(after.map(m=>({sourceKey:m.sourceKey,versions:m.versions.map(v=>({id:v.id,fileId:v.fileId,title:v.title,userContext:v.userContext}))})))!==beforeMaterials)throw Error('Grouping changed original versions');
   const expected=new Uint8Array(await original.arrayBuffer());for(const m of after){const saved=new Uint8Array(await(await mats.readMaterialFile(m.versions.at(-1).fileId)).arrayBuffer());if(saved.length!==expected.length||saved.some((b,i)=>b!==expected[i]))throw Error('Grouping changed PDF bytes');}
   return {documents:Object.keys(result.documents).length,sections:result.batches.length,sources:result.entries.map(e=>e.sourceKey)};
  });
  assert.equal(grouped.documents,2);assert.equal(grouped.sections,8);assert.deepEqual(grouped.sources.sort(),['exam','solution']);
  assert.equal(calls.slice(groupStart).filter(c=>c.instruction.startsWith('Analyze these related short')).length,1);
  assert.equal(calls.slice(groupStart).filter(c=>c.instruction.startsWith('Understand this COMPLETE')).length,0);
  console.log('PASS related exam and solution: one model request, two separately source-linked documents, all eight pages, existing chats and originals unchanged.');

 }finally{await browser?.close();if(server)await new Promise(r=>server.close(r));await fs.rm(home,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
function makePDF(count){
 const objects=['<< /Type /Catalog /Pages 2 0 R >>',`<< /Type /Pages /Count ${count} /Kids [${Array.from({length:count},(_,i)=>`${4+i*2} 0 R`).join(' ')}] >>`,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
 for(let i=0;i<count;i++){const text=i===0?'Homogeneous coordinates establish projection.':i===74?'Exam requirement: show perspective division. 5 marks.':i===149?'For direction vectors w=0. Never divide by zero.':`Projection example ${i+1}.`;
 const stream=`BT /F1 14 Tf 40 700 Td (${text}) Tj ET`;
 objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5+i*2} 0 R >>`,`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);}
 let result='%PDF-1.4\n',offsets=[0];for(let i=0;i<objects.length;i++){offsets.push(Buffer.byteLength(result));result+=`${i+1} 0 obj\n${objects[i]}\nendobj\n`;}
 const xref=Buffer.byteLength(result);result+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Root 1 0 R /Size ${objects.length+1} >>\nstartxref\n${xref}\n%%EOF`;return Buffer.from(result);
}
