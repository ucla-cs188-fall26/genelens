import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {advanceEvidenceDependencySourceReceipt as advance,evidenceDependencyCanonicalKey as key} from '../shared/evidence-dependency-source-receipt.js';
const source=id=>({id,source:'UCSC',assembly:'hg38',catalogId:'catalog-'+id,sourceTrack:'provider-'+id,kind:'conservation',type:'bigWig',sourceVersion:'v1',schemaVersion:'schema1',sourceSample:'sample1',snapshotId:'snapshot1',features:[]});
function fixture(){const a=source('a'),b=source('b'),state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:20,sequence:'N'.repeat(20),source:'UCSC',tracks:[a,b]}});let work={id:'workspace',state,initial:state,revision:0,events:[]};const options={assembly:'hg38',catalog:[]};return {a,b,options,get work(){return work;},append(type,payload){const event={id:'event-'+(work.revision+1),type,payload};work={...work,state:applyAction(work.state,event),events:[...work.events,event],revision:work.revision+1};},replace:value=>{work=value;}};}

test('unrelated source and same-source label scale feature payload changes preserve exact A epoch and independent DNA epoch',()=>{
 const f=fixture(),first=advance(null,f.work,f.options),a=key(f.a,'hg38','workspace');assert.ok(first.epochs.has(a));f.append('overlay',{key:'b',enabled:false});f.append('view',{center:99});f.append('track',{...f.b,label:'New B',scaleLock:[-1,1],features:[{start:5,end:10}]});f.append('track',{...f.a,label:'New A',scaleLock:[-4,4],features:[{start:10,end:11}]});const next=advance(first,f.work,f.options);assert.ok(next);assert.equal(next.epochs.get(a),first.epochs.get(a));assert.equal(next.dnaEpoch,first.dnaEpoch);
});

test('source visibility and remove/readd ABA before React permanently change only the exact source epoch',()=>{
 for(const remove of [false,true]){const f=fixture(),first=advance(null,f.work,f.options),a=key(f.a,'hg38','workspace'),b=key(f.b,'hg38','workspace');if(remove){f.append('removeTrack',{id:'a'});f.append('track',f.a);}else{f.append('overlay',{key:'a',enabled:false});f.append('overlay',{key:'a',enabled:true});}const next=advance(first,f.work,f.options);assert.ok(next);assert.notEqual(next.epochs.get(a),first.epochs.get(a));assert.equal(next.epochs.get(b),first.epochs.get(b));assert.equal(next.dnaEpoch,first.dnaEpoch);}
});

test('every canonical provider and retrieval identity change followed by original A restores data but not old priority epoch',()=>{
 for(const patch of [{catalogId:'other'},{sourceTrack:'other'},{hubUrl:'https://other.test/hub'},{sourceSample:'sample2'},{snapshotId:'snapshot2'},{sourceVersion:'v2'},{schemaVersion:'schema2'},{aggregation:'sum'},{type:'bed'},{compatibility:{state:'available',renderer:'signal',adapter:'other'}}]){const f=fixture(),first=advance(null,f.work,f.options),a=key(f.a,'hg38','workspace');f.append('track',{...f.a,...patch});f.append('track',f.a);const next=advance(first,f.work,f.options);assert.ok(next);assert.notEqual(next.epochs.get(a),first.epochs.get(a));}
});

test('hard DNA edit ABA retires all source epochs independently from unchanged metadata',()=>{
 const f=fixture(),first=advance(null,f.work,f.options);f.append('edit',{start:0,end:1,sequence:'A'});f.append('edit',{start:0,end:1,sequence:'N'});const next=advance(first,f.work,f.options);assert.ok(next);assert.equal(f.work.state.sequence,f.work.initial.sequence);assert.notEqual(next.dnaEpoch,first.dnaEpoch);
});

test('malformed prefix rollback unexplained metadata or replay refuse rather than latest-source fallback',()=>{
 const f=fixture(),first=advance(null,f.work,f.options);f.append('view',{center:30});const valid=f.work;for(const changed of [{...valid,events:[]},{...valid,revision:-1},{...valid,events:[{...valid.events[0],id:''}]},{...valid,state:{...valid.state,trackIntents:[{...f.a,sourceTrack:'unrecorded'},f.b]}}])assert.equal(advance(first,changed,f.options),null);assert.equal(advance(first,valid,{...f.options,historyIndex:0}),null);
});

test('implicit gene catalogue needs a unique exact source and a new catalogue incarnation retires only implicit epochs',()=>{
 const f=fixture(),gene={id:'genes',source:'UCSC',assembly:'hg38',catalogId:'catalog-genes',sourceTrack:'ncbiRefSeqCurated',kind:'genes',compatibility:{state:'available',renderer:'gene'}},catalog=[gene],first=advance(null,f.work,{...f.options,catalog}),a=key(f.a,'hg38','workspace'),g=key(gene,'hg38','workspace');assert.ok(first.epochs.has(g));const next=advance(first,f.work,{...f.options,catalog:[gene]});assert.equal(next.epochs.get(a),first.epochs.get(a));assert.notEqual(next.epochs.get(g),first.epochs.get(g));const ambiguous=advance(first,f.work,{...f.options,catalog:[gene,{...gene}]});assert.equal(ambiguous.epochs.has(g),false);assert.equal(ambiguous.epochs.get(a),first.epochs.get(a));
});

test('metadata receipts never read feature arrays or full biological payloads',()=>{
 const f=fixture(),a={...f.a};Object.defineProperty(a,'features',{get(){throw Error('Metadata receipt read biological rows');}});const state={...f.work.state,tracks:[a,f.b],trackIntents:[a,f.b]};const work={...f.work,state,initial:state};assert.ok(advance(null,work,f.options));
});

import {freezeEvidenceDependencyCatalog} from '../shared/evidence-dependency-source-receipt.js';
test('frozen own primitive catalogue cache preserves source ABA and new snapshot retirement',()=>{const f=fixture(),gene={id:'genes',source:'UCSC',assembly:'hg38',catalogId:'genes',sourceTrack:'ncbiRefSeqCurated',kind:'genes',compatibility:{state:'available',renderer:'gene'}},catalog=freezeEvidenceDependencyCatalog([gene]),options={...f.options,catalog},first=advance(null,f.work,options),g=key(gene,'hg38','workspace');assert.ok(first.epochs.has(g));assert.equal(advance(first,f.work,options).epochs.get(g),first.epochs.get(g));f.append('overlay',{key:'a',enabled:false});f.append('overlay',{key:'a',enabled:true});const next=advance(first,f.work,options);assert.notEqual(next.epochs.get(key(f.a,'hg38','workspace')),first.epochs.get(key(f.a,'hg38','workspace')));assert.equal(next.epochs.get(g),first.epochs.get(g));const replacement=advance(next,f.work,{...options,catalog:freezeEvidenceDependencyCatalog([{...gene}])});assert.notEqual(replacement.epochs.get(g),next.epochs.get(g));});
test('mutable catalogue metadata and shallow-frozen nested compatibility are reread without cache',()=>{for(const shallow of [false,true]){const f=fixture(),compatibility={state:'available',renderer:'gene'},gene={id:'genes',source:'UCSC',assembly:'hg38',sourceTrack:'ncbiRefSeqCurated',kind:'genes',compatibility},catalog=[shallow?Object.freeze(gene):gene];if(shallow)Object.freeze(catalog);const options={...f.options,catalog},first=advance(null,f.work,options),g=key(gene,'hg38','workspace');assert.ok(first.epochs.has(g));compatibility.renderer='signal';const next=advance(first,f.work,options);assert.equal(next.epochs.has(g),false);assert.equal(next.epochs.get(key(f.a,'hg38','workspace')),first.epochs.get(key(f.a,'hg38','workspace')));}});
test('frozen accessor metadata is never admitted to immutable catalogue cache',()=>{const f=fixture();let renderer='gene';const compatibility=Object.freeze({state:'available',get renderer(){return renderer;}}),gene=Object.freeze({id:'genes',source:'UCSC',assembly:'hg38',sourceTrack:'ncbiRefSeqCurated',kind:'genes',compatibility}),catalog=Object.freeze([gene]),options={...f.options,catalog},first=advance(null,f.work,options);assert.ok(first.epochs.has(key(gene,'hg38','workspace')));renderer='signal';assert.equal(advance(first,f.work,options).epochs.has(key(gene,'hg38','workspace')),false);});

test('frozen nonobject compatibility keeps original explicit-source behavior',()=>{const f=fixture(),catalog=Object.freeze([Object.freeze({id:'invalid-optional',compatibility:'unknown'})]),options={...f.options,catalog},receipt=advance(null,f.work,options);assert.ok(receipt);assert.ok(receipt.epochs.has(key(f.a,'hg38','workspace')));assert.ok(advance(receipt,f.work,options));});
