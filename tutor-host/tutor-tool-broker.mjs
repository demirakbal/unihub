import crypto from 'node:crypto';
export class TutorToolBroker{
 constructor({signal}){this.signal=signal;this.pending=new Map();this.abort=()=>this.close();signal.addEventListener('abort',this.abort,{once:true});}
 requests(){return [...this.pending].map(([requestId,p])=>({requestId,name:p.name,args:p.args}));}
 perform(name,args){
  this.signal.throwIfAborted();const requestId=crypto.randomUUID();
  return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{this.pending.delete(requestId);reject(Error('The course page did not respond to the tool. Keep the tutor open.'));},45000);this.pending.set(requestId,{name,args,resolve,reject,timer});});
 }
 receive({requestId,value,error}){
  const p=this.pending.get(requestId);if(!p)throw Error('This tutor tool request has expired.');
  clearTimeout(p.timer);this.pending.delete(requestId);error?p.reject(Error(String(error).slice(0,1000))):p.resolve(value);
 }
 close(){this.signal.removeEventListener('abort',this.abort);for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(Error('Tutor tool cancelled.'));}this.pending.clear();}
}
