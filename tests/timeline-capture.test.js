import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {startTimelineCapture} from '../e2e/helpers/timeline-capture.js';

function fixture(parts,{readError=false}={}){
  const calls=[],attachments=[],client=new EventEmitter();let detached=0;
  client.send=async(method,args)=>{calls.push({method,args});if(method==='Tracing.end')queueMicrotask(()=>client.emit('Tracing.tracingComplete',{stream:'trace'}));if(method==='IO.read'){if(readError)throw new Error('read failed');return parts.shift();}return {};};
  client.detach=async()=>{detached++;};
  return {page:{context:()=>({newCDPSession:async()=>client})},info:{attach:async(name,value)=>attachments.push({name,...value})},calls,attachments,detached:()=>detached};
}
test('timeline capture attaches complete JSON and closes stream once on repeated stop',async()=>{
  const f=fixture([{data:'{"traceEvents":[]}',eof:true}]);const capture=await startTimelineCapture(f.page,f.info);const result=await capture.stop();await capture.stop(true);
  assert.equal(result.complete,true);assert.equal(f.attachments[0].name,'browser-timeline-trace');assert.equal(f.calls.filter(call=>call.method==='IO.close').length,1);assert.equal(f.detached(),1);
});
test('timeline capture bounds bytes and labels truncated output as partial binary',async()=>{
  const f=fixture([{data:Buffer.from('123456789').toString('base64'),base64Encoded:true,eof:true}]);const capture=await startTimelineCapture(f.page,f.info,{maxBytes:5});const result=await capture.stop();
  assert.equal(result.bytes,5);assert.equal(result.truncated,true);assert.equal(result.complete,false);assert.equal(f.attachments[0].body.toString(),'12345');assert.equal(f.attachments[0].contentType,'application/octet-stream');assert.equal(f.calls.filter(call=>call.method==='IO.close').length,1);
});
test('timeline read errors close stream and report error rather than claiming completion',async()=>{
  const f=fixture([],{readError:true});const capture=await startTimelineCapture(f.page,f.info);const result=await capture.stop(true);
  assert.equal(result.complete,false);assert.equal(result.incompleteWorkload,true);assert.match(result.captureError,/read failed/);assert.equal(f.calls.filter(call=>call.method==='IO.close').length,1);assert.equal(f.detached(),1);
});
