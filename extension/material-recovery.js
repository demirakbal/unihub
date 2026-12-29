import {STAGING} from './desktop-originals.js';

// Ignore old receipts, archived sources and prior versions. A staged file can
// survive a tab closing between the browser save and the first helper request.
export function pendingOriginals(active,records){
 const pending=new Map(records.filter(r=>r.value.status==='pending').map(r=>[r.id,r.value.versionId]));
 return new Set(active.filter(item=>{
  const v=item.versions.at(-1);
  return v&&(v.storage===STAGING||pending.has(item.sourceKey)&&pending.get(item.sourceKey)===v.id);
 }).map(item=>item.sourceKey));
}

export async function finishPending(keys,batch,{stopped=()=>false,onItem=()=>{}}={}){
 let done=0,attempted=0;
 const errors=[];
 try{
  for(const key of keys){
   if(stopped())break;
   attempted++;
   try{await batch.save(key);done++;onItem(key,'',attempted);}
   catch(error){
    errors.push(error.message);onItem(key,error.message,attempted);
    if(/helper|connect/i.test(error.message))break;
   }
  }
 }finally{await batch.finish();}
 return {done,errors};
}

export function importSummary({added,updated,unchanged,finished,missing,failed,pending,removed,stopped,inventoryError}){
 const parts=[added+' added',updated+' updated',unchanged+' unchanged'];
 if(finished)parts.push(finished+' local saves finished');
 if(missing)parts.push(missing+' unavailable on Brightspace (404)');
 if(pending)parts.push(pending+' saved in browser, pending on Desktop');
 if(failed)parts.push(failed+' failed');
 if(removed)parts.push(removed+' videos excluded');
 if(stopped)parts.push('stopped');
 const advice=[];
 if(pending)advice.push('Choose Finish local saves.');
 if(missing)advice.push('Use Open source to check missing items.');
 if(failed)advice.push('Review the failed items.');
 if(inventoryError)advice.push(inventoryError);
 if(!advice.length&&!stopped)advice.push('You can now Build Brain.');
 return {message:[parts.join(' · ')+'.',...advice].join(' '),error:Boolean(pending||missing||failed||inventoryError)};
}
