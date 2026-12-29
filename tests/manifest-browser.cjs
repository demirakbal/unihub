const {chromium}=require('playwright');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{const profile=await fs.mkdtemp(path.join(os.tmpdir(),'unihub-manifest-'));let context;try{
 const extension=path.resolve(__dirname,'../extension');
 context=await chromium.launchPersistentContext(profile,{executablePath:'/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',headless:true,args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`]});
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker',{timeout:20000});
 const manifest=await worker.evaluate(()=>chrome.runtime.getManifest());
 for(const key of ['permissions','optional_permissions'])assert.ok(!manifest[key]?.includes('debugger'));
 console.log('PASS Brave loaded Uni Hub without the debugger permission.');
 }finally{await context?.close();await fs.rm(profile,{recursive:true,force:true});}})().catch(e=>{console.error(e.message);process.exitCode=1;});
