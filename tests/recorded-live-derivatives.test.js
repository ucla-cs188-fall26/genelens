import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../src/api.js';
import {initialState,applyAction} from '../shared/model.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
import {motifNavigationTargets} from '../shared/result-navigation.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {createWorkspacePublicationOwner,workspacePublicationScope} from '../src/owned-workspace-publication.js';
import {prepareOwnedSavedRunSession,readOwnedRecordedSessionRun} from '../src/owned-recorded-run-session.js';
import {prepareOwnedRecordedRunDerivatives,prepareOwnedRecordedRunExport} from '../src/owned-recorded-run-derivatives.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
async function fixture(run,{research=false,codon=false,privateState=false}={}){
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:{id:'A'}},loadRef={current:0},owner=createWorkspacePublicationOwner({actorId:'u',sessionToken:{},authRef,statusRef,workRef,loadRef,governor,policy:policy.evidence,priority:'foreground',schedule:()=>Promise.resolve()}),scope=workspacePublicationScope(owner),previous=globalThis.fetch;let cap,session;
 try{
  const initial=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'fixture',start:100,sequence:'AACCGGTT',tracks:[]}}),result=codon?{sequence:'ATGGCC',unknown:{full:['a','b']}}:research?{fluxes:{R:-2},unknown:{full:['a','b']}}:{pattern:'CC',hits:Array.from({length:25},()=>({start:2,end:4,strand:'+',sequence:'CC',unknown:{preserved:true}})),unknown:{full:['a','b']}},manifest=finishAnalysisRun(await createAnalysisRun({module:codon?'codon':research?'metabolic':'motif',scope:research?'scenario':undefined,input:{sequence:initial.sequence,pattern:'CC',extra:'\u0001\ud83d\ude00'},state:initial,workspaceId:'A'}),'completed',{output:result}),event={id:'record',type:research?'research':'analysis',revision:1,userId:'u',payload:{kind:codon?'codon':research?'metabolic':'motif',input:manifest.inputs,manifest,result}},raw={id:'A',owner:'u',members:['u'],roles:{u:'owner'},revision:1,initial,state:applyAction(initial,event),events:[event]};
  globalThis.fetch=async(...args)=>{if(String(args[0]).startsWith('blob:'))return previous(...args);const text=JSON.stringify(raw);return new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});};cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>true});let work=await api('/workspaces/A',undefined,{workspacePublication:cap}),adopt=owner.prepareAccept(work);workRef.current=work;assert.equal(adopt.commit(),true);owner.finishRead(cap);cap=null;
  session=await prepareOwnedSavedRunSession(work.state[research?'researchRuns':'analyses'][0],work,{scope,owner:{},isCurrent:()=>true});session.completePublication();
  if(privateState){const request={revision:1,format:'bed',text:'fixture\t1\t2'},next={...raw,revision:2,events:[...raw.events,{id:'import',revision:2,type:'batch',userId:'u',payload:{actions:[]}}]};cap=await owner.beginDocumentTrackImport({sourceId:'A',revision:1,source:work,request,isCurrent:()=>true,canPublish:()=>false});globalThis.fetch=async()=>{const text=JSON.stringify({workspace:next});return new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});};const ack=await api('/workspaces/A/import-tracks',request,{workspacePublication:cap}),accept=owner.prepareCanonicalAccept(ack.workspace);workRef.current=ack.workspace;assert.equal(accept.commit(),true);owner.finishRead(cap);cap=null;work=ack.workspace;}
  await run({scope,owner,governor,authRef,workRef,work,session,value:session.value});
 }finally{if(cap)owner.finishRead(cap);session?.release();owner.retire();governor.dispose();globalThis.fetch=previous;assert.deepEqual(governor.diagnostics().used,zero);}
}

const liveModule=()=>import('../src/owned-recorded-live-derivatives.js');
test('live derivatives use exact original canonical state and preserve all duplicate motif outputs',()=>fixture(async f=>{
 const {prepareOwnedRecordedLiveDerivatives}=await liveModule();
 const {resultLayers}=await import('../shared/result-layers.js');
 const {prepareSequenceProposal}=await import('../shared/sequence-proposal.js');
 const before={...f.governor.diagnostics().used};
 const h=await prepareOwnedRecordedLiveDerivatives(f.value,f.work,{scope:f.scope,isCurrent:()=>true,schedule:()=>Promise.resolve(),workQuantum:1});
 try{assert.deepEqual(h.layers,resultLayers({manifest:f.value.manifest,result:f.value.result},f.work.state));assert.equal(h.layers[0].features.length,25);assert.deepEqual(h.proposal,prepareSequenceProposal(f.value.manifest,f.value.result,f.work.state));assert.equal(h.isCurrent(),true);assert.equal(Object.isFrozen(h.layers),true);}finally{h.release();}
 assert.equal(h.layers,null);assert.equal(h.proposal,null);assert.deepEqual(f.governor.diagnostics().used,before);
}));
test('copied live workspace or recorded DTO cannot supply source authority',()=>fixture(async f=>{
 const {prepareOwnedRecordedLiveDerivatives}=await liveModule();const before={...f.governor.diagnostics().used};
 for(const [row,work] of [[{...f.value},f.work],[f.value,{...f.work}]])await assert.rejects(prepareOwnedRecordedLiveDerivatives(row,work,{scope:f.scope,isCurrent:()=>true}),{name:'UnpreparableInputError'});
 assert.deepEqual(f.governor.diagnostics().used,before);
}));
test('caller true cannot preserve live geometry across exact head replacement and ABA',()=>fixture(async f=>{
 const {prepareOwnedRecordedLiveDerivatives}=await liveModule();let turns=0;
 await assert.rejects(prepareOwnedRecordedLiveDerivatives(f.value,f.work,{scope:f.scope,isCurrent:()=>true,workQuantum:1,schedule:()=>{if(++turns===1)f.workRef.current={...f.work};return Promise.resolve();}}),{name:'AbortError'});
 f.workRef.current=f.work;await assert.rejects(prepareOwnedRecordedLiveDerivatives(f.value,f.work,{scope:f.scope,isCurrent:()=>true}),{name:'UnpreparableInputError'});
}));

test('actual codon proposal matches original live applicability, difference, and validation bytes',()=>fixture(async f=>{
 const {prepareOwnedRecordedLiveDerivatives}=await liveModule(),{prepareSequenceProposal}=await import('../shared/sequence-proposal.js');
 const h=await prepareOwnedRecordedLiveDerivatives(f.value,f.work,{scope:f.scope,isCurrent:()=>true,schedule:()=>Promise.resolve()});try{assert.deepEqual(h.proposal,prepareSequenceProposal(f.value.manifest,f.value.result,f.work.state));assert.ok(h.proposal);assert.equal(h.proposal.candidate,'ATGGCC');assert.equal(Object.isFrozen(h.proposal),true);}finally{h.release();}
},{codon:true}));
test('retired live consumer keeps physical source and derivative backing until actual release ACK',()=>fixture(async f=>{
 const {prepareOwnedRecordedLiveDerivatives}=await liveModule(),h=await prepareOwnedRecordedLiveDerivatives(f.value,f.work,{scope:f.scope,isCurrent:()=>true,schedule:()=>Promise.resolve()});
 f.authRef.current={phase:'guest',userId:null};assert.equal(h.isCurrent(),false);f.session.release();f.owner.retire();f.governor.dispose();assert.ok(f.governor.diagnostics().used.retainedBytes>0);assert.equal(h.layers[0].features.length,25);h.release();h.release();assert.equal(h.layers,null);assert.deepEqual(f.governor.diagnostics().used,zero);
}));
test('both original source holds are captured before queued grant and cancel without leaked backing',()=>fixture(async f=>{
 const {prepareOwnedRecordedLiveDerivatives}=await liveModule();const capacity=f.scope.ledger.diagnostics().capacity,used=f.scope.ledger.diagnostics().used;
 const blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{readers:0,transientBytes:capacity.transientBytes-used.transientBytes,retainedBytes:0,rowSlots:0,keySlots:0}});await blocker.ready;
 const controller=new AbortController(),pending=prepareOwnedRecordedLiveDerivatives(f.value,f.work,{scope:f.scope,isCurrent:()=>true,signal:controller.signal,schedule:()=>Promise.resolve()});pending.catch(()=>{});
 assert.ok(f.scope.ledger.diagnostics().waiting>=2,'both source wrappers must already be queued');f.session.release();f.owner.retire();f.governor.dispose();assert.ok(f.governor.diagnostics().used.retainedBytes>0);controller.abort();await assert.rejects(pending,{name:'AbortError'});blocker.release();blocker.finish();assert.deepEqual(f.governor.diagnostics().used,zero);
}));

test('actual private canonical working body remains explicitly source-unqualified',()=>fixture(async f=>{
 const {prepareOwnedRecordedLiveDerivatives}=await liveModule(),{readOwnedWorkspacePublication}=await import('../src/owned-workspace-publication.js');assert.equal(readOwnedWorkspacePublication(f.work,f.scope),null);
 const h=await prepareOwnedRecordedLiveDerivatives(f.value,f.work,{scope:f.scope,isCurrent:()=>true,schedule:()=>Promise.resolve()});try{assert.equal(h.sourceQualified,false);assert.equal(h.origin,'PRIVATE-CANONICAL-WORKING-STATE');assert.equal(h.layers[0].features.length,25);}finally{h.release();}
},{privateState:true}));
test('scenario source-null keeps original nonspatial/proposal behavior without synthetic geometry',()=>fixture(async f=>{
 const {prepareOwnedRecordedLiveDerivatives}=await liveModule(),{prepareSequenceProposal}=await import('../shared/sequence-proposal.js');assert.equal(f.value.manifest.source,null);
 const h=await prepareOwnedRecordedLiveDerivatives(f.value,f.work,{scope:f.scope,isCurrent:()=>true,schedule:()=>Promise.resolve()});try{assert.deepEqual(h.layers,[]);assert.deepEqual(h.proposal,prepareSequenceProposal(f.value.manifest,f.value.result,f.work.state));}finally{h.release();}
},{research:true}));
