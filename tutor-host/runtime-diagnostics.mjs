const events=[];
export function redactRuntime(value,limit=12000){return String(value??'').replace(/Bearer\s+[^\s"']+/gi,'Bearer [redacted]').replace(/\b((?:access|refresh|id)[_-]?token|authorization|x-unihub-key|bridge[_-]?key|client_secret|code_verifier|cookie)\b(["'\s:=]+)([^\s,"'}]+)/gi,'$1$2[redacted]').replace(/sk-[a-z0-9_-]{16,}/gi,'[redacted]').replace(/([?&](?:code|state|nonce)=)[^&\s]+/gi,'$1[redacted]').slice(0,limit);}
export function recordRuntime(event){events.push({at:new Date().toISOString(),...event,message:event.message?redactRuntime(event.message):undefined});if(events.length>200)events.shift();}
export function runtimeDiagnostics(kind,state){
 if(!['status','logs'].includes(kind))throw Error('Choose diagnostics kind status or logs.');
 return kind==='logs'?{events:events.slice(-80)}:{...state,nodeVersion:process.version,platform:process.platform,pid:process.pid,uptimeSeconds:Math.floor(process.uptime()),recentErrors:events.filter(event=>event.level==='error'||event.status>=400).slice(-10)};
}
