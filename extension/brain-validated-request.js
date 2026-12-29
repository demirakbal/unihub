// Save model output before validation so interruption never discards paid work.
// Invalid output is archived. An explicit subsequent invocation can repair it
// using a distinct, durable attempt ID instead of replaying a poisoned receipt.
export async function validatedBrainRequest({type,key,prompt,data,attachments={},ask,get,put,validate,signal}){
 const raw=await get(type,key);
 if(raw!==undefined&&raw!==null){
  try{return validate(raw);}catch(error){
   await put(type+'-invalid',key,{raw,error:error.message});
   let repair={...(await get(type+'-repair',key)||{attempt:1}),reason:error.message};
   let saved=await get(type+'-attempt',key+':'+repair.attempt);
   if(saved!==undefined&&saved!==null){
    try{const result=validate(saved);await put(type,key,saved);return result;}
    catch(e){repair={attempt:repair.attempt+1,reason:e.message};saved=null;}
   }
   // Persist before submitting: transport failure resumes this exact attempt.
   await put(type+'-repair',key,repair);signal?.throwIfAborted();
   const value=await ask(prompt,{...data,responseRepair:repair},attachments);
   await put(type+'-attempt',key+':'+repair.attempt,value);signal?.throwIfAborted();
   const result=validate(value);await put(type,key,value);return result;
  }
 }
 signal?.throwIfAborted();const value=await ask(prompt,data,attachments);await put(type,key,value);signal?.throwIfAborted();return validate(value);
}
