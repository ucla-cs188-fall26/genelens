import test from 'node:test';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import assert from 'node:assert/strict';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';
import {makeSketchPreparation,makeSketchSubmission,sketchPayloadDigest} from '../shared/sketch-preparation-draft.js';
import {createSketchPreparationRecovery} from '../src/sketch-preparation-recovery.js';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useWorkspaceField,readWorkspaceToolField,readWorkspaceToolDraftStatus} from '../src/use-workspace-field.js';
import {createNeverIssuedFailure,markOperationJournalAttempt,markOperationDispatch} from '../shared/never-issued-operation.js';

const identity={workspaceId:'A',userId:'u'},kind='numeric-points',capability={readOnly:false,isLive:true};
const draft=(generation=0)=>({draftId:'draft',generation,text:'-1, 0; 1, 0',baseline:{genome:'custom',chrom:'local',start:100,sequenceRevisionId:'r1',sourceVersion:null,range:{start:2,end:4},strand:'+',shape:'pen',color:'#123456'}});
const metadata=(operationId='op',generation=0)=>({operationId,draftId:'draft',generation,payloadDigest:'a'.repeat(64)});
function fixture(selectedKind=kind){
 const map=new Map(),storage={getItem:key=>map.get(key)??null,setItem(key,value){if(this.fail)throw Error('SIMULATED quota');map.set(key,value);}},owner=JSON.stringify([identity.userId,identity.workspaceId]),store=createWorkspaceFieldStore({storage:()=>storage}),entry=store.acquire(owner,'sketch-preparation:'+selectedKind,'input',null);let current=true;
 const input={identity,kind:selectedKind,read:()=>store.value(entry),update:next=>store.set(entry,next),readStorageStatus:()=>store.status(owner),isCurrent:()=>current};const adapter=createSketchPreparationRecovery(input);
 return {map,storage,store,entry,adapter,input,retire:()=>{current=false;},record:()=>store.value(entry),seed:()=>store.set(entry,makeSketchPreparation(identity,kind,draft()))};
}
const ack=(id='op')=>({workspaceId:'A',event:{id,type:'annotation',userId:'u',payload:{kind:'locus-sketch',anchor:{kind:'interval',start:2,end:4}}}});
test('actual canonical field store survives adapter/tool remount and isolates owner fields without another store',()=>{
 const f=fixture();f.adapter.setDraft(draft(),capability);const remount=createSketchPreparationRecovery(f.input);assert.deepEqual(remount.read().record.draft,draft());assert.equal(f.map.size,1);
 const foreign=createSketchPreparationRecovery({...f.input,identity:{workspaceId:'A',userId:'other'}});assert.equal(foreign.read().status,'unknown');assert.equal(foreign.setDraft(draft(),capability).status,'blocked');assert.deepEqual(f.record().draft,draft());
});
test('claim is atomic for the same logical input but genuinely new input can issue while earlier metadata remains',()=>{
 const f=fixture();f.seed();assert.equal(f.adapter.claimSubmission(metadata(),capability).canIssue,true);assert.equal(f.adapter.claimSubmission(metadata('duplicate'),capability).canIssue,false);f.adapter.setDraft(draft(1),capability);assert.equal(f.adapter.claimSubmission(metadata('new',1),capability).canIssue,true);assert.deepEqual(f.record().submissions.map(item=>item.operationId),['op','new']);assert.equal(f.record().draft.generation,1);
});
test('pre-issue quota failure permits no issue and rolls back only its exact fresh metadata, retaining draft and memory-only status',()=>{
 const f=fixture();f.seed();f.storage.fail=true;const result=f.adapter.claimSubmission(metadata(),capability);assert.equal(result.canIssue,false);assert.equal(result.status,'storage-unavailable');assert.deepEqual(f.record().draft,draft());assert.deepEqual(f.record().submissions,[]);assert.equal(f.store.status(JSON.stringify(['u','A'])).state,'memory-only');f.storage.fail=false;assert.equal(f.adapter.claimSubmission(metadata('retry'),capability).canIssue,true);
});
test('post-claim action rejection and both-missing reload remain unconfirmed, never fresh submission authority',()=>{
 const f=fixture();f.seed();f.adapter.claimSubmission(metadata(),capability);f.adapter.observeFailure('op',Error('ACK lost'));assert.equal(f.record().submissions.length,1);const remount=createSketchPreparationRecovery(f.input);remount.reconcile({workspaceId:'A',events:[],journalEntries:[]});assert.equal(f.record().submissions.length,1);assert.equal(remount.claimSubmission(metadata('fresh'),capability).canIssue,false);
});
test('strict ACK proof requires canonical workspace, exact event ID/type/actor and numeric sketch kind',()=>{
 for(const invalid of [{...ack(),workspaceId:'B'},{...ack(),event:{...ack().event,id:'wrong'}},{...ack(),event:{...ack().event,type:'freeformAnnotation'}},{...ack(),event:{...ack().event,userId:'other'}},{...ack(),event:{...ack().event,payload:{kind:'pin'}}}]){const f=fixture();f.seed();f.adapter.claimSubmission(metadata(),capability);f.adapter.observeAck(invalid);assert.equal(f.record().submissions.length,1);assert.deepEqual(f.record().draft,draft());}
 const f=fixture();f.seed();f.adapter.claimSubmission(metadata(),capability);f.adapter.observeAck(ack());assert.equal(f.record().submissions.length,0);assert.equal(f.record().draft,null);
});
test('late ACK clears only original unchanged draft and its own reference, preserving newer input and other pending identities',()=>{
 const f=fixture();f.seed();f.adapter.claimSubmission(metadata(),capability);f.adapter.setDraft(draft(1),capability);f.adapter.claimSubmission(metadata('new',1),capability);f.adapter.observeAck(ack());assert.deepEqual(f.record().draft,draft(1));assert.deepEqual(f.record().submissions.map(item=>item.operationId),['new']);f.adapter.observeFailure('op',Error('late failure'));assert.deepEqual(f.record().draft,draft(1));
});
test('readOnly/replay/stale owner and unknown records cannot rebind, discard or submit',()=>{
 for(const blocked of [{readOnly:true,isLive:true},{readOnly:false,isLive:false}]){const f=fixture();f.seed();const before=structuredClone(f.record());f.adapter.setDraft(draft(1),blocked);f.adapter.rebindDraft({...draft().baseline,range:{start:3,end:5}},blocked);f.adapter.discardDraft(blocked);assert.equal(f.adapter.claimSubmission(metadata(),blocked).canIssue,false);assert.deepEqual(f.record(),before);}
 const f=fixture();f.seed();f.retire();assert.equal(f.adapter.claimSubmission(metadata(),capability).canIssue,false);f.adapter.setDraft(draft(1),capability);assert.deepEqual(f.record().draft,draft());
 const g=fixture(),unknown={schema:'unknown',retained:'original'};g.store.set(g.entry,unknown);g.adapter.setDraft(draft(),capability);assert.equal(g.record(),unknown);assert.equal(g.adapter.claimSubmission(metadata(),capability).canIssue,false);
});
test('claim cap refuses without evicting unresolved metadata and local discard never removes issued references',()=>{
 const f=fixture(),claims=Array.from({length:200},(_,index)=>makeSketchSubmission(identity,kind,metadata('held'+index,index)));f.store.set(f.entry,makeSketchPreparation(identity,kind,draft(201),claims));assert.equal(f.adapter.claimSubmission(metadata('overflow',201),capability).canIssue,false);assert.equal(f.record().submissions.length,200);f.adapter.discardDraft(capability);assert.equal(f.record().draft,null);assert.deepEqual(f.record().submissions,claims);
});
test('pre-issue persistence rollback preserves reentrant newer preparation and unrelated claim references',()=>{
 const f=fixture();f.seed();const other=makeSketchSubmission(identity,kind,metadata('independent',1));let once=true;const adapter=createSketchPreparationRecovery({...f.input,readStorageStatus(){if(once){once=false;const record=f.record();f.store.set(f.entry,makeSketchPreparation(identity,kind,draft(2),[...record.submissions,other]));}return {state:'memory-only',message:'SIMULATED failed marker persistence'};}});
 assert.equal(adapter.claimSubmission(metadata(),capability).canIssue,false);assert.deepEqual(f.record().draft,draft(2));assert.deepEqual(f.record().submissions,[other]);
});
test('journal reconciliation is strictly scoped and keeps queued/conflict/rejected references without a retry authority',()=>{
 for(const status of ['queued','conflict','rejected']){const f=fixture(),payload={kind:'locus-sketch',start:2,end:4};f.seed();f.adapter.claimSubmission({...metadata(),payloadDigest:sketchPayloadDigest(payload)},capability);f.adapter.reconcile({workspaceId:'A',events:[],journalEntries:[{status,request:{id:'op',workspaceId:'A',userId:'u',type:'annotation',revision:1,payload}}]});assert.equal(f.record().submissions[0].status,status);assert.equal(f.adapter.claimSubmission(metadata('fresh'),capability).canIssue,false);}
 const f=fixture();f.seed();f.adapter.claimSubmission(metadata(),capability);f.adapter.reconcile({workspaceId:'B',events:[ack().event],journalEntries:[]});assert.equal(f.record().submissions.length,1);assert.equal(f.adapter.reconcile({workspaceId:'A',events:[],journalEntries:{malformed:true}}),false);assert.equal(f.record().submissions.length,1);
});
test('explicit unknown-local discard requires exact current data and never claims issued requests cancelled',()=>{
 const f=fixture(),unknown={schema:'future',original:'retained'};f.store.set(f.entry,unknown);assert.equal(f.adapter.discardUnknown({schema:'other'},capability).status,'blocked');assert.equal(f.record(),unknown);assert.equal(f.adapter.discardUnknown(unknown,{readOnly:true,isLive:true}).status,'blocked');const result=f.adapter.discardUnknown(unknown,capability);assert.equal(result.status,'discarded');assert.match(result.message,/not cancelled or removed/);assert.equal(f.record(),null);
});
test('no-op acknowledgement and reconcile do not persist or notify, and valid late ACK may reconcile captured owner after unmount',()=>{
 const f=fixture();f.seed();let notifications=0;const unsubscribe=f.store.subscribe(f.entry,()=>notifications++);f.adapter.reconcile({workspaceId:'A',events:[],journalEntries:[]});f.adapter.observeAck(ack('not-submitted'));assert.equal(notifications,0);f.adapter.claimSubmission(metadata(),capability);f.retire();f.adapter.observeAck(ack());assert.equal(f.record().draft,null);assert.equal(f.record().submissions.length,0);unsubscribe();
});
async function mountedFields(run){
 const actorScope=createVerifiedToolActor("mounted-user");

 const priorStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),priorAct=Object.getOwnPropertyDescriptor(globalThis,'IS_REACT_ACT_ENVIRONMENT'),map=new Map(),storage={getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value)},mountedIdentity={workspaceId:crypto.randomUUID(),userId:'mounted-user'},owner=JSON.stringify([mountedIdentity.userId,mountedIdentity.workspaceId]),panel='sketch-preparation:'+kind,canvas={width:20,height:20};let root;const surfaces={};
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});Object.defineProperty(globalThis,'IS_REACT_ACT_ENVIRONMENT',{configurable:true,value:true});
 function Surface({name}){const [value,update]=useWorkspaceField(owner,panel,'input',null);surfaces[name]={value,adapter:createSketchPreparationRecovery({identity:mountedIdentity,kind,read:()=>readWorkspaceToolField(owner,panel,'input',null),update,readStorageStatus:()=>readWorkspaceToolDraftStatus(owner),isCurrent:()=>true})};return null;}
 try{root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(React.Fragment,null,React.createElement(Surface,{name:'one'}),React.createElement(Surface,{name:'two'}))));await run({surfaces,identity:mountedIdentity,owner,panel,map});}
 finally{try{if(root)await act(async()=>root.unmount());}finally{actorScope.retire();if(priorStorage)Object.defineProperty(globalThis,'localStorage',priorStorage);else delete globalThis.localStorage;if(priorAct)Object.defineProperty(globalThis,'IS_REACT_ACT_ENVIRONMENT',priorAct);else delete globalThis.IS_REACT_ACT_ENVIRONMENT;}}
}
test('actual mounted canonical field supports same-event input then Create without a second click',{timeout:30000},()=>mountedFields(async f=>{
 let result;await act(async()=>{const surface=f.surfaces.one;surface.adapter.setDraft(draft(),capability);result=surface.adapter.claimSubmission(metadata(),capability);});assert.equal(result.canIssue,true);assert.equal(f.surfaces.one.value.submissions[0].operationId,'op');assert.equal(f.surfaces.two.value.submissions.length,1);assert.equal(f.map.size,1);
}));
test('two actual mounted field views preserve newer input and exclude duplicate same-turn claims from stale render snapshots',{timeout:30000},()=>mountedFields(async f=>{
 const first=f.surfaces.one.adapter,second=f.surfaces.two.adapter;let accepted,rejected,newer;await act(async()=>{first.setDraft(draft(),capability);accepted=first.claimSubmission(metadata(),capability);rejected=second.claimSubmission(metadata('duplicate'),capability);second.setDraft(draft(1),capability);newer=second.claimSubmission(metadata('new',1),capability);});assert.equal(accepted.canIssue,true);assert.equal(rejected.canIssue,false);assert.equal(newer.canIssue,true);assert.equal(f.surfaces.one.value.draft.generation,1);assert.deepEqual(f.surfaces.two.value.submissions.map(item=>item.operationId),['op','new']);await act(async()=>first.observeAck({workspaceId:f.identity.workspaceId,event:{...ack().event,userId:f.identity.userId}}));assert.equal(f.surfaces.one.value.draft.generation,1);assert.deepEqual(f.surfaces.two.value.submissions.map(item=>item.operationId),['new']);
}));
test('reconcile indexes history once per call, skips empty claims and retains ambiguous duplicate ACKs',()=>{
 const f=fixture();f.seed();let reads=0;const events=Array.from({length:1000},(_,index)=>({get id(){reads++;return 'other-'+index;}}));f.adapter.reconcile({workspaceId:'A',events,journalEntries:[]});assert.equal(reads,0,'No unresolved claims must not scan history');
 const claims=Array.from({length:200},(_,index)=>makeSketchSubmission(identity,kind,metadata('held'+index,index)));f.store.set(f.entry,makeSketchPreparation(identity,kind,draft(201),claims));f.adapter.reconcile({workspaceId:'A',events,journalEntries:[]});assert.equal(reads,1000,'Unrelated history IDs read once, not per claim or functional pass');assert.equal(f.record().submissions.length,200);
 const g=fixture();g.seed();g.adapter.claimSubmission(metadata(),capability);g.adapter.reconcile({workspaceId:'A',events:[ack().event,structuredClone(ack().event)],journalEntries:[]});assert.equal(g.record().submissions.length,1);assert.deepEqual(g.record().draft,draft());
});
test('pre-issue viewport stroke storage failure retains every original point in memory for explicit copy/recovery',()=>{
 const f=fixture('viewport-note'),stroke={draftId:'stroke',generation:0,variant:'stroke',points:[[.1,.2],[.3,.4],[.5,.6]],anchor:{genome:'custom',chrom:'local',sceneLevel:'sequence',center:105,span:72},color:'#123456'},adapter=f.adapter;adapter.setDraft(stroke,capability);f.storage.fail=true;const result=adapter.claimSubmission({operationId:'stroke-op',draftId:'stroke',generation:0,payloadDigest:'b'.repeat(64)},capability);assert.equal(result.canIssue,false);assert.equal(result.status,'storage-unavailable');assert.deepEqual(f.record().draft,stroke);assert.deepEqual(f.record().submissions,[]);
});
test('captured stroke retention may flush original geometry after owner retirement but cannot acquire submission authority',()=>{
 const f=fixture('viewport-note'),stroke={draftId:'stroke',generation:0,variant:'stroke',points:[[.1,.2]],anchor:{genome:'custom',chrom:'local',sceneLevel:'sequence',center:105,span:72},color:'#123456'},seed=f.adapter.seedCapturedDraft(stroke,capability);assert.equal(seed.status,'seeded');assert.equal(f.adapter.claimSubmission({operationId:'partial',draftId:'stroke',generation:0,payloadDigest:'a'.repeat(64)},capability).canIssue,false);f.retire();const points=[[.1,.2],[.3,.4],[.5,.6]];assert.equal(f.adapter.retainCapturedDraft(seed.grant,points).status,'retained');assert.deepEqual(f.record().draft.points,points);assert.deepEqual(f.record().draft.anchor,stroke.anchor);assert.equal(f.adapter.retainCapturedDraft(seed.grant,[[0,0],[1,1]]).status,'blocked');assert.equal(f.adapter.claimSubmission({operationId:'stale',draftId:'stroke',generation:0,payloadDigest:'a'.repeat(64)},capability).canIssue,false);assert.equal(f.record().submissions.length,0);
});
test('stroke grant cannot overwrite another preparation or issued geometry; genuinely new stroke remains possible',()=>{
 const stroke={draftId:'stroke',generation:0,variant:'stroke',points:[[.1,.2],[.3,.4]],anchor:{genome:'custom',chrom:'local',sceneLevel:'sequence',center:105,span:72},color:'#123456'};
 const f=fixture('viewport-note'),seed=f.adapter.seedCapturedDraft(stroke,capability);f.adapter.setDraft({...stroke,generation:1},capability);assert.equal(f.adapter.retainCapturedDraft(seed.grant,[[0,0],[1,1]]).status,'blocked');assert.equal(f.record().draft.generation,1);
 const g=fixture('viewport-note'),issuedSeed=g.adapter.seedCapturedDraft(stroke,capability);assert.equal(g.adapter.claimSubmission({operationId:'issued',draftId:'stroke',generation:0,payloadDigest:'a'.repeat(64)},capability).canIssue,true);assert.equal(g.adapter.retainCapturedDraft(issuedSeed.grant,[[0,0],[1,1]]).status,'blocked');assert.deepEqual(g.record().draft.points,stroke.points);const next=g.adapter.seedCapturedDraft({...stroke,draftId:'new-stroke'},capability);assert.equal(next.status,'seeded');assert.equal(g.record().draft.draftId,'new-stroke');assert.equal(g.record().submissions[0].operationId,'issued');assert.equal(g.adapter.retainCapturedDraft({},[[0,0],[1,1]]).status,'blocked');
});
test('ordinary single-point release may discard only its exact unissued seed while interrupted partial strokes remain retainable',()=>{
 const stroke={draftId:'stroke',generation:0,variant:'stroke',points:[[.1,.2]],anchor:{genome:'custom',chrom:'local',sceneLevel:'sequence',center:105,span:72},color:'#123456'},f=fixture('viewport-note'),seed=f.adapter.seedCapturedDraft(stroke,capability);assert.equal(f.adapter.discardCapturedDraft(seed.grant).status,'discarded');assert.equal(f.record().draft,null);
 const g=fixture('viewport-note'),old=g.adapter.seedCapturedDraft(stroke,capability);g.adapter.setDraft({...stroke,generation:1},capability);assert.equal(g.adapter.discardCapturedDraft(old.grant).status,'blocked');assert.equal(g.record().draft.generation,1);
 const h=fixture('viewport-note'),partial=h.adapter.seedCapturedDraft(stroke,capability);h.retire();assert.equal(h.adapter.retainCapturedDraft(partial.grant,stroke.points).status,'retained');assert.deepEqual(h.record().draft.points,stroke.points);
});
test('identical current preparation is successful without notification and still permits its first deliberate claim',()=>{
 const f=fixture();f.seed();let notifications=0;const unsubscribe=f.store.subscribe(f.entry,()=>notifications++);const result=f.adapter.setDraft(draft(),capability);assert.equal(result.status,'unchanged');assert.equal(notifications,0);assert.equal(f.adapter.claimSubmission(metadata(),capability).canIssue,true);assert.equal(f.record().submissions.length,1);unsubscribe();
});
test('fresh persisted claim returns only an ephemeral ticket and exact private never-issued proof releases it without clearing preparation',()=>{
 const f=fixture();f.seed();const claim=f.adapter.claimSubmission(metadata(),capability);assert.equal(typeof claim.issueTicket,'object');assert.equal(JSON.stringify(f.record()).includes('issueTicket'),false);const operation={operationId:'op',userId:'u',workspaceId:'A',type:'annotation'},failure=createNeverIssuedFailure('Changed before callback',{ticket:claim.issueTicket,identity:operation,readJournalEntries:()=>[]});f.retire();f.adapter.observeFailure('op',failure);assert.deepEqual(f.record().draft,draft());assert.equal(f.record().submissions.length,0);
});
test('API-like booleans, reloaded markers and post-journal or post-dispatch failures never grant fresh submission authority',()=>{
 for(const phase of ['api-boolean','reload','journal-attempt','dispatch','retained-original']){const f=fixture();f.seed();const claim=f.adapter.claimSubmission(metadata(),capability),operation={operationId:'op',userId:'u',workspaceId:'A',type:'annotation'};if(phase==='journal-attempt')markOperationJournalAttempt(claim.issueTicket,operation);if(phase==='dispatch')markOperationDispatch(claim.issueTicket,operation);const failure=phase==='api-boolean'?Object.assign(Error('Remote rejection'),{neverIssued:true,sketchNotSubmitted:true}):createNeverIssuedFailure('Not confirmed',{ticket:phase==='reload'?{}:claim.issueTicket,identity:operation,readJournalEntries:()=>phase==='retained-original'?[{request:{id:'op',workspaceId:'A'}}]:[]});f.adapter.observeFailure('op',failure);assert.equal(f.record().submissions.length,1,phase);assert.equal(f.adapter.claimSubmission(metadata('fresh'),capability).canIssue,false,phase);}
});
test('private never-issued proof cannot clear another operation or a different actor/type/workspace claim',()=>{
 const f=fixture();f.seed();const claim=f.adapter.claimSubmission(metadata(),capability);for(const change of [{operationId:'other'},{userId:'other'},{workspaceId:'B'},{type:'freeformAnnotation'}]){const failure=createNeverIssuedFailure('Wrong proof',{ticket:claim.issueTicket,identity:{operationId:'op',userId:'u',workspaceId:'A',type:'annotation',...change},readJournalEntries:()=>[]});f.adapter.observeFailure('op',failure);assert.equal(f.record().submissions.length,1);}
});
