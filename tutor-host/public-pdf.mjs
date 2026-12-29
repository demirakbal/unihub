import {execFile} from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const python=path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3');
export function extractPublicPDF(bytes,page=1,{signal}={}){
 if(!Buffer.isBuffer(bytes)||bytes.length>10*1024*1024||bytes.subarray(0,5).toString()!=='%PDF-')throw Error('Invalid PDF or larger than 10 MB.');
 const child=execFile(python,['-I',fileURLToPath(new URL('./public-pdf.py',import.meta.url))],{signal,timeout:20000,maxBuffer:300000,env:{PATH:'/usr/bin:/bin'}},()=>{});
 const result=new Promise((resolve,reject)=>{let output='';child.stdout.on('data',c=>output+=c);child.on('error',reject);child.on('close',code=>{if(code!==0){reject(Error('Public PDF extraction stopped or exceeded its limit.'));return;}try{const value=JSON.parse(output);if(value.error)reject(Error(value.error));else resolve(value);}catch(error){reject(error);}});});
 child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify({data:bytes.toString('base64'),page}));return result;
}
