import path from 'node:path';
import os from 'node:os';
import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const python=path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3');
const renderer=fileURLToPath(new URL('./render-file.py',import.meta.url));
export async function generateFile(file){
 if(!file||typeof file.name!=='string'||!file.name.trim()||file.name.length>180||/[\\/\x00-\x1f]/.test(file.name)||['.','..'].includes(file.name))throw Error('Invalid generated filename.');
 const ext=path.extname(file.name).toLowerCase();
 if(typeof file.content!=='string'||file.content.length>60000)throw Error('Generated file content exceeds the size limit.');
 if(['.pdf','.pptx','.docx','.xlsx'].includes(ext)){
  if(file.encoding&&file.encoding!=='utf8')throw Error('Document rendering requires text content.');
  const child=execFile(python,[renderer],{timeout:30000,maxBuffer:12*1024*1024},()=>{});
  const result=new Promise((resolve,reject)=>{
   let out='';child.stdout.on('data',chunk=>out+=chunk);
   child.on('error',reject);
   child.on('close',code=>{
    if(code!==0){reject(Error('The document could not be generated.'));return;}
    try{resolve(JSON.parse(out));}
    catch{reject(Error('The document renderer returned an invalid file.'));}
   });
  });
  child.stdin.end(JSON.stringify(file));return {name:file.name,...await result};
 }
 const encoding=file.encoding||'utf8';
 if(!['utf8','base64'].includes(encoding))throw Error('Unsupported generated file encoding.');
 if(encoding==='base64'&&(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(file.content)))throw Error('Invalid generated binary file.');
 if(['.png','.jpg','.jpeg','.gif','.webp','.heic','.zip','.mp3','.mp4','.wav','.exe'].includes(ext)&&encoding!=='base64')throw Error('This format requires real binary file data.');
 const data=Buffer.from(file.content,encoding==='base64'?'base64':'utf8');
 return {name:file.name,mime:encoding==='base64'?'application/octet-stream':'text/plain;charset=utf-8',data:data.toString('base64')};
}
