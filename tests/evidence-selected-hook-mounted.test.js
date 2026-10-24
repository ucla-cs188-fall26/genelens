import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useEvidenceTracks} from '../src/useEvidenceTracks.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {evidenceSourceIdentity} from '../shared/evidence-source-identity.js';
import {evidenceRetrievalIdentity} from '../shared/evidence-retrieval-state.js';
import {evidenceWireResponse} from './helpers/evidence-wire-response.js';
import {bindSelectedEvidenceRecord,readSelectedEvidenceDependency} from '../shared/evidence-selected-source.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {useSelectedEvidenceDependency} from '../src/use-selected-evidence-dependency.js';
import {createAutomaticProjectionReader} from '../shared/automatic-projection-reader.js';
import {createTranscriptCatalogReader,selectTranscriptPrioritySource} from '../shared/transcript-catalog.js';
import {transcriptModel} from '../shared/automatic-analysis.js';
import {transcriptSelectionKey} from '../shared/transcript-selection.js';
import {selectedEvidenceSourceMatches} from '../shared/evidence-selected-source.js';
import {useTranscriptToolDependency} from '../src/use-transcript-tool-dependency.js';
import {useWorkspaceFieldReceipt} from '../src/use-workspace-field.js';
import {activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0},intents=['a','b'].map(id=>({id,catalogId:'catalog-'+id,sourceTrack:'provider-'+id,source:'UCSC',assembly:'hg38',kind:'signal'}));
const sourceKey=intent=>JSON.stringify([evidenceRetrievalIdentity(intent,'hg38','workspace'),evidenceSourceIdentity(intent)]);
async function fixture(run,options={}){
 const previous={fetch:globalThis.fetch,set:globalThis.setTimeout,clear:globalThis.clearTimeout,act:globalThis.IS_REACT_ACT_ENVIRONMENT},scope={actorId:'actor',sessionToken:{}},governor=createEvidenceResourceGovernor(policy.aggregate),ledger=createGovernedEvidenceResourceLedger({...scope,...policy.evidence,governor,isCurrent:()=>true}),requests=[],timers=new Map(),selectionIntent=createSelectionIntent();let root,current,selection=null,next=0,enabled=true,commitObserver=null,sourceReceipt=0,selectedRecord=null,selectedDependency=null;
 const acquisition={...scope,catalog:[],resources:{...policy.evidence,ledger},dependencyScope:{workspaceId:options.workspaceId??'workspace',isCurrent:()=>true},...(options.brand?{dependencySourceOwner:options.sourceOwner??{isCurrent:()=>sourceReceipt===0}}:{})};
 const actualIntents=options.intents??intents;let state={tracks:[],trackIntents:actualIntents,overlays:{}};const location={genome:'hg38',chrom:'chr1',size:options.chromosomeSize??1024},view=options.view??{center:512,span:1024};let toolCandidate=null,toolDependency=null;const toolReferenceOwner={actorId:'actor',source:{provider:'UCSC',assembly:'hg38',hubUrl:null,version:null}};
 function CommitObserver(){React.useLayoutEffect(()=>{commitObserver?.();});return null;}
 function Harness(){selectedDependency=useSelectedEvidenceDependency({...scope,selected:selectedRecord,selectionIntent,workspaceId:'workspace',isCurrent:acquisition.dependencyScope.isCurrent});current=useEvidenceTracks(state,location,view,enabled,'workspace',null,{...acquisition,selectedDependency:selectedRecord?selectedDependency:selection});if(options.toolCandidate){const read=React.useMemo(()=>createTranscriptCatalogReader(transcriptModel),[]),project=React.useMemo(()=>createAutomaticProjectionReader(),[]),preferredReceipt=useWorkspaceFieldReceipt('workspace','preferred-transcript','input',''),state={genome:'hg38',chrom:'chr1',start:100,sequence:'N'.repeat(30),reference:'N'.repeat(30)},data=project({sourceData:{...state,tracks:current.contextTracks},state,historyIndex:null,draftPending:false,workspaceId:'workspace',analyses:[],evidenceTracks:current.tracks,hasEvidenceIntent:true},null);read(data.tracks);toolCandidate=selectTranscriptPrioritySource(read.sources(),{workspaceId:'workspace',genome:'hg38',chrom:'chr1',start:100,end:130,preferredTranscript:transcriptSelectionKey(options.features[0].details.transcriptModel)});toolDependency=useTranscriptToolDependency({referenceOwner:toolReferenceOwner,remoteCurrent:acquisition.dependencyScope.isCurrent,workspaceId:'workspace',actorId:'actor',preferredReceipt,selectionIntent,selected:toolCandidate?.model,candidate:toolCandidate});}return React.createElement(CommitObserver);}
 const chooseRecord=selectionIntent.wrap(record=>{selectedRecord=record;});
 const render=async()=>act(async()=>{root.render(React.createElement(Harness));for(let i=0;i<120;i++)await Promise.resolve();});
 const fire=async()=>{const entries=[...timers];timers.clear();await act(async()=>{for(const [,callback]of entries)callback();for(let i=0;i<120;i++)await Promise.resolve();});};
 try{
  if(options.toolCandidate)activateWorkspaceFieldActor('actor');globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.fetch=(raw,{signal})=>new Promise((resolve,reject)=>{const request={url:new URL(raw,'http://fixture'),signal,resolve,reject};requests.push(request);signal.addEventListener('abort',()=>reject(new DOMException('Controlled request retired','AbortError')),{once:true});});
  globalThis.setTimeout=(callback,delay,...args)=>{if(delay!==100)return previous.set(callback,delay,...args);const id={timer:++next};timers.set(id,()=>callback(...args));return id;};globalThis.clearTimeout=id=>timers.delete(id)||previous.clear(id);
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();await fire();
  const flush=async()=>act(async()=>{for(let i=0;i<300;i++)await Promise.resolve();});
  const wire=request=>evidenceWireResponse(request.url,{id:request.url.searchParams.get('id'),status:'complete',sourceVersion:'v1',features:options.features??options.featureForRequest?.(request)??[{id:'original',start:100,end:101,value:2}],completeness:{complete:true}},{sourceTrack:actualIntents.find(intent=>intent.catalogId===request.url.searchParams.get('id')).sourceTrack});
  await run({requests,governor,ledger,scope,render,flush,retireSource:()=>{sourceReceipt++;},get selectedDependency(){return selectedDependency;},get toolCandidate(){return toolCandidate;},get toolDependency(){return toolDependency;},selectRecord:async id=>{const track=current.tracks.find(track=>track.id===id);chooseRecord(bindSelectedEvidenceRecord({...track.features[0],track:track.id},track));await render();await fire();},observeCommit:callback=>{commitObserver=callback;},setEnabled:async value=>{enabled=value;await render();await fire();},setOverlays:async overlays=>{state={...state,overlays};await render();await fire();},respondRoot:async request=>{const response=wire(request),line=(await response.text()).split('\n')[0]+'\n';await act(async()=>request.resolve(new Response(new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode(line));}}),{headers:response.headers})));await flush();},respond:async(request)=>{await act(async()=>request.resolve(wire(request)));await flush();},get current(){return current;},select:async(value='a')=>{selection=value===null?null:{token:{},isCurrent:()=>true,sourceKeys:[sourceKey(intents.find(row=>row.id===value))]};await render();await fire();}});
 }finally{try{if(root)await act(async()=>root.unmount());await Promise.resolve();ledger.dispose();governor.dispose();if(options.toolCandidate)activateWorkspaceFieldActor(null);assert.deepEqual(governor.diagnostics().used,zero);assert.equal(timers.size,0);}finally{globalThis.fetch=previous.fetch;globalThis.setTimeout=previous.set;globalThis.clearTimeout=previous.clear;if(previous.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous.act;}}
}
test('actual governed hook adds selected contextual body under saturated ordinary E2 without aborting ordinary sources or dropping UI intent',()=>fixture(async f=>{
 assert.equal(f.requests.length,2);const ordinary=[...f.requests];assert.deepEqual(f.current.tracks.map(row=>row.id),['a','b']);await f.select('a');assert.equal(f.requests.length,3,'current selected canonical source creates separately accounted P2 demand');const selected=f.requests[2];assert.equal(selected.url.searchParams.get('context'),'selected-evidence');assert.equal(selected.url.searchParams.get('workspaceId'),'workspace');assert.equal(selected.url.searchParams.get('id'),'catalog-a');assert.equal(f.governor.diagnostics().used.readers,3);assert.ok(ordinary.every(row=>!row.signal.aborted));assert.deepEqual(f.current.tracks.map(row=>row.id),['a','b']);
}));

test('actual mismatched workspace refuses selected context while both ordinary sources remain active',()=>fixture(async f=>{
 const ordinary=[...f.requests];await f.select('a');assert.equal(f.requests.length,2);assert.ok(ordinary.every(row=>!row.signal.aborted));assert.ok(f.requests.every(row=>!row.url.searchParams.has('context')));
},{workspaceId:'other-workspace'}));

test('selected failure is separate from ordinary data and complete warm cache does not refetch on selection',()=>fixture(async f=>{
 const ordinary=[...f.requests];await f.select('a');const selected=f.requests[2];await act(async()=>selected.resolve(new Response(null,{status:403})));await f.flush();
 assert.equal(f.current.tracks[0].dependencyState?.status,'failed');assert.ok(ordinary.every(row=>!row.signal.aborted));
 for(const request of ordinary)await f.respond(request);
 assert.ok(f.current.tracks.every(row=>row.completeness?.complete===true));assert.equal(f.current.tracks[0].dependencyState?.status,'failed','ordinary success must not claim selected delivery succeeded');
 const before=f.requests.length,tracks=f.current.tracks,contexts=f.current.contextTracks;await f.render();assert.equal(f.current.tracks,tracks);assert.equal(f.current.contextTracks,contexts);
 await f.select('b');await f.select(null);await f.select('a');assert.equal(f.requests.length,before,'priority alone never refetches a complete owned page');assert.ok(f.current.tracks.every(row=>row.features[0].value===2));
}));

test('Stop releases contextual and ordinary demand while other source survives',()=>fixture(async f=>{
 await f.select('a');const a=f.requests[0],b=f.requests[1],selected=f.requests[2];await act(async()=>f.current.cancel('a'));await f.flush();
 assert.equal(a.signal.aborted,true);assert.equal(selected.signal.aborted,true);assert.equal(b.signal.aborted,false);assert.equal(f.current.tracks[0].status,'cancelled');await f.select('b');assert.equal(f.requests.at(-1).url.searchParams.get('id'),'catalog-b');
}));

test('retired selected stream retains native debit until captured cleanup before replacement selected body dispatches',()=>fixture(async f=>{
 let finishCancel,cancelled=0;
 try{
  await f.select('a');const ordinary=f.requests.slice(0,2),selected=f.requests[2];
  await act(async()=>selected.resolve(new Response(new ReadableStream({cancel(){cancelled++;return new Promise(resolve=>finishCancel=resolve);}}),{headers:{'content-type':'application/x-ndjson','x-biolens-evidence-stream':'held-selected'}})));await f.flush();
  assert.equal(f.governor.diagnostics().used.readers,3);await f.select('b');
  assert.equal(selected.signal.aborted,false,'native abort must not reject the actual pending cancellation ACK');assert.equal(cancelled,1,'logical retirement already reached the actual reader cancel');assert.equal(f.requests.length,3,'replacement waits while native cleanup is unconfirmed');assert.equal(f.governor.diagnostics().used.readers,3);assert.ok(ordinary.every(row=>!row.signal.aborted));
  await act(async()=>finishCancel());await f.flush();assert.equal(selected.signal.aborted,true,'native abort follows the actual cancellation ACK');assert.equal(cancelled,1);assert.equal(f.requests.length,4);assert.equal(f.requests[3].url.searchParams.get('id'),'catalog-b');assert.equal(f.governor.diagnostics().used.readers,3);assert.ok(ordinary.every(row=>!row.signal.aborted));
 }finally{await act(async()=>finishCancel?.());await f.flush();}
}));
test('actual hook selection retirement and A B A replacement release only contextual demand preserving ordinary acquisition',()=>fixture(async f=>{
 const ordinary=[...f.requests];await f.select('a');assert.equal(f.requests.length,3);const a=f.requests[2];await f.select('b');assert.equal(a.signal.aborted,true);assert.ok(ordinary.every(row=>!row.signal.aborted));assert.equal(f.requests.at(-1).url.searchParams.get('id'),'catalog-b');const b=f.requests.at(-1);await f.select(null);assert.equal(b.signal.aborted,true);assert.ok(ordinary.every(row=>!row.signal.aborted));await f.select('a');assert.equal(f.requests.at(-1).url.searchParams.get('context'),'selected-evidence');assert.notEqual(f.requests.at(-1),a);
}));

test('actual funded complete remote track retains private canonical source capability for selected record promotion',()=>fixture(async f=>{
 for(const request of [...f.requests])await f.respond(request);
 assert.ok(f.current.tracks.every(track=>track.completeness.complete));assert.deepEqual(f.current.tracks.map(track=>track.features[0].value),[2,2]);assert.deepEqual(f.current.tracks.map(track=>evidenceSourceIdentity(track)),intents.map(evidenceSourceIdentity));
 for(const track of f.current.tracks)assert.ok(Object.getOwnPropertySymbols(track).some(symbol=>symbol.description==='biolens-evidence-dependency-source'),'complete actual owned source must carry registered routing capability rather than relying on presentation track ID');
},{brand:true}));

test('actual source disable and same-key re-enable cannot revive the old selected source incarnation',()=>fixture(async f=>{
 for(const request of [...f.requests])await f.respond(request);const track=f.current.tracks[0],selected=bindSelectedEvidenceRecord({...track.features[0],track:track.id},track),selection=createSelectionIntent(),dependency=readSelectedEvidenceDependency(selected,{...f.scope,workspaceId:'workspace',isCurrent:()=>true,selectionToken:selection.capture(),selectionCurrent:selection.isCurrent});assert.ok(dependency);assert.equal(dependency.isCurrent(),true);
 await f.setOverlays({a:false});assert.equal(dependency.isCurrent(),false);await f.setOverlays({});assert.equal(dependency.isCurrent(),false,'same canonical key after a missing-source incarnation cannot revive previous selection');
},{brand:true}));

test('global disable retires selected source during the same commit before parent passive cleanup and cannot revive it',()=>fixture(async f=>{
 for(const request of [...f.requests])await f.respond(request);const track=f.current.tracks[0],selected=bindSelectedEvidenceRecord({...track.features[0],track:track.id},track),selection=createSelectionIntent(),dependency=readSelectedEvidenceDependency(selected,{...f.scope,workspaceId:'workspace',isCurrent:()=>true,selectionToken:selection.capture(),selectionCurrent:selection.isCurrent});assert.equal(dependency.isCurrent(),true);
 await f.setOverlays({b:false});assert.equal(dependency.isCurrent(),true,'removing unrelated source preserves selected source lifetime');const reads=[];f.observeCommit(()=>reads.push(dependency.isCurrent()));await f.setEnabled(false);assert.ok(reads.length>0);assert.ok(reads.every(value=>value===false),'child layout must observe disabled source before passive session cleanup');assert.equal(dependency.isCurrent(),false);await f.setEnabled(true);assert.equal(dependency.isCurrent(),false);
},{brand:true}));

test('actual producer binds the exact per-source owner rather than borrowing its globally current parent',async()=>{
 const calls=[],sourceOwner={isCurrent:()=>true,forSource(intent,key){calls.push({intent,key});return {isCurrent:()=>intent.id==='b'};}};
 await fixture(async f=>{
  for(const request of [...f.requests])await f.respond(request);assert.ok(f.current.tracks.every(track=>track.completeness.complete));const selection=createSelectionIntent(),read=track=>readSelectedEvidenceDependency(bindSelectedEvidenceRecord({...track.features[0],track:track.id},track),{...f.scope,workspaceId:'workspace',isCurrent:()=>true,selectionToken:selection.capture(),selectionCurrent:selection.isCurrent});
  assert.equal(read(f.current.tracks.find(track=>track.id==='a')),null,'retired per-source capability must not inherit global parent READ');assert.ok(read(f.current.tracks.find(track=>track.id==='b')));assert.equal(calls.length,2);for(const call of calls)assert.equal(call.key,sourceKey(call.intent));
 },{brand:true,sourceOwner});
});

test('source receipt retirement eagerly releases only selected demand on the next commit without waiting for another network byte',()=>fixture(async f=>{
 const ordinary=[...f.requests];for(const request of ordinary)await f.respondRoot(request);assert.ok(f.current.tracks.every(track=>track.features.length===1));await f.selectRecord('a');assert.equal(f.requests.length,3);const selected=f.requests[2],captured=f.selectedDependency;assert.equal(captured.isCurrent(),true);f.retireSource();assert.equal(captured.isCurrent(),false);await f.render();assert.equal(f.selectedDependency,null,'retired routing must leave the active selected effect');assert.equal(selected.signal.aborted,true,'pending selected fetch retires without waiting for a body');assert.ok(ordinary.every(request=>!request.signal.aborted));
},{brand:true}));

test('actual unpinned owned strict-wire observed version keeps original requested source identity through automaticData and AA candidate',async()=>{const intent={...intents[0],kind:'genes'},model={schema:'biolens-transcript-model/1',id:'chosen',genome:'hg38',chrom:'chr1',sourceVersion:'v1',strand:'+',exons:[{start:100,end:130}],cdsStart:100,cdsEnd:130},feature={id:'chosen',name:'Chosen transcript',start:100,end:130,details:{transcriptModel:model}};await fixture(async f=>{assert.equal(f.requests.length,1);await f.respond(f.requests[0]);const header=f.current.tracks[0];assert.equal(intent.sourceVersion,undefined);assert.equal(header.sourceVersion,'v1','scientific observed version must remain on merged track');const state={genome:'hg38',chrom:'chr1',start:100,sequence:'N'.repeat(30),reference:'N'.repeat(30)},project=createAutomaticProjectionReader(),data=project({sourceData:{...state,tracks:f.current.contextTracks},state,historyIndex:null,draftPending:false,workspaceId:'workspace',analyses:[],evidenceTracks:f.current.tracks,hasEvidenceIntent:true},null),read=createTranscriptCatalogReader(transcriptModel);read(data.tracks);const candidate=selectTranscriptPrioritySource(read.sources(),{workspaceId:'workspace',genome:'hg38',chrom:'chr1',start:100,end:130,preferredTranscript:transcriptSelectionKey(model)});assert.ok(candidate);assert.equal(candidate.sourceKey,sourceKey(intent),'priority must retain original requested version rather than inventing a newly observed retrieval pin');assert.equal(selectedEvidenceSourceMatches(candidate.track,{actorId:'actor',workspaceId:'workspace',sourceKey:candidate.sourceKey}),true);assert.equal(candidate.track.sourceVersion,'v1');assert.equal(candidate.model.sourceVersion,'v1');assert.equal(candidate.modelKey,transcriptSelectionKey(model));assert.equal(f.toolCandidate.sourceKey,sourceKey(intent));assert.equal(f.toolDependency.isCurrent(),true,'actual child tool guard must admit original requested identity after observed-version completion');},{brand:true,intents:[intent],features:[feature],toolCandidate:true});});


test('actual multi-tile hook starts A and B visible ROOT bodies fairly before either source margin completion',()=>fixture(async f=>{assert.equal(f.requests.length,2);assert.deepEqual(f.requests.map(request=>request.url.searchParams.get('id')),['catalog-a','catalog-b']);for(const request of [...f.requests]){assert.equal(Number(request.url.searchParams.get('start')),0);await f.respondRoot(request);}assert.equal(f.requests.length,2,'held first bodies prevent later margin admission without depriving B of its first ROOT page');assert.ok(f.current.tracks.every(track=>track.features.length===1));assert.equal(f.governor.diagnostics().used.readers,2);},{brand:true,chromosomeSize:1000000}));
test('actual away-from-origin first ROOT pages make current visible evidence usable before held optional margin completion',()=>fixture(async f=>{assert.equal(f.requests.length,2);assert.deepEqual(f.requests.map(request=>request.url.searchParams.get('id')),['catalog-a','catalog-b']);for(const request of [...f.requests]){assert.ok(Number(request.url.searchParams.get('end'))>4608&&Number(request.url.searchParams.get('start'))<5632,'actual admitted source interval overlaps the current visible target');await f.respondRoot(request);}assert.equal(f.requests.length,2,'ordinary E2 bodies remain held at ROOT, so queued tiles cannot hide first-page inversion');assert.ok(f.current.tracks.every(track=>track.features.length===1),'each first native ROOT page must intersect the visible target rather than only a left optional margin');},{brand:true,chromosomeSize:1000000,view:{center:5120,span:1024},featureForRequest:request=>{const start=Number(request.url.searchParams.get('start')),end=Number(request.url.searchParams.get('end')),position=start+Math.floor((end-start)/2);return [{id:'observed-'+request.url.searchParams.get('id'),start:position,end:position+1,value:2}];}}));
