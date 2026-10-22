import test from 'node:test';
import assert from 'node:assert/strict';
import {completeEvidence} from '../server/evidence-completion.js';

// Prospective optional observer API; not executed by author. Ordinary callers
// retain their current signature/output and durable track semantics.
test('actual bounded completion exposes original capped page before held child completion without claiming complete coverage',async()=>{
 let release;const held=new Promise(resolve=>release=resolve),calls=[],progress=[];
 const row={chrom:'chr1',chromStart:1,chromEnd:9,name:'duplicate'},rows=[row,{...row}],fetchRows=async(start,end)=>{calls.push({start,end});if(calls.length>1)await held;return {rows:start===0&&end===16?rows:[],truncated:start===0&&end===16,sourceVersion:'v1',fetchedAt:'2026-10-22T00:00:00.000Z'};};
 const pending=completeEvidence(0,16,fetchRows,0,{onProgress:(snapshot,context)=>progress.push({snapshot,context})});
 try{for(let turn=0;turn<20&&calls.length<2;turn++)await Promise.resolve();assert.equal(calls.length,2,'real root page and first held child reached');assert.ok(progress.length>0,'initial raw page must publish before child response');assert.equal(progress[0].context.phase,'initial');assert.equal(progress[0].context.start,0);assert.equal(progress[0].context.end,16);assert.equal(progress[0].snapshot.truncated,true);assert.equal(progress[0].snapshot.rows.length,2);assert.equal(progress[0].snapshot.rowProvenance.length,2);assert.equal(progress[0].snapshot.completionRequests,1);assert.equal(progress[0].snapshot.sourceVersion,'v1');}
 finally{release();await pending;}
});

test('optional progress preserves existing seven-read terminal multiplicity, row provenance and version-conflict contract',async()=>{
 const fetchRows=async(start,end)=>({rows:[{chrom:'chr1',chromStart:0,chromEnd:16,name:'same'},{chrom:'chr1',chromStart:0,chromEnd:16,name:'same'}],truncated:true,sourceVersion:'v1',fetchedAt:'2026-10-22T00:00:00.000Z'}),baseline=await completeEvidence(0,16,fetchRows),progress=[];
 const result=await completeEvidence(0,16,fetchRows,0,{onProgress:(snapshot,context)=>progress.push({snapshot,context})});assert.deepEqual(result,baseline);assert.equal(result.completionRequests,7);assert.equal(result.rows.length,2);assert.equal(result.rowProvenance.length,2);assert.equal(result.truncated,true);
 let count=0;const conflicting=await completeEvidence(0,16,async()=>({rows:[{name:'original'}],truncated:++count===1,sourceVersion:count===1?'v1':'v2'}),0,{onProgress(){}});assert.equal(conflicting.versionStatus,'conflicting');assert.equal(conflicting.truncated,true);assert.match(conflicting.completionError,/version changed/);assert.deepEqual(conflicting.rows,[{name:'original'}]);
});
test('actual completion does not swallow initial observer failure or start children after undeliverable partial',async()=>{
 let calls=0;const fetchRows=async()=>{calls++;return {rows:[{name:'observed'}],truncated:true,sourceVersion:'v1'};};
 await assert.rejects(completeEvidence(0,16,fetchRows,0,{onProgress:()=>{throw Error('Owned stream sink unavailable');}}),/Owned stream sink unavailable/);assert.equal(calls,1);
});
test('actual completion awaits initial delivery backpressure before starting any child provider demand',async()=>{
 let release;const delivery=new Promise(resolve=>release=resolve),calls=[];
 const pending=completeEvidence(0,16,async(start,end)=>{calls.push({start,end});return {rows:[],truncated:start===0&&end===16,sourceVersion:'v1'};},0,{onProgress:(_snapshot,context)=>context.phase==='initial'?delivery:undefined});
 try{for(let turn=0;turn<20;turn++)await Promise.resolve();assert.equal(calls.length,1,'no child starts before accepted initial write/drain');}finally{release();await pending;}
});
test('owned cancellation rejects before a provider read and while initial observer delivery is held',async()=>{
 const early=new AbortController();early.abort();let calls=0;await assert.rejects(completeEvidence(0,16,async()=>{calls++;return {rows:[],truncated:true};},0,{signal:early.signal,onProgress(){}}),{name:'AbortError'});assert.equal(calls,0);
 const controller=new AbortController();let entered=false,release;const held=new Promise(resolve=>release=resolve),pending=completeEvidence(0,16,async()=>{calls++;return {rows:[],truncated:true};},0,{signal:controller.signal,onProgress:()=>{entered=true;return held;}});
 for(let turn=0;turn<20&&!entered;turn++)await Promise.resolve();controller.abort();try{await assert.rejects(pending,{name:'AbortError'});assert.equal(calls,1);}finally{release();}
});
test('nested observer rejection escapes recursive partial fallback; observation cannot mutate final canonical rows',async()=>{
 let calls=0;await assert.rejects(completeEvidence(0,16,async()=>({rows:[{name:'original'}],truncated:++calls===1,sourceVersion:'v1'}),0,{onProgress:(_snapshot,context)=>{if(context.phase!=='initial')throw Error('Child sink failed');}}),/Child sink failed/);assert.equal(calls,2);
 const original={name:'source',nested:{value:1}},seen=[];const result=await completeEvidence(0,16,async()=>({rows:[original],truncated:false,sourceVersion:'v1'}),0,{onProgress:snapshot=>{seen.push(snapshot);assert.throws(()=>{snapshot.rows[0].nested.value=2;},TypeError);}});assert.equal(seen.length,1);assert.equal(original.nested.value,1);assert.equal(result.rows[0],original);assert.equal(result.rows[0].nested.value,1);
});
test('held provider cancellation forwards actual signal, releases listener and never publishes late page',async()=>{
 const controller=new AbortController(),listeners=new Set(),add=controller.signal.addEventListener.bind(controller.signal),remove=controller.signal.removeEventListener.bind(controller.signal);controller.signal.addEventListener=(type,listener,options)=>{if(type==='abort')listeners.add(listener);return add(type,listener,options);};controller.signal.removeEventListener=(type,listener,options)=>{if(type==='abort')listeners.delete(listener);return remove(type,listener,options);};
 let release,received,calls=0,progress=0;const held=new Promise(resolve=>release=resolve),pending=completeEvidence(0,16,(_start,_end,context)=>{calls++;received=context?.signal;return held;},0,{signal:controller.signal,onProgress:()=>progress++});for(let turn=0;turn<4;turn++)await Promise.resolve();assert.equal(received,controller.signal);controller.abort();await assert.rejects(pending,{name:'AbortError'});assert.equal(listeners.size,0);release({rows:[],truncated:true});for(let turn=0;turn<4;turn++)await Promise.resolve();assert.equal(calls,1);assert.equal(progress,0);assert.equal(listeners.size,0);
});
test('sink synchronous abort still observes its returned late rejection without unhandled promise',async()=>{
 const controller=new AbortController(),unhandled=[];let rejectSink;const sink=new Promise((_resolve,reject)=>rejectSink=reject),listen=reason=>unhandled.push(reason);process.on('unhandledRejection',listen);
 try{await assert.rejects(completeEvidence(0,16,async()=>({rows:[],truncated:true}),0,{signal:controller.signal,onProgress:()=>{controller.abort();return sink;}}),{name:'AbortError'});rejectSink(Error('Late owned sink failure'));await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(unhandled,[]);}
 finally{process.removeListener('unhandledRejection',listen);}
});
