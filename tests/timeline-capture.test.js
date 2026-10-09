import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {startTimelineCapture,validateCompositorCapture} from '../e2e/helpers/timeline-capture.js';

function fixture(parts,{readError=false,categories=[],discoveryError=false}={}){
  const calls=[],attachments=[],client=new EventEmitter();let detached=0;
  client.send=async(method,args)=>{calls.push({method,args});if(method==='Tracing.getCategories'){if(discoveryError)throw Error('Discovery unavailable');return {categories};}if(method==='Tracing.end')queueMicrotask(()=>client.emit('Tracing.tracingComplete',{stream:'trace'}));if(method==='IO.read'){if(readError)throw new Error('read failed');return parts.shift();}return {};};
  client.detach=async()=>{detached++;};
  return {page:{context:()=>({newCDPSession:async()=>client})},info:{attach:async(name,value)=>attachments.push({name,...value})},calls,attachments,detached:()=>detached};
}
test('timeline capture attaches complete JSON and closes stream once on repeated stop',async()=>{
  const f=fixture([{data:'{"traceEvents":[]}',eof:true}]);const capture=await startTimelineCapture(f.page,f.info);const result=await capture.stop();await capture.stop(true);
  assert.equal(result.complete,true);assert.equal(f.attachments[0].name,'browser-timeline-trace');assert.equal(f.calls.filter(call=>call.method==='IO.close').length,1);assert.equal(f.detached(),1);
});

test('optional compositor categories are discovered and missing categories reported without changing defaults',async()=>{
 for(const categories of [['cc','viz','gpu'],['cc'],[]]){
  const f=fixture([{data:'{}',eof:true}],{categories});const capture=await startTimelineCapture(f.page,f.info,{compositor:true,environment:{BIOLENS_TIMELINE_TRACE:'1'}});const result=await capture.stop();
  assert.deepEqual(result.compositor.enabled,categories);assert.deepEqual(result.compositor.absent,['cc','viz','gpu'].filter(v=>!categories.includes(v)));assert.equal(result.maxBytes,20*1024*1024);assert.equal(result.targetCertification,false);assert.equal(result.complete,true);
  assert.deepEqual(f.calls.find(c=>c.method==='Tracing.start').args.traceConfig.includedCategories.slice(6),categories);
 }
 const f=fixture([{data:'{}',eof:true}]);const capture=await startTimelineCapture(f.page,f.info,{compositor:false});await capture.stop();assert.equal(f.calls.some(c=>c.method==='Tracing.getCategories'),false);assert.equal(capture.metadata.categories.length,6);
});
test('compositor discovery failure and truncated stream remain explicitly incomplete evidence',async()=>{
 const f=fixture([{data:'123456',eof:true}],{discoveryError:true});const capture=await startTimelineCapture(f.page,f.info,{compositor:true,environment:{BIOLENS_TIMELINE_TRACE:'1'},maxBytes:3});const result=await capture.stop();assert.match(result.compositor.discoveryError,/unavailable/);assert.deepEqual(result.compositor.enabled,[]);assert.deepEqual(result.compositor.absent,[]);assert.equal(result.complete,false);assert.equal(result.truncated,true);assert.equal(result.categories.length,6);assert.equal(f.calls.filter(c=>c.method==='IO.close').length,1);
});
test('compositor mode refuses missing timeline or mixed CPU/PHASE diagnostics before CDP capture',async()=>{
 assert.throws(()=>validateCompositorCapture({BIOLENS_COMPOSITOR_TRACE:'1'}),/requires/);
 assert.doesNotThrow(()=>validateCompositorCapture({}));
 for(const environment of [{},{BIOLENS_TIMELINE_TRACE:'1',BIOLENS_CPU_PROFILE:'1'},{BIOLENS_TIMELINE_TRACE:'1',BIOLENS_PHASE_TRACE:'1'}]){
  const f=fixture([]);await assert.rejects(startTimelineCapture(f.page,f.info,{compositor:true,environment}),/separately/);assert.equal(f.calls.length,0);
 }
});
test('timeline capture bounds bytes and labels truncated output as partial binary',async()=>{
  const f=fixture([{data:Buffer.from('123456789').toString('base64'),base64Encoded:true,eof:true}]);const capture=await startTimelineCapture(f.page,f.info,{maxBytes:5});const result=await capture.stop();
  assert.equal(result.bytes,5);assert.equal(result.truncated,true);assert.equal(result.complete,false);assert.equal(f.attachments[0].body.toString(),'12345');assert.equal(f.attachments[0].contentType,'application/octet-stream');assert.equal(f.calls.filter(call=>call.method==='IO.close').length,1);
});
test('timeline read errors close stream and report error rather than claiming completion',async()=>{
  const f=fixture([],{readError:true});const capture=await startTimelineCapture(f.page,f.info);const result=await capture.stop(true);
  assert.equal(result.complete,false);assert.equal(result.incompleteWorkload,true);assert.match(result.captureError,/read failed/);assert.equal(f.calls.filter(call=>call.method==='IO.close').length,1);assert.equal(f.detached(),1);
});
