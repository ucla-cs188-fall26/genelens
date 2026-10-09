import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';
import {installLocalFeedbackProbe} from '../e2e/helpers/local-feedback-probe.js';

test('transient null prior result cannot replace explicit authoritative pre-edit identity',()=>{
 const listeners=new Map();let mutation,observed=null,clock=0;
 const window=new EventTarget();window.fetch=async()=>({status:200});window.Worker=class{postMessage(){}addEventListener(){}};
 window.addEventListener('biolens:local-analysis-snapshot',event=>{event.detail.snapshot=observed;});
 const document={visibilityState:'visible',addEventListener:(name,callback)=>listeners.set(name,callback),querySelector:selector=>selector.includes('[role=status]')?{textContent:'ready'}:null};
 vm.runInNewContext(`(${installLocalFeedbackProbe.toString()})()`,{window,document,CustomEvent,performance:{now:()=>++clock},MutationObserver:class{constructor(callback){mutation=callback;}observe(){}},requestAnimationFrame:()=>{},queueMicrotask:callback=>callback()});
 const b=window.localFeedbackBench,options={id:'one',layout:'Studio',kind:'edit',eventName:'keydown',selector:'textarea',expectedSequence:'T',expectedProfileIds:['model'],expectedModelWindows:1};
 assert.throws(()=>b.arm(options),/authoritative pre-edit/);assert.equal(b.active,null);
 b.arm({...options,priorRevision:'original'});assert.equal(b.active.priorRevision,'original');assert.equal(b.active.observedPriorRevision,null);
 observed={status:'ready',owner:'perf-work',genome:'custom',chrom:'synthetic-benchmark',start:0,domain:'project',sourceVersion:null,sourceVersionAvailable:true,sequenceMatchesExpected:true,revision:'original',motifs:{status:'ready',complete:true,skipped:0,windows:1,evaluated:1,profileIds:['model']}};
 listeners.get('keydown')({target:{closest:()=>true},timeStamp:clock,isTrusted:true});assert.equal(b.active.identityMatched,false);assert.equal(b.active.feedbackMs,null);
 observed={...observed,revision:'new-opaque'};mutation();assert.equal(b.active.identityMatched,true);assert.equal(b.active.identity.revision,'new-opaque');assert.equal(b.active.priorRevision,'original');assert.equal(b.active.observedPriorRevision,null);
});
