import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const run=promisify(execFile);
test('deleting a source archives only its file and removes empty nested/course folders',async t=>{
 const home=await fs.mkdtemp(path.join(os.tmpdir(),'unihub-delete-'));await fs.mkdir(path.join(home,'Desktop'));t.after(()=>fs.rm(home,{recursive:true,force:true}));
 const module=new URL('../tutor-host/brain-folders.mjs',import.meta.url).href;
 const code=`import assert from 'node:assert/strict';import fs from 'node:fs/promises';import {brainFolderAction as action,openBrainRoot} from ${JSON.stringify(module)};
 const base={courseKey:'991122',courseName:'Synthetic deletion fixture'};
 const first=await action({...base,action:'write',path:'Lectures/nested/one.txt',expectedHash:null,data:Buffer.from('first independent source').toString('base64'),sourceKey:'one',versionId:'v1'});
 await action({...base,action:'write',path:'Readings/two.txt',expectedHash:null,data:Buffer.from('second independent source').toString('base64'),sourceKey:'two',versionId:'v2'});
 let scan=await action({...base,action:'scan'});const one=scan.files.find(f=>f.path.endsWith('one.txt'));
 await action({...base,action:'trash',path:one.path,expectedHash:one.hash,sourceKey:'one',versionId:'v1'});
 scan=await action({...base,action:'scan'});assert.equal(scan.files.length,1);assert.equal(scan.files[0].path,'Readings/two.txt');
 await assert.rejects(fs.stat(first.folder+'/Lectures'),{code:'ENOENT'});
 const two=scan.files[0];await action({...base,action:'trash',path:two.path,expectedHash:two.hash,sourceKey:'two',versionId:'v2'});
 scan=await action({...base,action:'scan'});assert.equal(scan.folder,null);await assert.rejects(fs.stat(first.folder),{code:'ENOENT'});
 const archived=await fs.readdir(process.env.HOME+'/Desktop/Uni Hub Brains/.unihub-trash/991122');assert.equal(archived.length,2);
 let opened;await openBrainRoot({open:async(command,args)=>{opened={command,args};}});assert.equal(opened.command,'/usr/bin/open');assert.deepEqual(opened.args,['-a','Finder',process.env.HOME+'/Desktop/Uni Hub Brains']);
 console.log('independent deletion, recoverable archive, empty category and course removal passed');`;
 const result=await run(process.execPath,['--input-type=module','-e',code],{env:{...process.env,HOME:home}});assert.match(result.stdout,/passed/);
});

test('a manually removed last source retains its registration so sync can warn about it',async t=>{
 const home=await fs.mkdtemp(path.join(os.tmpdir(),'unihub-missing-'));await fs.mkdir(path.join(home,'Desktop'));t.after(()=>fs.rm(home,{recursive:true,force:true}));
 const module=new URL('../tutor-host/brain-folders.mjs',import.meta.url).href;
 const code=`import assert from 'node:assert/strict';import fs from 'node:fs/promises';import {brainFolderAction as action} from ${JSON.stringify(module)};
 const base={courseKey:'991125',courseName:'Synthetic missing fixture'};
 const source=await action({...base,action:'write',path:'Lecture.txt',expectedHash:null,data:Buffer.from('keep registered identity').toString('base64'),sourceKey:'missing-source',versionId:'version-one'});
 await fs.unlink(source.folder+'/Lecture.txt');
 const scan=await action({...base,action:'scan'});
 assert.equal(scan.folder,source.folder);assert.equal(scan.files.length,0);assert.equal(scan.entries.length,1);assert.equal(scan.entries[0].sourceKey,'missing-source');
 console.log('missing original retained for warning');`;
 const result=await run(process.execPath,['--input-type=module','-e',code],{env:{...process.env,HOME:home}});assert.match(result.stdout,/retained for warning/);
});
