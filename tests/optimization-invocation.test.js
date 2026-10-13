import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {captureOptimizationInvocation,isVerifiedOptimizationInvocation,optimizationInvocationContext,boundedOptimizationInvocation,sameOptimizationInvocation} from '../shared/optimization-invocation.js';
import {verifyOptimizationInvocation} from '../server/optimization-invocation.js';
function fixture(){const initial=initialState(),events=[],work={id:'work',initial,state:structuredClone(initial),events,revision:0};let revision=7;function add(type,payload){const event={id:`event-${events.length}`,revision:revision+=3,type,payload};events.push(event);work.state=applyAction(work.state,event);work.revision=event.revision;return event;}add('load',{genome:'custom',chrom:'source-A',start:0,sequence:'GAATTC',source:'SIMULATED',tracks:[]});return {work,add};}
const capture=(work,sourceLinked=true)=>captureOptimizationInvocation({workspaceId:work.id,workspaceRevision:work.revision,state:work.state,historyToken:{eventCount:work.events.length,headEventId:work.events.at(-1)?.id??null},sourceLinked});
const query={kind:'motif',input:{sequence:'GAATTC',pattern:'GAATTC'}};
test('capture snapshots exact scientific context and verifies non-count revision history with metadata-only fast path',()=>{
 const {work,add}=fixture(),original=capture(work);add('view',{center:2});const verified=verifyOptimizationInvocation(work,original,query);assert.equal(verified.context.chrom,'source-A');assert.equal(verified.workspaceRevision,10);assert.equal(verified.eventCount,1);assert.equal(isVerifiedOptimizationInvocation(verified,'work'),true);assert.equal(isVerifiedOptimizationInvocation(verified,'other'),false);
 work.state.sequenceRevision.segments[0].id='changed';assert.notEqual(original.context.sequenceRevision.segments[0].id,'changed','Capture did not borrow mutable workspace maps');
});
test('historical original source remains A after real DNA/locus changes; forged current context cannot borrow old head',()=>{
 const {work,add}=fixture(),original=capture(work);add('load',{genome:'custom',chrom:'source-B',start:100,sequence:'ACGT',source:'SIMULATED',tracks:[]});const verified=verifyOptimizationInvocation(work,original,query);assert.equal(verified.context.chrom,'source-A');assert.equal(verified.context.sequence,'GAATTC');assert.deepEqual(verified.context.sequenceRevision,original.context.sequenceRevision);
 assert.throws(()=>verifyOptimizationInvocation(work,{...original,context:capture(work).context},query),error=>error.status===409);
});
test('forged position, release, reference, map, workspace and linked input are rejected before dispatch',()=>{
 const {work}=fixture(),original=capture(work);
 for(const patch of [{eventCount:99},{workspaceRevision:1},{headEventId:'foreign'},{context:{...original.context,start:10}},{context:{...original.context,reference:'AAAAAA'}},{context:{...original.context,sourceVersion:'forged'}},{context:{...original.context,sequenceRevision:{...original.context.sequenceRevision,id:'forged'}}}])assert.throws(()=>verifyOptimizationInvocation(work,{...original,...patch},query),error=>error.status===409);
 assert.throws(()=>verifyOptimizationInvocation(work,{...original,workspaceId:'other'},query),error=>error.status===400);assert.throws(()=>verifyOptimizationInvocation(work,original,{kind:'motif',input:{sequence:'AAAAAA',pattern:'A'}}),error=>error.status===409);
});
test('detached foreign scenarios retain declared original history without claiming sequence scope; legacy remains explicit',()=>{
 const {work}=fixture(),original=capture(work,false),verified=verifyOptimizationInvocation(work,original,{kind:'motif',input:{sequence:'AAAAAA',pattern:'A'}});assert.equal(verified.scope,'scenario');assert.equal(original.context,null);assert.equal(optimizationInvocationContext({workspaceId:work.id,invocation:verified,context:{chrom:'dispatch'}}),null);assert.equal(verifyOptimizationInvocation(work,null,query),null);assert.deepEqual(optimizationInvocationContext({workspaceId:work.id,context:{legacy:true}}),{legacy:true});
 assert.equal(isVerifiedOptimizationInvocation({...verified,context:{}},work.id),false);
});
test('strict bounded invocation snapshot rejects coercion, accessor execution and oversized metadata',()=>{
 let invoked=false;assert.throws(()=>boundedOptimizationInvocation({get source(){invoked=true;return 'x';}}),/accessors/);assert.equal(invoked,false);assert.throws(()=>boundedOptimizationInvocation({sequence:'A'.repeat(4194305)}),/size/);assert.throws(()=>boundedOptimizationInvocation({revision:NaN}),/finite/);assert.throws(()=>boundedOptimizationInvocation({revision:1n}),/finite/);
});
test('manual snapshots support full 100kb/10000-segment maps while detached capture does not inspect source DNA',()=>{
 const {work}=fixture();work.state.sequence='A'.repeat(100000);work.state.reference=work.state.sequence;work.state.sequenceRevision={id:'mapped',segments:Array.from({length:10000},(_,index)=>({id:`segment-${index}`,offset:0,length:10,referenceStart:index*10,orientation:'+'})),reference:{assembly:'custom',contig:'source-A',start:0,length:100000,domain:'project-source'}};
 const invocation=capture(work);assert.ok(JSON.stringify(invocation).length>524288);assert.equal(invocation.context.sequenceRevision.segments.length,10000);
 const detached=captureOptimizationInvocation({workspaceId:work.id,workspaceRevision:work.revision,historyToken:{eventCount:1,headEventId:work.events[0].id},state:{get sequence(){throw Error('Irrelevant DNA accessed');}},sourceLinked:false});assert.equal(detached.context,null);
 assert.throws(()=>verifyOptimizationInvocation(work,{...detached,headEventId:'forged'},query),error=>error.status===409);
});
test('invocation identity ignores only server verification, preserves source/map/history and does not coerce revisions',()=>{
 const {work}=fixture(),original=capture(work),verified=verifyOptimizationInvocation(work,original,query);assert.equal(sameOptimizationInvocation(original,verified),true);assert.equal(sameOptimizationInvocation(verified,original),true);
 for(const patch of [{workspaceRevision:String(original.workspaceRevision)},{eventCount:2},{headEventId:'other'},{context:{...original.context,chrom:'other'}},{context:{...original.context,sequenceRevision:{...original.context.sequenceRevision,id:'other'}}}])assert.equal(sameOptimizationInvocation(original,{...verified,...patch}),false);
 assert.equal(sameOptimizationInvocation(original,capture(work,false)),false);assert.equal(sameOptimizationInvocation(null,null),false);
 assert.equal(sameOptimizationInvocation(original,{...verified,additionalSourceClaim:'new'}),false);
});
test('historical cache is bounded by retained contexts rather than validity; replaced history cannot reuse old context',()=>{
 const {work,add}=fixture(),first=capture(work),captures=[first];for(let i=0;i<40;i++){add('load',{genome:'custom',chrom:`source-${i}`,start:0,sequence:'GAATTC',source:'SIMULATED',tracks:[]});captures.push(capture(work));}add('load',{genome:'custom',chrom:'final',start:0,sequence:'ACGT',source:'SIMULATED',tracks:[]});for(const invocation of captures)assert.equal(verifyOptimizationInvocation(work,invocation,query).context.chrom,invocation.context.chrom);assert.equal(verifyOptimizationInvocation(work,first,query).context.chrom,'source-A');work.events=work.events.map(event=>structuredClone(event));work.events[0].payload.chrom='replaced';assert.throws(()=>verifyOptimizationInvocation(work,first,query),error=>error.status===409);
});
