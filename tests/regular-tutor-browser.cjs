// Disposable browser profile and synthetic courses only. No user browser data is read.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path');
(async()=>{
 const root=path.resolve(__dirname,'../extension'),pdf=await require('./tutor-fixture.cjs').createPDF();
 const server=http.createServer((req,res)=>{
  if(req.url==='/fixture.pdf'){res.setHeader('Content-Type','application/pdf');return res.end(pdf);}
  if(req.url==='/test.html'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><title>Synthetic tutor tools test</title>');}
  const name=path.resolve(root,'.'+req.url.split('?')[0]);if(!name.startsWith(root+path.sep)||!fs.existsSync(name)){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',/\.m?js$/.test(name)?'text/javascript':name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'application/octet-stream');res.end(fs.readFileSync(name));
 });await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
  const context=await browser.newContext();
  await context.route('http://127.0.0.1:11435/**',route=>route.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type, X-UniHub-Key'},json:{folder:null,entries:[],files:[],warnings:[]}}));
  await context.addInitScript(()=>{
   const listeners=[];const read=()=>JSON.parse(localStorage.getItem('fixtureChrome')||'{"uniHubCoursesV1":{"version":1,"courses":[{"courseKey":"991123","name":"Synthetic Tutor","url":"https://brightspace.rug.nl/d2l/home/991123","pinned":true},{"courseKey":"991124","name":"Other Course","url":"https://brightspace.rug.nl/d2l/home/991124","pinned":false}]}}');
   window.chrome={storage:{local:{async get(k){const data=read();if(k===null)return data;if(Array.isArray(k))return Object.fromEntries(k.map(v=>[v,data[v]]));return {[k]:data[k]};},async set(values){const data=read(),changes={};for(const [k,v]of Object.entries(values)){changes[k]={oldValue:data[k],newValue:v};data[k]=v;}localStorage.setItem('fixtureChrome',JSON.stringify(data));for(const l of listeners)l(changes,'local');},async remove(k){const data=read();delete data[k];localStorage.setItem('fixtureChrome',JSON.stringify(data));}},session:{async remove(){}},onChanged:{addListener(l){listeners.push(l);}}},runtime:{getURL:path=>location.origin+'/'+path,onMessage:{addListener(){}},async sendMessage(){return {state:'running',protocolVersion:21,signedIn:true,bridgeKey:'synthetic-key',brainFolders:true};}},permissions:{async contains(){return true;},async request(){return true;}}};
  });
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));const origin=`http://127.0.0.1:${server.address().port}`;
  await page.goto(origin+'/test.html');
  const result=await page.evaluate(async()=>{
   const {saveMaterial,listMaterials}=await import('/material-store.js'),{indexBrain}=await import('/tutor-brain.js'),{courseBrainItems,deleteBrainMaterial,restoreBrainMaterial}=await import('/desktop-brain.js'),{createCourseTools,courseDirectory}=await import('/tutor-course-tools.js');
   const blob=await(await fetch('/fixture.pdf')).blob();
   await saveMaterial({courseKey:'991123',sourceKey:'triangle',title:'Triangle reference.pdf',fileName:'triangle.pdf',mime:'application/pdf',blob});
   await saveMaterial({courseKey:'991123',sourceKey:'vectors',title:'Vectors',text:'Vectors have magnitude and direction.',kind:'local'});
   const index=await indexBrain(await courseBrainItems('991123'),'991123'),evidence=[];
   const perform=createCourseTools({index,evidence,courseKey:'991123',signal:new AbortController().signal});
   const sources=await perform('search_saved_materials',{query:'triangle hypotenuse'});
   const directory=courseDirectory(index),pdfDoc=directory.find(d=>d.title==='Triangle reference.pdf');
   const visual=await perform('read_saved_page',{documentId:pdfDoc.documentId,page:2,visual:true});
   const text=await perform('read_saved_page',{documentId:pdfDoc.documentId,page:1,visual:false});
   let crossCourse=false,badPage=false;
   try{await perform('read_saved_page',{documentId:'other-course-document',page:1,visual:false});}catch{crossCourse=true;}
   try{await perform('read_saved_page',{documentId:pdfDoc.documentId,page:99,visual:true});}catch{badPage=true;}
   const memory=await perform('update_learning_memory',{id:null,kind:'goal',text:'Synthetic goal: learn vector geometry.'});
   await deleteBrainMaterial('991123','triangle');const remaining=await courseBrainItems('991123');
   await restoreBrainMaterial('991123','triangle');const restored=await courseBrainItems('991123');
   window.fixture={index,evidence,perform,pdfDoc};
   return {sourceCount:sources.sources.length,image:visual.image.slice(0,23),text:text.text,visualText:visual.text,page:visual.page,sourceId:visual.id,crossCourse,badPage,memoryId:memory.saved.id,remaining:remaining.map(i=>i.sourceKey),restored:restored.length,versions:(await listMaterials('991123')).find(i=>i.sourceKey==='triangle').versions.length};
  });
  assert.ok(result.sourceCount>0);assert.match(result.image,/data:image\/jpeg;base64/);assert.match(result.text,/magnitude and direction/);assert.equal(result.page,2);assert.ok(result.crossCourse&&result.badPage);assert.deepEqual(result.remaining,['vectors']);assert.equal(result.restored,2);assert.equal(result.versions,1);
  await page.reload();
  const memory=await page.evaluate(async(id)=>{const m=await import('/tutor-learning.js');const before=await m.readLearningMemory('991123'),other=await m.readLearningMemory('991124');await m.updateLearningMemory('991123',{id,kind:'difficulty',text:'Synthetic revised goal'});const edited=await m.readLearningMemory('991123');await m.deleteLearningMemory('991123',id);return {before,other,edited,after:await m.readLearningMemory('991123')};},result.memoryId);
  assert.equal(memory.before.length,1);assert.equal(memory.other.length,0);assert.equal(memory.edited[0].kind,'difficulty');assert.equal(memory.after.length,0);
  await page.goto(origin+'/materials.html');
  await page.waitForURL('**/hub.html#materials');
  await page.waitForFunction(()=>document.querySelector('#material-course').options.length===3);
  for(const selector of ['.review-tools','.actions','#selection-count','#coverage'])assert.equal(await page.locator('#materials-view '+selector).isVisible(),false,selector+' should be hidden');
  assert.equal(await page.getByText('Nothing is selected automatically.',{exact:false}).count(),0);
  assert.equal(await page.getByRole('button',{name:'Fetch courses',exact:true}).count(),1);
  assert.equal(await page.locator('#materials-view').isVisible(),true);
  assert.equal(await page.locator('body>aside').count(),1);
  assert.equal(await page.locator('#pinned-course-links a').count(),1);
  assert.equal(await page.getByRole('link',{name:'Your Dashboard',exact:true}).count(),1);
  assert.equal(await page.locator('#materials-link').getAttribute('href'),'#materials');
  assert.equal(await page.getByText('Open saved course materials',{exact:true}).count(),0);
  assert.equal(await page.getByText('Uni Hub connects to Brightspace for you.',{exact:false}).count(),0);
  await page.locator('#home-link').click();await page.waitForFunction(()=>!document.querySelector('#overview').hidden);
  for(const selector of ['#open-brain-folder','.welcome .button.primary','#pinned>.card','#pinned>.pin-add']){
   await page.locator('.welcome h1').hover();
   const target=page.locator(selector).first(),before=await target.evaluate(e=>getComputedStyle(e).backgroundColor);
   await target.hover();await page.waitForFunction(({selector,before})=>getComputedStyle(document.querySelector(selector)).backgroundColor!==before,{selector,before},{timeout:3000});
  }
  await page.locator('#pinned>.card a').first().hover();assert.equal(await page.locator('#pinned>.card a').first().evaluate(e=>getComputedStyle(e).textDecorationLine),'none');
  await page.getByRole('link',{name:'All courses',exact:true}).click();const back=page.locator('#courses>.back');await back.hover();assert.equal(await back.evaluate(e=>getComputedStyle(e).textDecorationLine),'none');assert.notEqual(await back.evaluate(e=>getComputedStyle(e).backgroundColor),'rgba(0, 0, 0, 0)');
  await page.locator('#materials-link').click();await page.waitForFunction(()=>!document.querySelector('#materials-view').hidden);
  assert.equal(await page.locator('#fetch-courses').count(),1);
  await page.locator('#tutor-settings').click();assert.equal(await page.locator('#tutor-settings-dialog').isVisible(),true);await page.locator('#tutor-settings-close').click();
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS: real PDF extraction and visual page rendering; on-demand search/page reads; course isolation; independent deletion and restoration; memory save/edit/forget after reload; compact materials controls; no browser JavaScript errors.');
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
