import test from 'node:test';
import assert from 'node:assert/strict';
import {signInJson,providerError} from '../tutor-host/chatgpt-errors.mjs';

test('400 on sign-in, renewal, and inference has distinct advice without exposing request data',async t=>{
 const data={error:{message:'private source',code:'private_code',param:'private_field'}};
 const responses=[Response.json({error:'invalid_grant'},{status:400}),Response.json(data,{status:400}),new Response('private response',{status:400}),Response.json(data,{status:400})];
 const fetchStub=t.mock.method(globalThis,'fetch',async()=>responses.shift());
 for(let i=0;i<3;i++){
  await assert.rejects(signInJson('https://fixture.invalid',{},true),error=>{
   assert.match(error.message,/sign-in renewal \(400\).*sign out, then sign in/);
   assert.doesNotMatch(error.message,/private|model request/);return true;
  });
 }
 await assert.rejects(signInJson('https://fixture.invalid'),/ChatGPT sign-in failed \(400\)/);
 assert.equal(fetchStub.mock.callCount(),4);
 const message=providerError(data,400);
 assert.match(message,/model request \(400\).*No paid fallback/);
 assert.doesNotMatch(message,/private|sign-in/);
 assert.match(providerError({error:{param:'reasoning.effort'}},400),/reasoning\.effort/);
});
test('account, quota and connection problems stay distinct',async t=>{
 assert.match(providerError({},401),/sign-in/);
 assert.match(providerError({},403),/did not permit/);
 assert.match(providerError({},429),/included ChatGPT allowance/);
 const fetchStub=t.mock.method(globalThis,'fetch',async()=>new Response('',{status:429}));
 await assert.rejects(signInJson('https://fixture.invalid',{},true),/sign-in renewal is temporarily rate limited/);
 fetchStub.mock.mockImplementation(async()=>{throw Error('private connection details');});
 await assert.rejects(signInJson('https://fixture.invalid',{},true),/could not reach the sign-in service/);
 assert.equal(fetchStub.mock.callCount(),2);
});
