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
async function fixture(run,{research=false,codon=false,privateState=false,longId=0,livePadding=0,assembly=false,featureCount=25,unknownView=false}={}){
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:{id:'A'}},loadRef={current:0},owner=createWorkspacePublicationOwner({actorId:'u',sessionToken:{},authRef,statusRef,workRef,loadRef,governor,policy:policy.evidence,priority:'foreground',schedule:()=>Promise.resolve()}),scope=workspacePublicationScope(owner),previous=globalThis.fetch;let cap,session;
 try{
  const initial=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'fixture',start:100,sequence:'AACCGGTT',tracks:[]}}),result=assembly?{sequence:'AACCGGTT',unknown:{full:['a','b']}}:codon?{sequence:'ATGGCC',unknown:{full:['a','b']}}:research?{fluxes:{R:-2},unknown:{full:['a','b']}}:{pattern:'CC',hits:Array.from({length:featureCount},()=>({start:2,end:4,strand:'+',sequence:'CC',unknown:{preserved:true}})),unknown:{full:['a','b']}},manifest=finishAnalysisRun(await createAnalysisRun({module:assembly?'assembly':codon?'codon':research?'metabolic':'motif',scope:research?'scenario':undefined,input:{...(assembly?{reads:['AAC','CGG','TT']}:{}),sequence:initial.sequence,pattern:'CC',extra:'\u0001\ud83d\ude00'},state:initial,workspaceId:'A'}),'completed',{output:result,...(longId?{id:'R'.repeat(longId)}:{})}),event={id:'record',type:research?'research':'analysis',revision:1,userId:'u',payload:{kind:assembly?'assembly':codon?'codon':research?'metabolic':'motif',input:manifest.inputs,manifest,result}},raw={id:'A',owner:'u',members:['u'],roles:{u:'owner'},revision:1,initial,state:applyAction(initial,event),events:[event]};
  if(unknownView)raw.state.view.extraUnknown={whole:['KEEP',null,{nested:'FULL'}]};
  if(livePadding)raw.state.unknownLiveOnly='Z'.repeat(livePadding);
  globalThis.fetch=async(...args)=>{if(String(args[0]).startsWith('blob:'))return previous(...args);const text=JSON.stringify(raw);return new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});};cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>true});let work=await api('/workspaces/A',undefined,{workspacePublication:cap}),adopt=owner.prepareAccept(work);workRef.current=work;assert.equal(adopt.commit(),true);owner.finishRead(cap);cap=null;
  session=await prepareOwnedSavedRunSession(work.state[research?'researchRuns':'analyses'][0],work,{scope,owner:{},isCurrent:()=>true});session.completePublication();
  if(privateState){const request={revision:1,format:'bed',text:'fixture\t1\t2'},next={...raw,revision:2,events:[...raw.events,{id:'import',revision:2,type:'batch',userId:'u',payload:{actions:[]}}]};cap=await owner.beginDocumentTrackImport({sourceId:'A',revision:1,source:work,request,isCurrent:()=>true,canPublish:()=>false});globalThis.fetch=async()=>{const text=JSON.stringify({workspace:next});return new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});};const ack=await api('/workspaces/A/import-tracks',request,{workspacePublication:cap}),accept=owner.prepareCanonicalAccept(ack.workspace);workRef.current=ack.workspace;assert.equal(accept.commit(),true);owner.finishRead(cap);cap=null;work=ack.workspace;}
  await run({scope,owner,governor,authRef,workRef,loadRef,statusRef,work,session,value:session.value});
 }finally{if(cap)owner.finishRead(cap);session?.release();owner.retire();governor.dispose();globalThis.fetch=previous;assert.deepEqual(governor.diagnostics().used,zero);}
}



import {createRecordedAppDisplayReceiver,isOwnedRecordedAppDisplayReceipt} from '../src/recorded-app-display-receiver.js';
import {prepareOwnedCanonicalRecordedDisplayState} from '../src/owned-recorded-display-state.js';
test('actual typed App handoff preserves both consumers through source retirement and independent cleanup',()=>fixture(async f=>{
 const root=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope:f.scope,isCurrent:()=>true});
 const receiver=createRecordedAppDisplayReceiver({isCurrent:()=>true});
 const receipt=await receiver.acquireRecordedDisplay(root,{scope:f.scope});
 assert.equal(receipt.publish(),true);const app=receiver.capture(receipt,'app');
 assert.equal(app.state,root.state);app.release();
 const scene=receiver.capture(receipt,'scene');assert.ok(scene);
 root.release();f.session.release();f.owner.retire();f.governor.dispose();
 assert.equal(scene.isCurrent(),false);assert.ok(scene.state);assert.ok(f.governor.diagnostics().used.retainedBytes>0);
 receiver.retire();assert.ok(scene.state);scene.release();assert.equal(scene.state,null);assert.deepEqual(f.governor.diagnostics().used,zero);
}));
test('unpresented actual display receipt is explicitly abandoned without awaiting a React render',()=>fixture(async f=>{
 const root=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope:f.scope,isCurrent:()=>true}),before={...f.governor.diagnostics().used};
 const receiver=createRecordedAppDisplayReceiver({isCurrent:()=>true});
 const receipt=await receiver.acquireRecordedDisplay(root,{scope:f.scope});assert.equal(receipt.publish(),true);
 receipt.abandon();assert.equal(receiver.read(receipt),null);assert.equal(receiver.capture(receipt,'app'),null);
 assert.deepEqual(f.governor.diagnostics().used,before);root.release();receiver.retire();
}));
test('caller display DTO cannot enter actual App receiver',()=>fixture(async f=>{
 const receiver=createRecordedAppDisplayReceiver({isCurrent:()=>true});
 await assert.rejects(receiver.acquireRecordedDisplay({value:{}},{scope:f.scope}),{name:'AbortError'});receiver.retire();
}));

test('actual queued receiver cancellation consumes the captured native source before refund',()=>fixture(async f=>{
 const root=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope:f.scope,isCurrent:()=>true}),receiver=createRecordedAppDisplayReceiver({isCurrent:()=>true}),capacity=f.scope.ledger.diagnostics().capacity,used=f.scope.ledger.diagnostics().used;
 const blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{readers:0,transientBytes:capacity.transientBytes-used.transientBytes,retainedBytes:0,rowSlots:0,keySlots:0}});await blocker.ready;
 const controller=new AbortController(),pending=receiver.acquireRecordedDisplay(root,{scope:f.scope,signal:controller.signal});pending.catch(()=>{});
 controller.abort();await assert.rejects(pending,{name:'AbortError'});blocker.release();blocker.finish();receiver.retire();root.release();
}));

test('actual mounted App and scene consumers retain backing until the actual empty commit or unmount',()=>fixture(async f=>{
 const React=await import('react'),{createRoot,extend}=await import('@react-three/fiber'),{Group}=await import('three'),{useRecordedDisplayConsumer}=await import('../src/use-recorded-app-display-receiver.js');extend({Group});
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let mounted;
 const root=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope:f.scope,isCurrent:()=>true}),receiver=createRecordedAppDisplayReceiver({isCurrent:()=>true}),receipt=await receiver.acquireRecordedDisplay(root,{scope:f.scope});receipt.publish();const state=root.state;let layoutCommits=0,layoutCleanups=0;
 function Consumer({kind}){const value=useRecordedDisplayConsumer(receiver,receipt,kind);if(value!==null)assert.equal(value,state);React.useLayoutEffect(()=>{layoutCommits++;return()=>layoutCleanups++;},[]);return React.createElement('group');}
 try{const canvas={width:10,height:10};mounted=createRoot(canvas);await mounted.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});
 await React.act(async()=>mounted.render(React.createElement(React.StrictMode,null,React.createElement(Consumer,{kind:'app'}),React.createElement(Consumer,{kind:'scene'}))));
 assert.equal(layoutCommits,2,'both actual consumer layout commits ran');assert.equal(layoutCleanups,0,'neither actual consumer cleaned up before unmount');assert.equal(receiver.read(receipt),state);await React.act(async()=>{root.release();f.session.release();f.owner.retire();f.governor.dispose();assert.ok(f.governor.diagnostics().used.retainedBytes>0,'source retirement before the actual empty commit is not cleanup');});assert.deepEqual(f.governor.diagnostics().used,zero,'actual empty consumers acknowledge their separate slots');
 await React.act(async()=>mounted.unmount());mounted=null;assert.equal(layoutCleanups,2);assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{if(mounted)await React.act(async()=>mounted.unmount());receiver.retire();root.release();if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
}));

test('actual empty App and scene commit acknowledges a source retired between publication and layout capture',()=>fixture(async f=>{
 const React=await import('react'),{createRoot,extend}=await import('@react-three/fiber'),{Group}=await import('three'),{useRecordedDisplayConsumer}=await import('../src/use-recorded-app-display-receiver.js');extend({Group});
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let mounted;
 const root=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope:f.scope,isCurrent:()=>true}),receiver=createRecordedAppDisplayReceiver({isCurrent:()=>true}),receipt=await receiver.acquireRecordedDisplay(root,{scope:f.scope});assert.equal(receipt.publish(),true);
 root.release();f.session.release();f.owner.retire();f.governor.dispose();assert.ok(f.governor.diagnostics().used.retainedBytes>0);
 function Consumer({kind}){const value=useRecordedDisplayConsumer(receiver,receipt,kind);assert.equal(value,null);return React.createElement('group');}
 try{const canvas={width:10,height:10};mounted=createRoot(canvas);await mounted.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await React.act(async()=>mounted.render(React.createElement(React.Fragment,null,React.createElement(Consumer,{kind:'app'}),React.createElement(Consumer,{kind:'scene'}))));
 assert.deepEqual(f.governor.diagnostics().used,zero,'actual committed empty consumers do not keep unused old backing funded while the next display waits');
 }finally{if(mounted)await React.act(async()=>mounted.unmount());receiver.retire();root.release();if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
}));

test('an empty App commit cannot acknowledge the independent scene slot before its actual root commits',()=>fixture(async f=>{
 const React=await import('react'),{createRoot,extend}=await import('@react-three/fiber'),{Group}=await import('three'),{useRecordedDisplayConsumer}=await import('../src/use-recorded-app-display-receiver.js');extend({Group});
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const mounted=[];
 const root=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope:f.scope,isCurrent:()=>true}),receiver=createRecordedAppDisplayReceiver({isCurrent:()=>true}),receipt=await receiver.acquireRecordedDisplay(root,{scope:f.scope});receipt.publish();root.release();f.session.release();f.owner.retire();f.governor.dispose();
 function Consumer({kind}){assert.equal(useRecordedDisplayConsumer(receiver,receipt,kind),null);return React.createElement('group');}
 try{for(const kind of ['app','scene']){const canvas={width:10,height:10},renderRoot=createRoot(canvas);mounted.push(renderRoot);await renderRoot.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await React.act(async()=>renderRoot.render(React.createElement(Consumer,{kind})));if(kind==='app')assert.ok(f.governor.diagnostics().used.retainedBytes>0,'the separate scene acknowledgement is still owed');}
 assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{for(const renderRoot of mounted)await React.act(async()=>renderRoot.unmount());receiver.retire();root.release();if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
}));

test('actual source retirement cancels a receiver queued grant without waiting for unrelated capacity',()=>fixture(async f=>{
 const root=await prepareOwnedCanonicalRecordedDisplayState(f.work,{scope:f.scope,isCurrent:()=>true}),receiver=createRecordedAppDisplayReceiver({isCurrent:()=>true}),capacity=f.scope.ledger.diagnostics().capacity,used=f.scope.ledger.diagnostics().used,blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{readers:0,transientBytes:capacity.transientBytes-used.transientBytes,retainedBytes:0,rowSlots:0,keySlots:0}});await blocker.ready;
 let settled=false;const pending=receiver.acquireRecordedDisplay(root,{scope:f.scope});pending.then(()=>{settled=true;},()=>{settled=true;});
 try{root.release();await new Promise(setImmediate);assert.equal(settled,true,'native retirement settles the old waiter before any unrelated grant is released');await assert.rejects(pending,{name:'AbortError'});}
 finally{blocker.release();blocker.finish();await pending.then(value=>value.abandon(),()=>{});root.release();receiver.retire();}
}));

async function navigation(f){const {createWorkspaceNavigation}=await import('../src/workspace-navigation.js');const calls=[],read={current:null},preview={current:null},input={work:f.work,user:{id:'u'},state:f.work.state,historyIndex:null,selected:null,range:{start:0,end:0},organisms:[],inspectionDocument:f.work.state,workRef:f.workRef,statusIdentity:f.statusRef,loadGeneration:f.loadRef,navigationPreviewRef:preview,workingTargets:{current:new Map()},viewRef:{current:f.work.state.view},viewDirty:{current:false},viewTimer:{current:null},gestureSamples:{current:[]},documentOpenRead:read,readCommittedDraftAcceptance:()=>({historyIndex:null}),publicationOwner:f.owner,action:async(...args)=>calls.push(['action',...args]),accept:()=>{},refreshList:async()=>{},fail:()=>{}};for(const name of ['setNavigationPreview','setLocalBrowse','setView','setStream','setSelected','setHover','setLensOpen','setRange','setBusy','setMatches','setSearch','setReplayView','setNotice'])input[name]=value=>calls.push([name,value]);return {controller:createWorkspaceNavigation(input),calls,input};}

test('actual pending navigation is physically preheld before generation advance but cannot publish until exact activation',()=>fixture(async f=>{
 const {controller}=await navigation(f),root=await controller.prepareRecordedBrowseIntent({genome:'hg38',chrom:'chr2',start:10,end:20}),receiver=createRecordedAppDisplayReceiver({isCurrent:()=>true});let receipt,app,scene;
 try{receipt=await receiver.acquireRecordedDisplay(root,{scope:f.scope});assert.equal(f.loadRef.current,0);assert.equal(isOwnedRecordedAppDisplayReceipt(receipt,root.value,f.scope),true);assert.equal(isOwnedRecordedAppDisplayReceipt({...receipt},root.value,f.scope),false);assert.equal(isOwnedRecordedAppDisplayReceipt(receipt,{},f.scope),false);assert.equal(isOwnedRecordedAppDisplayReceipt(receipt,root.value,{...f.scope}),false);assert.equal(receipt.publish(),false);assert.equal(receiver.read(receipt),null);assert.equal(receiver.capture(receipt,'app'),null);const {readOwnedRecordedDisplayState}=await import('../src/owned-recorded-display-state.js');assert.equal(readOwnedRecordedDisplayState(root.value,f.scope),null,'prepared physical borrow does not mint active display authority');
 f.loadRef.current=1;assert.equal(root.activate(1),true);assert.equal(receipt.publish(),true);app=receiver.capture(receipt,'app');scene=receiver.capture(receipt,'scene');assert.equal(isOwnedRecordedAppDisplayReceipt(receipt,root.value,f.scope),true);assert.equal(app.state,root.state);assert.equal(scene.state,root.state);
 }finally{app?.release();scene?.release();receipt?.abandon();receiver.retire();root.release();}
}));

test('canonical selected location survives strict display retirement and both independent display ACKs',()=>fixture(async f=>{
 const nav=await navigation(f),root=await nav.controller.prepareRecordedBrowseIntent({genome:'hg38',chrom:'chr2',start:10,end:20});
 const {prepareOwnedNavigationLocation}=await import('../src/owned-navigation-display-intent.js');const {prepareOwnedCurrentNavigationDisplayState}=await import('../src/owned-recorded-display-state.js');
 let location,display,receipt,app,scene,selected;const receiver=createRecordedAppDisplayReceiver({isCurrent:()=>true});
 try{location=await prepareOwnedNavigationLocation(root.value,{scope:f.scope});f.loadRef.current++;assert.equal(root.activate(f.loadRef.current),true);display=await prepareOwnedCurrentNavigationDisplayState(f.work,location.value,{scope:f.scope,isCurrent:()=>true});
 receipt=await receiver.acquireRecordedDisplay(display,{scope:f.scope});assert.equal(receipt.publish(),true);selected=receiver.captureLocation(receipt);assert.ok(selected);assert.equal(selected.value,location.value);assert.equal(selected.location.chrom,'chr2');app=receiver.capture(receipt,'app');scene=receiver.capture(receipt,'scene');
 display.release();display=null;location.release();location=null;app.release();app=null;scene.release();scene=null;assert.equal(receiver.read(receipt),null);assert.equal(selected.isCurrent(),true,'selected location is independent of strict display body');assert.equal(selected.location.chrom,'chr2');const next=await prepareOwnedCurrentNavigationDisplayState(f.work,selected.value,{scope:f.scope,isCurrent:()=>true});assert.equal(next.state.chrom,'chr2');next.release();
 selected.release();assert.equal(selected.value,null);assert.equal(selected.location,null);selected=null;
 }finally{selected?.release();app?.release();scene?.release();receipt?.abandon();receiver.retire();display?.release();location?.release();root.release();}
}));

test('actual localBrowse consumer ACK releases location only after its own committed replacement',()=>fixture(async f=>{
 const React=await import('react'),{createRoot,extend}=await import('@react-three/fiber'),{Group}=await import('three'),{useRecordedLocationConsumer}=await import('../src/use-recorded-app-display-receiver.js');extend({Group});const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const nav=await navigation(f),root=await nav.controller.prepareRecordedBrowseIntent({genome:'hg38',chrom:'chr2',start:10,end:20}),{prepareOwnedNavigationLocation,readOwnedNavigationLocation}=await import('../src/owned-navigation-display-intent.js'),{prepareOwnedCurrentNavigationDisplayState}=await import('../src/owned-recorded-display-state.js'),receiver=createRecordedAppDisplayReceiver({isCurrent:()=>true});let location,display,receipt,mounted;
 function Consumer({selected}){useRecordedLocationConsumer(receiver,selected);return React.createElement('group');}
 try{location=await prepareOwnedNavigationLocation(root.value,{scope:f.scope});const token=location.value;f.loadRef.current++;root.activate(f.loadRef.current);display=await prepareOwnedCurrentNavigationDisplayState(f.work,token,{scope:f.scope,isCurrent:()=>true});receipt=await receiver.acquireRecordedDisplay(display,{scope:f.scope});receipt.publish();
 const canvas={width:10,height:10};mounted=createRoot(canvas);await mounted.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await React.act(async()=>mounted.render(React.createElement(Consumer,{selected:receipt})));
 display.release();display=null;location.release();location=null;root.release();receiver.abandon(receipt,'app');receiver.abandon(receipt,'scene');assert.ok(readOwnedNavigationLocation(token,f.scope),'actual localBrowse consumer independently owns the location');
 await React.act(async()=>mounted.render(React.createElement(Consumer,{selected:null})));assert.equal(readOwnedNavigationLocation(token,f.scope),null,'actual replacement ACK clears the last selected location hold');await React.act(async()=>mounted.unmount());mounted=null;
 }finally{if(mounted)await React.act(async()=>mounted.unmount());receipt?.abandon();receiver.retire();display?.release();location?.release();root.release();if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
}));
