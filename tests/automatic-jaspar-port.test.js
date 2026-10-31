import test from 'node:test';
import assert from 'node:assert/strict';
import {automaticPublicationFixture as fixture} from './helpers/owned-automatic-publication-source-fixture.js';
import {prepareOwnedOriginalAutomaticFamily} from '../src/owned-original-automatic-family.js';
import {prepareOwnedAutomaticJasparPort,prepareOwnedAutomaticJasparFromPort} from '../src/owned-automatic-jaspar-port.js';

test('actual App port is lazy and scopes two original consumers over one paid parser result',()=>fixture(async f=>{
 const family=await prepareOwnedOriginalAutomaticFamily({scope:f.scope,workspaceId:'A'}),Native=globalThis.DecompressionStream;let calls=0;globalThis.DecompressionStream=class extends Native{constructor(format){calls++;super(format);}};
 const before={...f.governor.diagnostics().used};let port,A,B,a,w,b,v,library;
 try{port=await prepareOwnedAutomaticJasparPort({family,scope:f.scope,workspaceId:'A'});assert.equal(calls,0);A=await prepareOwnedAutomaticJasparFromPort(port.value,{family,scope:f.scope,workspaceId:'A'});a=A.claim('app');w=A.claim('worker');A.completePublication();library=A.library;assert.equal(calls,1);assert.equal(library.motifs.length,1019);
 B=await prepareOwnedAutomaticJasparFromPort(port.value,{family,scope:f.scope,workspaceId:'A'});b=B.claim('app');v=B.claim('worker');B.completePublication();assert.equal(B.library,library);assert.equal(calls,1);A.abandon();a.release();w.release();assert.equal(B.isCurrent(),true);port.release();assert.equal(B.isCurrent(),false);assert.equal(library.motifs.length,1019);library=null;b.release();v.release();B.abandon();assert.deepEqual(f.governor.diagnostics().used,before);
 }finally{library=null;A?.abandon();a?.release();w?.release();B?.abandon();b?.release();v?.release();port?.release();family.release();globalThis.DecompressionStream=Native;}
}));
test('unknown/cloned port never reads caller metadata and unused real port returns its paid baseline',()=>fixture(async f=>{
 let reads=0;await assert.rejects(prepareOwnedAutomaticJasparFromPort(new Proxy({},{get(){reads++;throw Error('metadata');}}),null),{name:'AbortError'});assert.equal(reads,0);
 const family=await prepareOwnedOriginalAutomaticFamily({scope:f.scope,workspaceId:'A'}),before={...f.governor.diagnostics().used};let port;
 try{port=await prepareOwnedAutomaticJasparPort({family,scope:f.scope,workspaceId:'A'});await assert.rejects(prepareOwnedAutomaticJasparFromPort({...port.value},null),{name:'AbortError'});port.release();await assert.rejects(prepareOwnedAutomaticJasparFromPort(port.value,{family,scope:f.scope,workspaceId:'A'}),{name:'AbortError'});assert.deepEqual(f.governor.diagnostics().used,before);}finally{port?.release();family.release();}
}));
test('layout cancellation does not refund or duplicate the actual App cold parser flight',()=>fixture(async f=>{
 const family=await prepareOwnedOriginalAutomaticFamily({scope:f.scope,workspaceId:'A'}),Native=globalThis.DecompressionStream,controller=new AbortController();let open,entered,calls=0;
 const gate=new Promise(resolve=>{open=resolve;}),reading=new Promise(resolve=>{entered=resolve;});globalThis.DecompressionStream=class{constructor(format){calls++;const actual=new Native(format);this.writable=actual.writable;this.readable=actual.readable.pipeThrough(new TransformStream({async transform(chunk,sink){entered();await gate;sink.enqueue(chunk);}}));}};
 let port,pending,next,consumer,app,worker;
 try{port=await prepareOwnedAutomaticJasparPort({family,scope:f.scope,workspaceId:'A'});pending=prepareOwnedAutomaticJasparFromPort(port.value,{family,scope:f.scope,workspaceId:'A',signal:controller.signal});const refused=assert.rejects(pending,{name:'AbortError'});await reading;controller.abort();next=prepareOwnedAutomaticJasparFromPort(port.value,{family,scope:f.scope,workspaceId:'A'});await new Promise(setImmediate);assert.equal(calls,1);assert.ok(f.governor.diagnostics().used.transientBytes>0);open();await refused;consumer=await next;app=consumer.claim('app');worker=consumer.claim('worker');consumer.completePublication();assert.equal(consumer.library.motifs.length,1019);assert.equal(calls,1);}
 finally{open();await pending?.catch(()=>{});await next?.then(value=>{consumer??=value;},()=>{});consumer?.abandon();app?.release();worker?.release();port?.release();family.release();globalThis.DecompressionStream=Native;}
}));