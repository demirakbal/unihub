// Real bundled OCR in an isolated browser. No access to the user's Brave profile.
const deps=require('node:os').homedir()+'/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/';
const {chromium}=require(deps+'playwright'),{PDFDocument}=require(deps+'pdf-lib'),JSZip=require(deps+'jszip');
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../extension');
(async()=>{
 let browser,server;const errors=[],external=[];
 try{
  browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});const context=await browser.newContext();
  const maker=await context.newPage();await maker.setViewportSize({width:1400,height:700});await maker.setContent('<body style="margin:60px;background:white;color:black;font:42px Arial"><h1 style="font-size:54px">Scanned lecture</h1><p>Photosynthesis converts light energy into chemical energy.</p><p>Chlorophyll absorbs light in plant cells.</p></body>');
  const png=await maker.screenshot();await maker.close();const pdf=await PDFDocument.create(),im=await pdf.embedPng(png);pdf.addPage([700,350]).drawImage(im,{x:0,y:0,width:700,height:350});const pdfBytes=await pdf.save();
  const zip=new JSZip();zip.file('ppt/presentation.xml','<p:presentation xmlns:p="urn:p" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId r:id="s1"/></p:sldIdLst></p:presentation>');zip.file('ppt/_rels/presentation.xml.rels','<Relationships><Relationship Id="s1" Target="slides/slide1.xml"/></Relationships>');zip.file('ppt/slides/slide1.xml','<p:sld xmlns:p="urn:p" xmlns:a="urn:a" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><a:blip r:embed="im1"/></p:sld>');zip.file('ppt/slides/_rels/slide1.xml.rels','<Relationships><Relationship Id="im1" Target="../media/image1.png"/></Relationships>');zip.file('ppt/media/image1.png',png);const pptx=await zip.generateAsync({type:'nodebuffer'});
  const fixtures={'/scan.pdf':pdfBytes,'/slide.png':png,'/slides.pptx':pptx};
  server=http.createServer((req,res)=>{
   if(fixtures[req.url])return res.end(fixtures[req.url]);
   if(req.url==='/test.html'){res.setHeader('Content-Type','text/html');res.setHeader('Content-Security-Policy',"script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; connect-src 'self'; worker-src 'self'");return res.end('<!doctype html><title>Isolated local OCR test</title><div id=materials></div>');}
   const file=path.resolve(root,'.'+req.url);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.statusCode=404;return res.end();}
   res.setHeader('Content-Type',/\.m?js$/.test(file)?'text/javascript':file.endsWith('.html')?'text/html':'application/octet-stream');
   res.setHeader('Content-Security-Policy',"script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; connect-src 'self'; worker-src 'self'");res.end(fs.readFileSync(file));
  });await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
  await context.route('**/*',route=>{if(route.request().url().startsWith(base)||/^(data|blob):/.test(route.request().url()))return route.continue();external.push(route.request().url());return route.abort();});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')console.error(m.text());});await page.goto(base+'/test.html');
  // Use real modules and material UI with a temporary isolated course.
  const result=await page.evaluate(async()=>{
   const store=await import('/material-store.js'),{recognizeDocument}=await import('/ocr-document.js'),{extractDocument}=await import('/document-extractor.js'),core=await import('/tutor-core.js');
   const blob=await(await fetch('/scan.pdf')).blob();let noNativeText=false;try{await extractDocument(blob,{title:'scan.pdf'});}catch(e){noNativeText=/No readable text/.test(e.message);}
   const original={courseKey:'123',sourceKey:'scan',title:'scan.pdf',blob,mime:'application/pdf',retrievedAt:new Date().toISOString()};await store.saveMaterial(original);
   const initial=(await store.listMaterials('123'))[0].versions[0];await store.saveExtraction('123','scan',initial.id,initial.fileId,{engine:'unihub-text-v1',characters:22,segments:[{label:'Page 1',page:1,text:'Existing typed content'}]});
   const item=(await store.listMaterials('123'))[0],v=item.versions[0],before=JSON.stringify(v);
   const ocr=await recognizeDocument(blob,v);const beforeSave=(await store.listMaterials('123'))[0].versions[0];if(beforeSave.ocr)throw Error('OCR saved without consent');
   await Promise.all([store.saveOCR('123','scan',v.id,v.fileId,ocr),store.saveOCR('123','scan',v.id,v.fileId,ocr)]);
   const saved=(await store.listMaterials('123'))[0],after={...saved.versions[0]};delete after.ocr;
   const digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await b.arrayBuffer()))).join(',');
   const ppt=await recognizeDocument(await(await fetch('/slides.pptx')).blob(),{title:'slides.pptx'});
   const img=await recognizeDocument(await(await fetch('/slide.png')).blob(),{title:'slide.png'});
   const controller=new AbortController();let cancelled=false;try{await recognizeDocument(blob,v,{signal:controller.signal,onProgress:t=>{if(t.startsWith('Reading'))controller.abort();}});}catch(e){cancelled=/cancelled/i.test(e.message);}
   const passages=core.passagesForCourse([saved],'123').passages,evidence=core.retrieve('What does chlorophyll absorb?',passages);
   window.ocrVersion=v;window.ocrItem=saved;
   return {noNativeText,ocr,ppt,img,before,after:JSON.stringify(after),versions:saved.versions.length,bytesEqual:await digest(blob)===await digest(await store.readMaterialFile(v.fileId)),cancelled,evidence};
  });
  assert.equal(result.noNativeText,true);for(const r of [result.ocr,result.ppt,result.img])assert.match(r.segments.map(s=>s.text).join(' '),/Photosynthesis converts light energy into chemical energy/);
  assert.equal(result.ocr.segments[0].label,'Page 1');assert.equal(result.ppt.segments[0].label,'Slide 1 · image 1');assert.equal(result.before,result.after);assert.equal(result.versions,1);assert.equal(result.bytesEqual,true);assert.equal(result.cancelled,true);assert.ok(result.evidence.some(e=>e.anchor.includes('ocr-0')));
  await page.reload();const restored=await page.evaluate(async()=>{const s=await import('/material-store.js');return(await s.listMaterials('123'))[0].versions[0].ocr;});assert.equal(restored.characters,result.ocr.characters);
  await page.evaluate(async()=>{const store=await import('/material-store.js');await store.saveMaterial({courseKey:'123',sourceKey:'image',title:'Slide image.png',mime:'image/png',blob:await(await fetch('/slide.png')).blob(),retrievedAt:new Date().toISOString()});const view=await import('/material-view.js');await view.renderMaterials(document.querySelector('#materials'),'123');});
  const card=page.locator('.source-card').filter({has:page.getByRole('heading',{name:'Slide image.png',exact:true})});await card.locator('summary').first().click();await card.getByRole('button',{name:'Run local OCR',exact:true}).click();await card.getByRole('button',{name:'Save OCR text for tutor',exact:true}).waitFor({timeout:60000});
  assert.equal(await page.evaluate(async()=>{const s=await import('/material-store.js');return Boolean((await s.listMaterials('123')).find(i=>i.sourceKey==='image').versions[0].ocr);}),false);
  await card.getByRole('button',{name:'Save OCR text for tutor',exact:true}).click();await card.getByText(/OCR text saved/).waitFor();assert.match(await card.textContent(),/Photosynthesis/);
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  console.log('PASS: image-only PDF, PPTX slide image, PNG; real local OCR under extension CSP; page/slide citations; manual preview without saving; duplicate save; reload; cancellation; unchanged original bytes and version metadata; no external requests.');
 }finally{await browser?.close();if(server)server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
