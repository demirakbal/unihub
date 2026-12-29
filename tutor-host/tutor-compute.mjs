import {execFile} from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const python=path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3');
export async function calculate(expression,{signal}={}){
 if(typeof expression!=='string'||expression.length>1000)throw Error('Use a numeric expression of up to 1000 characters.');
 const child=execFile(python,['-I',fileURLToPath(new URL('./tutor-compute.py',import.meta.url))],{signal,timeout:5000,maxBuffer:16000,env:{PATH:'/usr/bin:/bin'}},()=>{});
 const result=new Promise((resolve,reject)=>{let output='';child.stdout.on('data',c=>output+=c);child.on('error',reject);child.on('close',code=>{if(code!==0){reject(Error('Calculation stopped or exceeded its limit.'));return;}try{const value=JSON.parse(output);if(value.error)reject(Error(value.error));else resolve(value);}catch(error){reject(error);}});});
 child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify({expression}));return result;
}
