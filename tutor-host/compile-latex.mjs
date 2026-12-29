import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const run=promisify(execFile);
export async function compileLatex(body){
 if(process.platform!=='darwin'||!/\.tex$/i.test(body.name||''))throw Error('Choose a LaTeX .tex file.');
 if(typeof body.data!=='string'||!/^[A-Za-z0-9+/]*={0,2}$/.test(body.data))throw Error('Invalid LaTeX file.');
 const bytes=Buffer.from(body.data,'base64');if(bytes.length>20*1024*1024)throw Error('LaTeX file exceeds 20 MB.');
 let compiler;try{await fs.access('/Library/TeX/texbin/pdflatex');compiler='/Library/TeX/texbin/pdflatex';}catch{throw Error('A local LaTeX compiler is unavailable. Install MacTeX to compile this file.');}
 const directory=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'unihub-latex-')));
 try{
  await fs.writeFile(path.join(directory,'main.tex'),bytes,{mode:0o600});
  // Never expose the user’s home, saved credentials or network to uploaded TeX.
  const quote=value=>JSON.stringify(value);
  const profile=`(version 1)(deny default)(import "dyld-support.sb")(allow process*)(allow file-read-metadata file-test-existence)(allow sysctl-read)(allow mach-lookup)(allow file-read* (subpath "/usr") (subpath "/System") (subpath "/Library/TeX") (subpath "/Library/Fonts") (subpath ${quote(directory)}) (literal "/dev/null") (literal "/dev/urandom"))(allow file-write* (subpath ${quote(directory)}) (literal "/dev/null"))`;
  const env={PATH:'/usr/bin:/bin:/Library/TeX/texbin',HOME:directory,TMPDIR:directory,TEXMFHOME:directory,TEXMFVAR:directory,TEXMFCONFIG:directory,openin_any:'p',openout_any:'p',shell_escape:'f'};
  try{
   for(let pass=0;pass<2;pass++)await run('/usr/bin/sandbox-exec',['-p',profile,compiler,'-no-shell-escape','-interaction=nonstopmode','-halt-on-error','-file-line-error','main.tex'],{cwd:directory,env,timeout:30000,maxBuffer:2*1024*1024});
  }catch(error){
   let log='';try{log=await fs.readFile(path.join(directory,'main.log'),'utf8');}catch{}
   const lines=(log||error.stdout||error.stderr||error.message).split('\n'),index=lines.findIndex(line=>line.startsWith('!')||/^\.\/main\.tex:\d+:/.test(line));
   throw Error('LaTeX compilation failed. '+(index>=0?lines.slice(index,index+12).join('\n'):lines.slice(-18).join('\n')).slice(0,2200).replaceAll(directory,'[temporary folder]'));
  }
  const pdf=await fs.readFile(path.join(directory,'main.pdf'));if(pdf.length>20*1024*1024)throw Error('Compiled PDF exceeds 20 MB.');
  return {name:body.name.replace(/\.tex$/i,'.pdf'),mime:'application/pdf',data:pdf.toString('base64')};
 }finally{await fs.rm(directory,{recursive:true,force:true});}
}
