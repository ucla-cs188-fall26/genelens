import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {startTimelineCapture as startCapture,validateCompositorCapture,categoryDiscoveryEvidence} from '../e2e/helpers/timeline-capture.js';
const startTimelineCapture=(page,info,options={})=>startCapture(page,info,{environment:{},compositor:false,...options});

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
test('explicit phase/timeline metadata preserves default categories and stream cap',async()=>{
 const f=fixture([{data:'{"traceEvents":[]}',eof:true}]);const capture=await startTimelineCapture(f.page,f.info,{environment:{BIOLENS_PHASE_TIMELINE:'1',BIOLENS_PHASE_TRACE:'1',BIOLENS_TIMELINE_TRACE:'1'}});const result=await capture.stop();
 assert.equal(result.combinedPhaseDiagnostic,true);assert.equal(result.targetCertification,false);assert.equal(result.maxBytes,20*1024*1024);assert.equal(result.categories.length,6);assert.equal(result.complete,true);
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

test('explicit compositor probe preserves empty or failed discovery and requests only named tags',async()=>{
 for(const discoveryError of [false,true]){
  const f=fixture([{data:'{}',eof:true}],{discoveryError});
  const capture=await startTimelineCapture(f.page,f.info,{compositor:true,environment:{BIOLENS_TIMELINE_TRACE:'1',BIOLENS_COMPOSITOR_EXPLICIT:'1'}});
  const result=await capture.stop();
  assert.deepEqual(result.compositor.enabled,[]);
  assert.deepEqual(result.compositor.explicitCategories,['cc','viz','gpu']);
  assert.deepEqual(result.compositor.includedCategories,['cc','viz','gpu']);
  assert.equal(result.compositor.selectionPolicy,'explicit-known-tags');
  assert.match(result.compositor.interpretation,/attempted filters, not discovered or confirmed support/);
  if(discoveryError){assert.match(result.compositor.discoveryError,/unavailable/);assert.equal(result.compositor.discoveryEvidence,null);}
  else{assert.deepEqual(result.compositor.discoveryEvidence.entries,[]);assert.equal(result.compositor.discoveryEvidence.totalCount,0);}
  assert.deepEqual(f.calls.find(c=>c.method==='Tracing.start').args.traceConfig.includedCategories.slice(6),['cc','viz','gpu']);
  assert.equal(result.maxBytes,20*1024*1024);assert.equal(result.targetCertification,false);assert.equal(result.complete,true);
 }
 const base={BIOLENS_TIMELINE_TRACE:'1',BIOLENS_COMPOSITOR_TRACE:'1',BIOLENS_COMPOSITOR_EXPLICIT:'1'};
 assert.doesNotThrow(()=>validateCompositorCapture(base));
 assert.throws(()=>validateCompositorCapture({...base,BIOLENS_COMPOSITOR_TRACE:'0'}),/require/);
 for(const flag of ['BIOLENS_CPU_PROFILE','BIOLENS_PHASE_TRACE','BIOLENS_COMMIT_TRACE','BIOLENS_LONG_FRAME_TRACE'])assert.throws(()=>validateCompositorCapture({...base,[flag]:'1'}));
 assert.throws(()=>validateCompositorCapture({...base,BIOLENS_TIMELINE_TRACE:'0'}),/requires/);
});

test('raw category groups survive discovery without implying exact-name absence means no compositor work',async()=>{
 const categories=['cc,benchmark,disabled-by-default-devtools.timeline.frame','gpu.service','cc,benchmark,input,input.scrolling','cc'];
 const f=fixture([{data:'{}',eof:true}],{categories});const capture=await startTimelineCapture(f.page,f.info,{compositor:true,environment:{BIOLENS_TIMELINE_TRACE:'1'}});const result=await capture.stop();
 assert.deepEqual(result.compositor.discoveryEvidence.entries,categories);assert.equal(result.compositor.discoveryEvidence.truncated,false);
 assert.deepEqual(result.compositor.enabled,['cc']);assert.deepEqual(result.compositor.absent,['viz','gpu']);
 assert.match(result.compositor.interpretation,/exact response-string matches only/);
 assert.deepEqual(f.calls.find(c=>c.method==='Tracing.start').args.traceConfig.includedCategories.slice(6),['cc']);
});

test('category evidence bounds encoded bytes and entry count without cutting strings or hiding truncation',()=>{
 const categories=['cc','雪','quote"','cc'];
 const full=categoryDiscoveryEvidence(categories);assert.deepEqual(full.entries,categories);assert.equal(full.jsonBytes,Buffer.byteLength(JSON.stringify(categories)));assert.equal(full.totalCount,4);
 const size=Buffer.byteLength(JSON.stringify(categories.slice(0,2)));
 const limited=categoryDiscoveryEvidence(categories,{maxBytes:size});assert.deepEqual(limited.entries,categories.slice(0,2));assert.equal(limited.jsonBytes,size);assert.equal(limited.truncated,true);assert.equal(limited.retainedCount,2);
 assert.deepEqual(categoryDiscoveryEvidence(categories,{maxEntries:1}).entries,['cc']);
 assert.deepEqual(categoryDiscoveryEvidence(['x'.repeat(65537)]).entries,[]);
 assert.equal(categoryDiscoveryEvidence([]).truncated,false);
 assert.throws(()=>categoryDiscoveryEvidence(['cc',null]),/Invalid category/);
 assert.throws(()=>categoryDiscoveryEvidence([],{maxBytes:1}),/limits/);
});

test('failed discovery is unknown rather than an invented empty raw response',async()=>{
 const f=fixture([{data:'{}',eof:true}],{discoveryError:true});const capture=await startTimelineCapture(f.page,f.info,{compositor:true,environment:{BIOLENS_TIMELINE_TRACE:'1'}});const result=await capture.stop();
 assert.equal(result.compositor.discoveryEvidence,null);assert.deepEqual(result.compositor.absent,[]);assert.match(result.compositor.discoveryError,/unavailable/);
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

test('supplemental input capture retains exact narrow categories and complete-only parse',async()=>{
 const f=fixture([{data:'{"traceEvents":[]}',eof:true}]);const capture=await startTimelineCapture(f.page,f.info,{inputPresentation:true});const result=await capture.stop();assert.deepEqual(result.metadata.categories,['input','latencyInfo','blink.user_timing']);assert.equal(result.metadata.maxBytes,20*1024*1024);assert.deepEqual(result.trace,{traceEvents:[]});
 const partial=fixture([{data:'123456',eof:true}]);const p=await startTimelineCapture(partial.page,partial.info,{inputPresentation:true,maxBytes:3});assert.equal((await p.stop()).trace,null);
 await assert.rejects(startTimelineCapture(f.page,f.info,{inputPresentation:true,environment:{BIOLENS_PHASE_TRACE:'1'}}),/isolated/);
});

test('draw join pipeline is explicit input-only diagnostic, without increasing original stream limits',async()=>{
 const f=fixture([{data:'{"traceEvents":[]}',eof:true}]);const capture=await startTimelineCapture(f.page,f.info,{inputPresentation:true,framePipeline:true});const {metadata}=await capture.stop();assert.deepEqual(metadata.categories,['input','latencyInfo','blink.user_timing','benchmark','graphics.pipeline']);assert.equal(metadata.maxBytes,20*1024*1024);assert.equal(metadata.framePipelineDiagnostic,true);await assert.rejects(startTimelineCapture(f.page,f.info,{framePipeline:true}),/requires supplemental/);
});
