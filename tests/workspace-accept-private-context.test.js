import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {createWorkspacePublicationController} from '../src/workspace-publication-controller.js';
import {createWorkspaceTransport} from '../src/workspace-transport.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0},response=value=>{const text=JSON.stringify(value);return new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});};
function raw(id='A',revision=0,events=[]){const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'fixture',start:100,sequence:'AACCGGTT',tracks:[]}});state.view={...state.view,native:{id,revision,whole:[null,'KEEP']}};return {id,owner:'u',members:['u','v'],roles:{u:'owner',v:'viewer'},revision,events,initial:state,state};}
async function fixture(run){
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:null},loadRef={current:0},controller=createWorkspacePublicationController({authRef,statusRef,workRef,loadRef,policy:policy.evidence,schedule:()=>Promise.resolve()});controller.bindGovernor(governor);
 const previousFetch=globalThis.fetch,previousStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null,setItem(){},removeItem(){}}});
 const ui={view:null,range:null,selected:null,localBrowse:null,unresolved:null},viewRef={current:null},refs={viewTimer:{current:null},gestureSamples:{current:[]},viewDirty:{current:false},navigationPreviewRef:{current:null}},nothing=()=>{};
 function transport(publicationOwner=controller){return createWorkspaceTransport({user:{id:authRef.current.userId},historyIndex:null,readCommittedHistory:()=>null,browsingReference:false,workRef,statusIdentity:statusRef,workingTargets:{current:new Map()},loadGeneration:loadRef,viewRef,...refs,submittedActions:{current:new Set()},queue:{current:[]},recoveryRetry:{current:new Map()},invalidateModalOwner:nothing,setRange:value=>ui.range=value,setSelected:value=>ui.selected=value,setLocalBrowse:value=>ui.localBrowse=value,setUnresolvedResume:value=>ui.unresolved=value,setWork:value=>ui.work=value,setView:value=>ui.view=value,setLocalDraft:nothing,setLensOpen:nothing,setRecoveryCount:nothing,setNavigationPreview:nothing,setFollowing:nothing,setStream:nothing,setPanel:nothing,setHover:nothing,setPropertiesOpen:nothing,setAdvancedEditing:nothing,setContextMenu:nothing,setInteractionMode:nothing,setPresentation:nothing,setPendingActions:nothing,setModal:nothing,fail:message=>{throw Error(message);},publicationOwner});}
 async function read(value){globalThis.fetch=async()=>response(value);return controller.read('/workspaces/'+value.id,{isCurrent:()=>true});}
 async function accept(value,options){const next=await read(value);transport().accept(next,options);assert.equal(workRef.current,next);assert.ok(controller.readNavigationSupport(next));return next;}
 const dirty=()=>{ui.range={start:2,end:4,privateA:['RANGE']};ui.selected={start:102,end:104,privateA:['SELECTED']};ui.unresolved={workspaceId:'A',privateA:['UNRESOLVED']};ui.localBrowse={workspaceId:'A',location:{genome:'custom',chrom:'private-A',start:0,end:5}};viewRef.current={...workRef.current.state.view,privateA:{whole:['PRIVATE',null]}};ui.view=viewRef.current;};
 try{await accept(raw());await run({ui,viewRef,refs,controller,governor,authRef,statusRef,workRef,loadRef,read,accept,transport,dirty});}
 finally{controller.retire();governor.dispose();globalThis.fetch=previousFetch;if(previousStorage)Object.defineProperty(globalThis,'localStorage',previousStorage);else delete globalThis.localStorage;assert.deepEqual(governor.diagnostics().used,zero);}
}
test('genuine native workspace switch resets inherited range and private target defaults',()=>fixture(async f=>{f.dirty();const next=await f.accept(raw('B'));assert.equal(f.viewRef.current,next.state.view);assert.deepEqual(f.ui.range,{start:0,end:1});assert.equal(f.ui.selected,null);assert.equal(f.ui.unresolved,null);}));
test('genuine same-work actor replacement resets native baseline even when preservePresentation was requested',()=>fixture(async f=>{f.dirty();f.authRef.current={phase:'verified',userId:'v'};f.statusRef.current={userId:'v'};const next=await f.accept(raw('A'),{preservePresentation:true});assert.equal(f.viewRef.current,next.state.view);assert.equal(f.ui.view.privateA,undefined);assert.deepEqual(f.ui.range,{start:0,end:1});assert.equal(f.ui.selected,null);assert.equal(f.ui.unresolved,null);assert.equal(f.ui.localBrowse,null);}));
test('genuine same-actor session replacement resets while ordinary same-owner native head preserves private pose',()=>fixture(async f=>{f.dirty();const previous=f.ui.view,range=f.ui.range,selected=f.ui.selected;await f.accept(raw('A',1,[{id:'note',type:'annotation',revision:1,userId:'u',payload:{}}]),{preservePresentation:true});assert.equal(f.ui.view,previous);assert.equal(f.ui.range,range);assert.equal(f.ui.selected,selected);f.authRef.current={phase:'verified',userId:'u'};const next=await f.accept(raw('A',1,[{id:'note',type:'annotation',revision:1,userId:'u',payload:{}}]),{preservePresentation:true});assert.equal(f.ui.view,next.state.view);assert.deepEqual(f.ui.range,{start:0,end:1});assert.equal(f.ui.selected,null);}));
test('genuine current-navigation body remains supported and is not mistaken for actor replacement',()=>fixture(async f=>{f.dirty();const previous=f.ui.view,range=f.ui.range;f.loadRef.current++;assert.ok(f.controller.readNavigationSupport(f.workRef.current));await f.accept(raw('A',1,[{id:'note',type:'annotation',revision:1,userId:'u',payload:{}}]),{preservePresentation:true});assert.equal(f.ui.view,previous);assert.equal(f.ui.range,range);}));
test('genuine PRIVATE working parent remains supported and ordinary native refresh does not reset it',()=>fixture(async f=>{const parent=f.workRef.current,request={revision:0,format:'bed',text:'fixture\t1\t2'},privateBody=raw('A',1,[{id:'import',type:'batch',revision:1,userId:'u',payload:{actions:[]}}]);globalThis.fetch=async()=>{f.workRef.current={...parent};return response({workspace:privateBody});};const ack=await f.controller.readDocumentTrackImport(parent,request,{isCurrent:()=>true}),token=f.controller.prepareCanonicalAccept(ack.workspace);assert.ok(token);f.workRef.current=ack.workspace;assert.equal(token.commit(),true);assert.equal(f.controller.readSupport(ack.workspace),null);assert.ok(f.controller.readNavigationSupport(ack.workspace));f.dirty();const view=f.ui.view,range=f.ui.range;await f.accept(raw('A',2,[...privateBody.events,{id:'note',type:'annotation',revision:2,userId:'u',payload:{}}]),{preservePresentation:true});assert.equal(f.ui.view,view);assert.equal(f.ui.range,range);}));
test('genuine prepared commit refused after actual session replacement supplies no same-ID reset authority',()=>fixture(async f=>{
 f.dirty();const view=f.ui.view,range=f.ui.range,selected=f.ui.selected,unresolved=f.ui.unresolved,browse=f.ui.localBrowse;
 f.authRef.current={phase:'verified',userId:'v'};f.statusRef.current={userId:'v'};
 const next=await f.read(raw('A'));
 let committed;
 // Delegate every authority operation to the original controller. Only schedule
 // an actual session replacement between its real preparation and real commit.
 const publication={...f.controller,prepareAccept(workspace){const token=f.controller.prepareAccept(workspace);assert.ok(token);return {following:token.following,commit(){f.authRef.current={phase:'verified',userId:'v'};committed=token.commit();return committed;}};}};
 f.transport(publication).accept(next,{preservePresentation:true});
 assert.equal(committed,false,'the original native token genuinely refuses the replaced session');
 assert.equal(f.controller.readNavigationSupport(next),null);assert.equal(f.controller.readSupport(next),null);
 assert.equal(f.ui.view,view);assert.equal(f.ui.range,range);assert.equal(f.ui.selected,selected);assert.equal(f.ui.unresolved,unresolved);assert.equal(f.ui.localBrowse,browse);
}));
for(const kind of ['live','released','forged','cross-actor','wrong-workspace','older-auth'])test('actual continuity lease '+kind+' cannot bypass original accepted-context checks',()=>fixture(async f=>{
 const old=f.workRef.current,lease=f.controller.captureAuthContinuity(old);assert.ok(lease);
 try{
  if(kind==='released')lease.release();
  if(kind==='older-auth'){f.authRef.current={phase:'verified',userId:'u'};await f.accept(raw());}
  f.dirty();const view=f.ui.view,range=f.ui.range,selected=f.ui.selected;
  const actor=kind==='cross-actor'?'v':'u';f.authRef.current={phase:'verified',userId:actor};f.statusRef.current={userId:actor};
  const next=await f.accept(raw(kind==='wrong-workspace'?'B':'A'),{authContinuity:kind==='forged'?{release(){}}:lease});
  if(kind==='live'){assert.equal(f.ui.view,view);assert.equal(f.ui.range,range);assert.equal(f.ui.selected,selected);}
  else{assert.equal(f.ui.view,next.state.view);assert.deepEqual(f.ui.range,{start:0,end:1});assert.equal(f.ui.selected,null);}
  assert.ok(f.controller.readSupport(next));assert.equal(f.controller.readSupport(old),null,'continuity never resurrects original source authority');
 }finally{lease.release();}
}));
test('actual public retireSession before auth replacement preserves affirmative boundary through next successful commit',()=>fixture(async f=>{
 f.controller.retireSession();f.authRef.current={phase:'verified',userId:'v'};f.statusRef.current={userId:'v'};const next=await f.read(raw()),token=f.controller.prepareAccept(next);assert.ok(token);assert.equal(token.presentationContextChanged,false);f.workRef.current=next;assert.equal(token.commit(),true);assert.equal(token.presentationContextChanged,true);f.controller.retireSession();assert.equal(token.presentationContextChanged,false);
}));
test('actual same-auth governor rebind does not invent a presentation boundary',()=>fixture(async f=>{
 f.dirty();const view=f.ui.view,range=f.ui.range,policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),replacement=createEvidenceResourceGovernor(policy.aggregate);try{f.controller.bindGovernor(replacement);await f.accept(raw(),{preservePresentation:true});assert.equal(f.ui.view,view);assert.equal(f.ui.range,range);}finally{f.controller.retire();replacement.dispose();assert.deepEqual(replacement.diagnostics().used,zero);}
}));
test('affirmative boundary is consumed once only by the first actual successful accepted token',()=>fixture(async f=>{
 f.authRef.current={phase:'verified',userId:'v'};f.statusRef.current={userId:'v'};const first=await f.read(raw()),a=f.controller.prepareAccept(first);f.workRef.current=first;assert.equal(a.commit(),true);assert.equal(a.presentationContextChanged,true);assert.equal(a.commit(),false);assert.equal(a.presentationContextChanged,false);const second=await f.read(raw()),b=f.controller.prepareAccept(second);f.workRef.current=second;assert.equal(b.commit(),true);assert.equal(b.presentationContextChanged,false);
}));
test('refused real token cannot consume the pending auth boundary for a later valid candidate',()=>fixture(async f=>{
 f.authRef.current={phase:'verified',userId:'v'};f.statusRef.current={userId:'v'};const refused=await f.read(raw()),bad=f.controller.prepareAccept(refused);assert.ok(bad);assert.equal(bad.commit(),false,'original body was not adopted by workRef');assert.equal(bad.presentationContextChanged,false);const next=await f.read(raw()),good=f.controller.prepareAccept(next);assert.ok(good);f.workRef.current=next;assert.equal(good.commit(),true);assert.equal(good.presentationContextChanged,true);
}));
