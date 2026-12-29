// Real UI, IndexedDB and native filesystem helper in a disposable Brave profile.
// Deterministic simulated ChatGPT; no real profile, credentials, account or Brain touched.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),http=require('node:http'),path=require('node:path'),os=require('node:os');
(async()=>{
 const root=path.resolve(__dirname,'../extension'),home=await fs.mkdtemp(path.join(os.tmpdir(),'unihub-study-acceptance-'));
 process.env.HOME=home;await fs.mkdir(path.join(home,'Desktop'));
 const {brainFolderAction}=await import('../tutor-host/brain-folders.mjs');
 const course='992123',other='992124',errors=[],calls=[];let context,server,failMemory=false,recall=null;
 const date=d=>{const v=new Date();v.setDate(v.getDate()+d);return [v.getFullYear(),String(v.getMonth()+1).padStart(2,'0'),String(v.getDate()).padStart(2,'0')].join('-');};
 const plan={title:'Graphics revision',examDate:date(7),steps:[{id:'vectors',title:'Vectors',dueDate:date(-2),minutes:30,criteria:'Explain vector addition',sourceKeys:['lecture']},{id:'matrices',title:'Matrices',dueDate:date(-1),minutes:40,criteria:'Solve matrix exercise 2',sourceKeys:['lecture']}]};
 const quiz='Which operation combines two transformations?';
 const empty=()=>({plan:null,steps:[],checkpoint:null,quizzes:[]});
 const jsonReply=data=>({status:200,contentType:'application/json',body:JSON.stringify(data)});
 async function launch(){
 context=await chromium.launchPersistentContext(path.join(home,'browser'),{executablePath:'/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',headless:true});
 await context.route('**/*',async route=>{
  const req=route.request();if(req.url().startsWith(origin+'/'))return route.continue();
  if(!req.url().startsWith('http://127.0.0.1:11435/'))return route.abort();
  try{
   const body=req.postDataJSON()||{},endpoint=new URL(req.url()).pathname;
   if(endpoint==='/api/brain')return route.fulfill(jsonReply(await brainFolderAction(body)));
   if(endpoint==='/api/title')return route.fulfill(jsonReply({title:'Synthetic revision'}));
   if(endpoint==='/api/chat'){
    const instruction=body.messages[0].content;let value;
    if(instruction.startsWith('Extract personal study memory')){
     const p=JSON.parse(body.messages.slice(1).map(m=>m.content).join(''));calls.push(p);
     if(failMemory)throw Error('Synthetic memory interruption');
     const learning=empty();
     if(p.prompt.startsWith('My exam is'))learning.plan={...plan,accepted:false,userQuote:p.prompt};
     if(p.prompt==='I agree to that plan.')learning.plan={...plan,accepted:true,userQuote:p.prompt};
     if(p.prompt==='B'){
      const question=p.conversation.findLast(m=>m.role==='assistant'&&m.text.includes(quiz));
      assert.ok(question,'Extractor receives the preceding quiz question');
      learning.quizzes=[{questionMessageId:question.id,question:quiz,userAnswer:'B',assessment:'incorrect',feedback:'Use matrix multiplication, not addition.',skills:['Matrix composition'],userQuote:'B',answerQuote:'Matrix multiplication is correct.'}];
      learning.checkpoint={topic:'Matrices',stoppedAt:'Incorrect composition answer',nextAction:'Review multiplication, then exercise 2',stepId:'matrices'};
     }
     if(p.prompt.startsWith('I finished Vectors')){
      learning.steps=[{id:'vectors',status:'complete',userQuote:'I finished Vectors'},{id:'matrices',status:'in progress',userQuote:p.prompt}];
      learning.checkpoint={topic:'Matrices',stoppedAt:'Halfway through matrix exercise 2',nextAction:'Finish matrix exercise 2',stepId:'matrices'};
     }
     value={summary:p.prompt.slice(0,1500),notes:[],learning};
    }else if(instruction.startsWith('Plan a search'))value={queries:[]};
    else if(instruction.startsWith('Interpret only'))value={clarification:'',actions:[]};
    else{
     const values=body.messages.filter(m=>m.role==='user').flatMap(m=>{try{return [JSON.parse(m.content)];}catch{return [];}});
     const q=values.find(v=>v.question)?.question||'';let answer='What is your exam date?';let question='',choices=[];
     if(q.startsWith('My exam is'))answer='Proposed plan: Vectors then Matrices. Do you agree?';
     if(q==='I agree to that plan.'){answer='Let us start with a quiz.';question=quiz;choices=[{id:'A',label:'Matrix multiplication'},{id:'B',label:'Matrix addition'}];}
     if(q==='B')answer='Matrix multiplication is correct. Matrix addition does not compose transformations. Review composition.';
     if(q.startsWith('I finished Vectors'))answer='We stopped halfway through matrix exercise 2. Next time finish it.';
     if(q==='Where were we?'){
      recall=values.find(v=>v.ORGANIZED_BRAIN)?.ORGANIZED_BRAIN;
      const t=recall?.study?.tracker;assert.ok(t,'New chat sends persistent study tracker');
      assert.equal(t.plan.title,plan.title);assert.equal(t.checkpoint.stoppedAt,'Halfway through matrix exercise 2');
      assert.equal(t.quizAttempts[0].assessment,'incorrect');assert.equal(t.skills[0].assessment,'needs review');
      assert.equal(t.nextStep.id,'matrices');assert.equal(t.schedule.status,'behind recorded plan');assert.deepEqual(t.schedule.overdue.map(s=>s.id),['matrices']);
      answer=`Continue: ${t.checkpoint.nextAction}. ${t.skills[0].topic} needs review. Matrices is behind the agreed plan; did you complete anything offline?`;
     }
     value={updates:[],insufficient:false,paragraphs:[{text:answer,sources:[]}],question,choices,files:[],charts:[]};
    }
    return route.fulfill(jsonReply({message:{content:JSON.stringify(value)},model:body.model,reasoningEffort:body.reasoningEffort}));
   }
   return route.fulfill(jsonReply({state:'running',signedIn:true,protocolVersion:26,brainFolders:true}));
  }catch(e){return route.fulfill({...jsonReply({error:e.message}),status:409});}
 });
  await context.addInitScript(()=>{
   const listeners=[],read=key=>JSON.parse(localStorage.getItem(key)||'{}');
   const makeStore=key=>({async get(keys){const data=read(key);if(keys===null)return data;if(Array.isArray(keys))return Object.fromEntries(keys.map(k=>[k,data[k]]));if(typeof keys==='object')return {...keys,...data};return {[keys]:data[keys]};},async set(values){const data=read(key),changes={};for(const[k,v]of Object.entries(values)){changes[k]={oldValue:data[k],newValue:v};data[k]=v;}localStorage.setItem(key,JSON.stringify(data));if(key==='fixtureChrome')for(const listener of listeners)listener(changes,'local');},async remove(keys){const data=read(key);for(const k of [keys].flat())delete data[k];localStorage.setItem(key,JSON.stringify(data));}});
   window.chrome={storage:{local:makeStore('fixtureChrome'),session:makeStore('fixtureSession'),onChanged:{addListener(fn){listeners.push(fn);},removeListener(){}}},runtime:{getURL:p=>location.origin+'/'+p,onMessage:{addListener(){},removeListener(){}},async sendMessage(){if(localStorage.getItem('fixtureOffline')==='yes')return {state:'stopped',message:'Synthetic offline helper'};return {state:'running',signedIn:true,bridgeKey:'fixture-key',brainFolders:true,protocolVersion:26};}},permissions:{async contains(){return true;},async request(){return true;},onAdded:{addListener(){}},onRemoved:{addListener(){}}},tabs:{async query(){return [];},async create(){return {id:1};}}};
  });

 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));return page;
 }
 let origin;
 try{
  server=http.createServer(async(req,res)=>{try{
   if(req.url==='/fixture.html'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><title>Isolated study test</title>');}
   const file=path.resolve(root,'.'+req.url.split('?')[0]);if(!file.startsWith(root+path.sep))throw Error('Invalid path');
   res.setHeader('Content-Type',/\.m?js$/.test(file)?'text/javascript':file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':'application/octet-stream');res.end(await fs.readFile(file));
  }catch{res.writeHead(404);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;
  let page=await launch();await page.goto(origin+'/fixture.html');
  await page.evaluate(async({course,other})=>{
   const mats=await import('/material-store.js'),chats=await import('/chat-store.js'),state=await import('/brain-state.js');
   await chrome.storage.local.set({uniHubCoursesV1:{version:1,imported:true,courses:[{courseKey:course,name:'Synthetic Study',url:'https://brightspace.rug.nl/d2l/home/'+course,pinned:true},{courseKey:other,name:'Unrelated Fixture',url:'https://brightspace.rug.nl/d2l/home/'+other,pinned:false}]},fixturePreference:{keep:true}});
   for(const key of [course,other])await mats.saveMaterial({courseKey:key,sourceKey:'lecture',title:'Lecture.txt',fileName:'Lecture.txt',blob:new Blob(['Vectors and matrix multiplication.'],{type:'text/plain'}),text:'Vectors and matrix multiplication.',mime:'text/plain',textExtracted:true,kind:'local'});
   const c=await chats.createChat(other);await chats.appendMessage(other,c.id,{id:'protected-user',role:'user',text:'Preserve this old chat.',createdAt:'2026-01-01T10:00:00Z'});
   const beforeIndex=(await mats.listMaterials(course))[0].versions[0];
   const originalBytes=Array.from(new Uint8Array(await(await mats.readMaterialFile(beforeIndex.fileId)).arrayBuffer()));
   await(await import('/tutor-brain.js')).indexBrain(await(await import('/desktop-brain.js')).courseBrainItems(course),course,{});
   const baseline={originalBytes,otherChats:JSON.stringify(await chats.listChats(other)),materials:JSON.stringify(await mats.listMaterials(course)),otherMaterials:JSON.stringify(await mats.listMaterials(other))};await state.putBrainRecord(course,'fixture','baseline',baseline);
  },{course,other});
  const open=async()=>{await page.goto(origin+'/hub.html#course/'+course);await page.waitForFunction(()=>!document.documentElement.dataset.startup,{timeout:45000});};
  const send=async text=>{
   await page.locator('#tutor-question').fill(text);await page.locator('#tutor-form').evaluate(e=>e.requestSubmit());
   await page.waitForFunction(()=>document.querySelector('#tutor-status')?.textContent.includes('Study memory saved.')||document.querySelector('#tutor-status')?.textContent.includes('Brain updates can resume'),null,{timeout:45000});
  };
  await open();await send('I am revising for an exam.');await page.getByText('What is your exam date?',{exact:true}).waitFor();
  await send('My exam is '+date(7)+'. I have time for Vectors and Matrices.');
  await send('I agree to that plan.');await send('B');
  await send("I finished Vectors. Let's stop halfway through matrix exercise 2.");
  const stateBefore=await page.evaluate(async course=>(await import('/brain-memory.js')).studyContext(course,'where were we'),course);
  assert.equal(stateBefore.tracker.plan.title,plan.title);assert.equal(stateBefore.tracker.skills[0].assessment,'needs review');
  console.log('PASS real chat UI creates plan, quiz attempt, weakness and partial progress with simulated AI.');
  const chatsBefore=await page.evaluate(async course=>JSON.stringify(await(await import('/chat-store.js')).listChats(course)),course);
  await context.close();context=null;page=await launch();await open();
  await page.locator('#tutor-new-chat').click();await send('Where were we?');
  assert.ok(recall);await page.getByText('Continue: Finish matrix exercise 2.',{exact:false}).waitFor();
  const after=await page.evaluate(async({course,other})=>{
   const mats=await import('/material-store.js'),chats=await import('/chat-store.js'),state=await import('/brain-state.js');
   const version=(await mats.listMaterials(course))[0].versions[0];
   return {originalBytes:Array.from(new Uint8Array(await(await mats.readMaterialFile(version.fileId)).arrayBuffer())),baseline:await state.getBrainRecord(course,'fixture','baseline'),chats:await chats.listChats(course),otherChats:JSON.stringify(await chats.listChats(other)),materials:JSON.stringify(await mats.listMaterials(course)),otherMaterials:JSON.stringify(await mats.listMaterials(other))};
  },{course,other});
  for(const c of JSON.parse(chatsBefore))assert.deepEqual(after.chats.find(x=>x.id===c.id),c);
  assert.deepEqual(after.originalBytes,after.baseline.originalBytes);
  assert.equal(after.otherChats,after.baseline.otherChats);assert.equal(after.materials,after.baseline.materials);assert.equal(after.otherMaterials,after.baseline.otherMaterials);
  console.log('PASS actual browser restart + new chat preserves plan/checkpoint/quiz/weakness and computes overdue work; previous chats and all fixture materials unchanged.');
  // Interrupt extraction after a real UI reply, close the browser, then recover automatically.
  failMemory=true;await send("I finished Vectors. Let's stop halfway through matrix exercise 2.");
  await context.close();context=null;failMemory=false;page=await launch();await open();
  await page.waitForFunction(()=>document.querySelector('#tutor-status')?.textContent==='Study history is up to date.',null,{timeout:45000});
  const recovered=await page.evaluate(async course=>({state:await(await import('/brain-state.js')).getBrainRecord(course,'study-recovery','current'),records:await(await import('/brain-memory.js')).studyRecords(course)}),course);
  assert.equal(recovered.state.pending,0);assert.ok(recovered.records.every(r=>r.exported&&r.trackerVersion===1));
  console.log('PASS interrupted memory extraction automatically recovers after restart.');
  // Replaying recovery must neither duplicate quiz attempts nor rewrite old chats.
  const replay=await page.evaluate(async course=>{const m=await import('/brain-memory.js');const before=await m.studyContext(course,'quiz');await m.recoverStudyHistory(course,'fixture-key');const after=await m.studyContext(course,'quiz');return {before:before.tracker.quizAttempts,after:after.tracker.quizAttempts};},course);
  assert.deepEqual(replay.before,replay.after);assert.equal(replay.after.length,1);
  assert.deepEqual(errors,[]);console.log('PASS recovery is idempotent; no browser JavaScript errors.');
 }finally{await context?.close();if(server)await new Promise(r=>server.close(r));await fs.rm(home,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
