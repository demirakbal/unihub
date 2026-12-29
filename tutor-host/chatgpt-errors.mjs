// Never echo provider messages, request contents, or arbitrary field names.
function errorCode(data){
 return typeof data?.error==='string'?data.error:data?.error?.code||data?.detail?.code||data?.code||'';
}
export async function signInJson(url,options={},renewal=false){
 const step=renewal?'ChatGPT sign-in renewal':'ChatGPT sign-in';
 let response;
 try{response=await fetch(url,{...options,signal:options.signal||AbortSignal.timeout(25000)});}
 catch{throw Error(`${step} could not reach the sign-in service. Check your connection.`);}
 let data;
 try{data=await response.json();}catch{if(response.ok)throw Error(`${step} returned an unreadable response.`);}
 if(response.ok)return data;
 const {status}=response,code=errorCode(data);
 if(status===429)throw Error(`${step} is temporarily rate limited (429). Try again later.`);
 if(renewal&&(status===400||status===401||code==='invalid_grant')){
  throw Error(`ChatGPT rejected the saved sign-in renewal (${status}). In Uni Hub Settings, sign out, then sign in again.`);
 }
 throw Error(`${step} failed (${status}). ${status>=500?'Try again later.':'Check your ChatGPT account in Uni Hub Settings.'}`);
}
const fields=new Set(['model','reasoning','reasoning.effort','reasoning.summary','input','tools','instructions','store','stream']);
export function providerError(data,status){
 const code=errorCode(data);
 if(/usage_limit|usage_unavailable/.test(code)||status===429)return 'Your included ChatGPT allowance is unavailable or at its limit. No paid fallback was used. Try after it resets.';
 if(status===401||code==='invalid_grant')return 'ChatGPT rejected your sign-in. In Uni Hub Settings, sign out, then sign in again.';
 if(status===403)return 'ChatGPT did not permit this request for your account. No paid fallback was used.';
 const param=data?.error?.param||data?.detail?.param||data?.param;
 const detail=fields.has(param)?` Check the ${param} setting.`:
  ['model_not_found','unsupported_model'].includes(code)?' Check the selected model in Uni Hub Settings.':'';
 return `ChatGPT ${status===400?'rejected':'could not complete'} the model request (${status}).${detail} No paid fallback was used.`;
}
