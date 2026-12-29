import test from 'node:test';
import assert from 'node:assert/strict';
import {redactRuntime,recordRuntime,runtimeDiagnostics} from '../tutor-host/runtime-diagnostics.mjs';
test('diagnostics redact credentials and bound their log history',()=>{
 const input='Authorization: Bearer very-private-bearer access_token="private-access" refresh_token=private-refresh bridgeKey=private-bridge https://example.test/?code=private-code&state=private-state';
 const output=redactRuntime(input);
 for(const secret of ['very-private-bearer','private-access','private-refresh','private-bridge','private-code','private-state'])assert.ok(!output.includes(secret));
 for(let index=0;index<250;index++)recordRuntime({type:'test',message:'event '+index});
 const logs=runtimeDiagnostics('logs',{});assert.equal(logs.events.length,80);assert.equal(logs.events.at(-1).message,'event 249');
 assert.throws(()=>runtimeDiagnostics('credentials',{}));
 const status=runtimeDiagnostics('status',{protocolVersion:16,signedIn:true});assert.equal(status.protocolVersion,16);assert.equal(status.signedIn,true);assert.ok(!('access_token' in status));
});
