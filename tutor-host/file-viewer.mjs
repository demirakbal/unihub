import {compileLatex} from './compile-latex.mjs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const run=promisify(execFile);
const supported=new Set(['png','jpg','jpeg','gif','webp','bmp','avif','heic','heif','svg','pdf','docx','pptx','xlsx','xls','csv','tsv','txt','md','json','xml','yaml','yml','c','h','cpp','py','js','ts','css','tex','rtf','epub']);
const appScript=`ObjC.import('AppKit');function run(argv){const url=$.NSURL.fileURLWithPath(argv[0]),workspace=$.NSWorkspace.sharedWorkspace,preferred=workspace.URLForApplicationToOpenURL(url),apps=workspace.URLsForApplicationsToOpenURL(url);const rows=[];for(let i=0;i<apps.count;i++){const app=apps.objectAtIndex(i),bundle=$.NSBundle.bundleWithURL(app);const value=key=>ObjC.unwrap(bundle.objectForInfoDictionaryKey(key))||'';rows.push({path:ObjC.unwrap(app.path),name:value('CFBundleDisplayName')||value('CFBundleName')||ObjC.unwrap(app.lastPathComponent.stringByDeletingPathExtension),iconFile:value('CFBundleIconFile'),isDefault:ObjC.unwrap(preferred)?Boolean(app.isEqual(preferred)):false});}return JSON.stringify(rows);}`;
const defaultAppScript=`ObjC.import('AppKit');ObjC.import('CoreServices');function run(argv){const type=$.UTTypeCreatePreferredIdentifierForTag($.kUTTagClassFilenameExtension,$(argv[0]),null);if(!type||!ObjC.unwrap(ObjC.castRefToObject(type)))throw Error('macOS does not recognise this file type.');const bundle=$.NSBundle.bundleWithPath(argv[1]),identifier=bundle.bundleIdentifier;if(!ObjC.unwrap(identifier))throw Error('The selected application has no bundle identifier.');const status=$.LSSetDefaultRoleHandlerForContentType(type,$.kLSRolesAll,identifier);if(Number(status)!==0)throw Error('macOS could not change the default application ('+status+').');return 'updated';}`;
const saveScript=`function run(argv){const app=Application.currentApplication();app.includeStandardAdditions=true;try{return app.chooseFileName({withPrompt:'Save attachment',defaultName:argv[0]}).toString();}catch(error){if(error.errorNumber===-128)return '';throw error;}}`;
async function applications(file,directory,icons){
 const {stdout}=await run('/usr/bin/osascript',['-l','JavaScript','-e',appScript,file],{timeout:15000,maxBuffer:65536});
 const apps=JSON.parse(stdout).sort((a,b)=>Number(b.isDefault)-Number(a.isDefault));
 if(icons)await Promise.all(apps.slice(0,20).map(async(app,index)=>{
  try{if(!app.iconFile||path.basename(app.iconFile)!==app.iconFile)return;
   const icon=path.join(app.path,'Contents/Resources',app.iconFile.endsWith('.icns')?app.iconFile:app.iconFile+'.icns'),out=path.join(directory,`icon-${index}.png`);
   await run('/usr/bin/sips',['-s','format','png','-Z','32',icon,'--out',out],{timeout:10000,maxBuffer:4096});
   const bytes=await fs.readFile(out);if(bytes.length<100000)app.icon='data:image/png;base64,'+bytes.toString('base64');
  }catch{}
 }));
 return apps.map(({iconFile,...app})=>app);
}
export async function fileViewerAction(body){
 if(body.action==='compile')return compileLatex(body);
 if(process.platform!=='darwin')throw Error('Opening local apps is available on macOS.');
 const name=String(body.name||'attachment'),extension=name.split('.').at(-1).toLowerCase();
 if(!supported.has(extension)||!['app','open','save'].includes(body.action))throw Error('This file type cannot be opened from the viewer.');
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'unihub-viewer-'));
 const file=path.join(directory,path.basename(name).replace(/[\x00-\x1f]/g,'_'));let keep=false;
 try{
  let bytes=Buffer.alloc(0);
  if(body.action==='open'||body.action==='save'){
   if(typeof body.data!=='string'||!/^[A-Za-z0-9+/]*={0,2}$/.test(body.data))throw Error('Invalid file data.');
   bytes=Buffer.from(body.data,'base64');if(bytes.length>20*1024*1024)throw Error('File exceeds 20 MB.');
  }
  await fs.writeFile(file,bytes,{mode:0o600});
  if(body.action==='save'){
   const {stdout}=await run('/usr/bin/osascript',['-l','JavaScript','-e',saveScript,path.basename(file)],{timeout:300000,maxBuffer:8192});
   const destination=stdout.trim();if(!destination)return {cancelled:true};
   if(!path.isAbsolute(destination))throw Error('Invalid save location.');
   await fs.copyFile(file,destination);return {saved:true};
  }
  const apps=await applications(file,directory,body.action==='app');let defaultWarning='';
  if(body.action==='open'){
   const chosen=body.appPath?apps.find(app=>app.path===body.appPath):apps.find(app=>app.isDefault)||apps[0];
   if(!chosen)throw Error('The selected application is no longer available.');
   try{await run('/usr/bin/open',['-a',chosen.path,file],{timeout:10000,maxBuffer:4096});keep=true;}
   catch{throw Error(`Could not open the attachment in ${chosen.name}.`);}
   if(body.makeDefault===true){
    try{await run('/usr/bin/osascript',['-l','JavaScript','-e',defaultAppScript,extension,chosen.path],{timeout:15000,maxBuffer:8192});}
    catch{defaultWarning=`Opened in ${chosen.name}, but macOS could not update the default application. You can change it in Finder → Get Info → Open with → Change All.`;}
   }
   setTimeout(()=>fs.rm(directory,{recursive:true,force:true}).catch(()=>{}),24*60*60*1000).unref();
  }
  return {apps,defaultWarning,appName:(apps.find(app=>app.isDefault)||apps[0])?.name||''};
 }finally{if(!keep)await fs.rm(directory,{recursive:true,force:true});}
}
