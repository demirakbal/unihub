import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

// Persist local receipts/results, never model prompts or credentials. Desktop
// read results remain local, like the originals. A lost HTTP connection must
// not cancel work or cause a second model submission.
export class BrainJobs {
 constructor(directory){this.directory=directory;this.running=new Map();this.starting=new Map();}
 file(id){if(typeof id!=='string'||! /^[a-f0-9-]{36}$/.test(id))throw Error('Invalid Brain request identifier.');return path.join(this.directory,id+'.json');}
 async save(record){
  await fs.mkdir(this.directory,{recursive:true,mode:0o700});
  const file=this.file(record.id),tmp=file+'.'+crypto.randomUUID()+'.tmp';
  try{await fs.writeFile(tmp,JSON.stringify(record),{mode:0o600,flag:'wx'});await fs.rename(tmp,file);}finally{await fs.unlink(tmp).catch(()=>{});}
 }
 async read(id){try{return JSON.parse(await fs.readFile(this.file(id),'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}}
 async status(id){
  if(this.starting.has(id))await this.starting.get(id);
  const active=this.running.get(id);if(active)return active.record;
  const record=await this.read(id);if(!record)return {id,state:'missing'};
  // An accepted operation from another helper lifetime has an unknown outcome.
  // Never silently resubmit it, particularly a Desktop write.
  if(record.state==='running')return {...record,state:'interrupted',error:'The helper restarted before saving this request’s result. Saved Brain checkpoints and originals are retained.',code:'BRAIN_JOB_INTERRUPTED'};
  return record;
 }
 async start(id,route,body,run){
  this.file(id);
  if(this.starting.has(id)){await this.starting.get(id);return this.start(id,route,body,run);}
  const fingerprint=crypto.createHash('sha256').update(JSON.stringify({route,body})).digest('hex');
  const start=(async()=>{
   const old=this.running.get(id)?.record||await this.read(id);
   if(old){if(old.fingerprint!==fingerprint)throw Error('Brain request identifier was reused with different contents.');return;}
   const record={id,route,fingerprint,state:'running',startedAt:new Date().toISOString(),progress:{phase:'accepted'}};
   const controller=new AbortController(),job={record,controller};
   // Reserve before the first await so duplicate submissions share one job.
   this.running.set(id,job);
   try{await this.save(record);}catch(e){this.running.delete(id);throw e;}
   job.done=(async()=>{
    try{
     record.result=await run({signal:controller.signal,onProgress:progress=>{record.progress={...progress,updatedAt:new Date().toISOString()};}});
     record.state='completed';
    }catch(e){record.state=controller.signal.aborted?'cancelled':'error';record.error=e.message;record.code=e.code;record.status=e.status;record.requestTiming=e.requestTiming;}
    record.finishedAt=new Date().toISOString();
    // Retain the in-memory receipt if disk persistence fails; do not rerun work.
    try{await this.save(record);this.running.delete(id);}catch{record.persistenceWarning='The result is available in this helper but could not be saved to disk. Keep Uni Hub open until its checkpoint is saved.';}
   })();
  })();
  this.starting.set(id,start);
  try{await start;}finally{this.starting.delete(id);}
  return this.status(id);
 }
 async cancel(id){const job=this.running.get(id);if(job?.record.state==='running'&&job.record.route==='/api/chat')job.controller.abort();return this.status(id);}
}
