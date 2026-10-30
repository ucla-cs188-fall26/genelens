import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState,useLayoutEffect,Suspense,startTransition} from 'react';
import {createRoot} from '@react-three/fiber';
import {projectEvidenceData,readOriginalEvidenceProjectionOrigin,projectOverviewTracks,createAutomaticPublisher,captureAutomaticEvidence} from '../shared/automatic-presentation.js';
import {originalEvidence,originalOverview} from './fixtures/automatic-projection-before.js';
import {assembleTranscriptTemplate} from '../shared/transcript-primers.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
import {resultLayers} from '../shared/result-layers.js';
import {sequenceRevision} from '../shared/coordinate-model.js';
function freeze(v){if(v&&typeof v==='object'&&!Object.isFrozen(v)){Object.freeze(v);Object.values(v).forEach(freeze);}return v;}
function fixture(){const state={genome:'custom',chrom:'x',start:100,end:108,sequence:'ACGTACGT',reference:'ACGTACGT',sequenceRevision:{id:'r'},tracks:[{id:'zero',kind:'signal',features:[{start:100,end:101,value:0},{start:101,end:102,value:-3}],status:'partial'}]};return {state,sourceData:state,workspaceId:'w',historyIndex:null,draftPending:false,analyses:[],evidenceTracks:[],hasEvidenceIntent:false};}
function result(context,id='ready'){return {id,owner:context.workspaceId,source:{genome:context.state.genome,chrom:context.state.chrom,start:context.state.start,sequence:context.state.sequence,revision:'r',domain:'project'},motifs:{capped:true,hits:[{id:'m',start:1,end:3,strand:'-'}]},orfs:{candidates:[{id:'o',start:2,end:5}]},guides:{candidates:[{id:'g',start:1,end:5}]},primers:{status:'ready',candidates:[{id:'p',forward:{start:0,end:2},reverse:{start:6,end:8},amplicon:{start:0,end:8}}]}};}
const publicationContext=c=>({owner:c.workspaceId,historyIndex:c.historyIndex,...c.state,revision:c.state.sequenceRevision?.id||'initial',domain:'project'});
test('extracted projections equal retained old App oracle including reference, overflow, signed zero and primers',()=>{
 const base=fixture();const cases=[base,{...base,draftPending:true},{...base,historyIndex:0},{...base,workspaceId:'other'},{...base,state:{...base.state,sequence:'TTTTTTTT'}},{...base,state:{...base.state,genome:'hg38'},sourceData:{...base.state,genome:'hg38'},hasEvidenceIntent:true,evidenceTracks:[{id:'loaded',kind:'genes',features:[]}] }];
 for(const context of cases){for(const value of [null,result(base),{...result(context),source:{...result(context).source,domain:'reference'}},{...result(context),primers:{candidates:[{id:'transcript',coordinateDomain:'transcript',start:0,end:3}],templateContext:null}}]){
  freeze(context);freeze(value);const actual=projectEvidenceData(context,value);assert.deepEqual(actual,originalEvidence(context,value));
  for(const matchingOverview of [null,{size:1000,truncated:true,warnings:['partial'],genes:[{start:5,end:8}],bins:[{start:0,end:100,coverage:0}]}]){const o={state:context.state,wideTrackView:true,matchingOverview};assert.deepEqual(projectOverviewTracks(actual,o),originalOverview(actual,o));}
 }}
});
test('publisher rejects stale owner/source/replay, preserves immediate snapshots and invalidates queued ready updates',()=>{
 const c=fixture();let context=publicationContext(c),present=null;const deferred=[];const publisher=createAutomaticPublisher({readContext:()=>context,setPresentation:update=>{present=update(present);},transition:fn=>deferred.push(fn)});const a=result(c);
 publisher.publish(a,'ready');assert.equal(present,null);assert.equal(publisher.getLatest('w'),a);
 const captured=captureAutomaticEvidence(publisher,'w',c,{state:c.state,wideTrackView:false});assert.equal(captured.automatic,a);assert.equal(captured.evidence.tracks.find(t=>t.id==='automatic-motifs').features[0].start,101);
 publisher.publish(null,'pending');deferred.shift()();assert.equal(present,null);assert.equal(publisher.getLatest('w'),null);
 context={...context,owner:'b'};publisher.publish(a,'ready');assert.equal(deferred.length,0);
 const b={...a,owner:'b'};publisher.publish(b,'ready');context={...context,sequence:'changed'};deferred.shift()();assert.equal(present,null,'source change rejects delayed presentation');
 assert.equal(publisher.getLatest('b'),b,'owned historical snapshot keeps original source metadata');assert.equal(publisher.getLatest('w'),null);
 context={...context,historyIndex:3};publisher.publish({...b,source:{...b.source,sequence:'changed'}},'ready');assert.equal(deferred.length,0);
});
test('valid spliced primers and saved/evidence/automatic collisions preserve exact prior projection and ordering',async()=>{
 const c=fixture();c.state={...c.state,genome:'hg38',sequence:'ACGTACGTACGT',reference:'ACGTACGTACGT',end:112};c.state.sequenceRevision={...sequenceRevision({...c.state,sequenceRevision:undefined}),id:'r'};c.sourceData=c.state;
 const record={manifest:finishAnalysisRun(await createAnalysisRun({module:'motif',input:{sequence:c.state.sequence},state:c.state,workspaceId:'w'})),result:{hits:[{start:0,end:4,strand:'+',sequence:'ACGT'}]}};
 const [saved]=resultLayers(record,c.state);assert.ok(saved);c.analyses=[record];c.hasEvidenceIntent=true;
 c.sourceData={...c.state,tracks:[...c.state.tracks,{id:saved.id,features:[]},{id:'automatic-motifs',features:[]}]};
 c.evidenceTracks=[{id:saved.id,features:[{start:101,end:102,name:'replacement'}]},{id:'automatic-motifs',features:[]}];
 const templateContext=assembleTranscriptTemplate(c.state,{id:'tx',strand:'+',exons:[{start:100,end:104},{start:108,end:112}]});assert.equal(templateContext.status,'ready');
 for(const domain of ['project','reference']){
  const value={...result(c),source:{...result(c).source,domain},primers:{templateContext,candidates:[{id:'pair',coordinateDomain:'transcript',forward:{start:2,end:6},reverse:{start:5,end:8},amplicon:{start:2,end:8}}]}};
  freeze(value);const actual=projectEvidenceData(freeze(c),value);assert.deepEqual(actual,originalEvidence(c,value));
  assert.deepEqual(actual.tracks.find(t=>t.id==='automatic-primers').features.filter(f=>f.part==='forward').map(f=>[f.start,f.end]),[[102,104],[108,110]]);
  assert.equal(actual.tracks.find(t=>t.id===saved.id),c.evidenceTracks[0]);assert.equal(actual.tracks.filter(t=>t.id==='automatic-motifs').length,1);
 }
});
test('draft, recovered, reference and rebound revisions are exact; source-version changes invalidate a queued ready update',()=>{
 let context,present=null;const queue=[];const publisher=createAutomaticPublisher({readContext:()=>context,setPresentation:f=>{present=f(present);},transition:f=>queue.push(f)});
 for(const [domain,revision,sourceVersion] of [['project','draft-id',null],['project','initial',null],['reference','initial','release-1'],['project','canonical-id',null]]){
  const a=result(fixture());a.source={...a.source,domain,revision,sourceVersion};context={...publicationContext(fixture()),domain,revision,sourceVersion};publisher.publish(a,'ready');assert.equal(publisher.getLatest('w'),a);queue.shift()();assert.equal(present,a);
 }
 const a={...result(fixture()),source:{...result(fixture()).source,sourceVersion:'release-1'}};context={...publicationContext(fixture()),sourceVersion:'release-1'};publisher.publish(a,'ready');const before=present;context={...context,sourceVersion:'release-2'};queue.shift()();assert.equal(present,before);publisher.publish(a,'ready');assert.equal(queue.length,0);
 const c=fixture();c.state={...c.state,sourceVersion:'release-2'};c.sourceData=c.state;const archive=captureAutomaticEvidence(publisher,'w',c,{state:c.state,wideTrackView:false});assert.equal(archive.automatic,a,'historical snapshot keeps original release');assert.equal(archive.automatic.source.sourceVersion,'release-1');assert.ok(!archive.evidence.tracks.some(t=>t.id.startsWith('automatic-')),'old release never becomes active new-release export evidence');
});
test('real React interrupted transition preserves urgent clear/new owner and coherent export before presentation',async()=>{
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;let context=publicationContext(fixture()),publisher,committed=null,blocked=true,release;const wait=new Promise(resolve=>release=resolve),canvas={width:10,height:10},root=createRoot(canvas);
 function View({value}){if(value?.id==='a'&&blocked)throw wait;useLayoutEffect(()=>{committed=value;},[value]);return null;}
 function Harness(){const [value,setValue]=useState(null);const [pub]=useState(()=>createAutomaticPublisher({readContext:()=>context,setPresentation:setValue,transition:startTransition}));publisher=pub;return React.createElement(Suspense,{fallback:null},React.createElement(View,{value}));}
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Harness)));
  const c=fixture(),a=result(c,'a');await act(async()=>publisher.publish(a,'ready'));assert.equal(committed,null);const archive=captureAutomaticEvidence(publisher,'w',c,{state:c.state,wideTrackView:false});assert.equal(archive.automatic,a);assert.ok(archive.evidence.tracks.some(t=>t.id==='automatic-motifs'));
  await act(async()=>{context={...context,owner:'new',sequence:'TTTTTTTT'};publisher.publish(null,'pending');});assert.equal(publisher.getLatest('w'),null);
  const b={...a,id:'b',owner:'new',source:{...a.source,sequence:'TTTTTTTT'}};await act(async()=>publisher.publish(b,'ready'));assert.equal(committed,b);blocked=false;await act(async()=>release());assert.equal(committed,b,'old suspended transition cannot overwrite newer ready');
 }finally{await act(async()=>root.unmount());}
});
test('suspended React update rechecks a changed source release without relying on a new worker result',async()=>{
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;let context={...publicationContext(fixture()),sourceVersion:'one'},publisher,refresh,committed=null,blocked=true,release;const wait=new Promise(r=>release=r),canvas={width:10,height:10},root=createRoot(canvas);
 function View({value}){if(value&&blocked)throw wait;useLayoutEffect(()=>{committed=value;},[value]);return null;}
 function Harness(){const [value,setValue]=useState(null),[,tick]=useState(0);refresh=()=>tick(x=>x+1);const [pub]=useState(()=>createAutomaticPublisher({readContext:()=>context,setPresentation:setValue,transition:startTransition}));publisher=pub;useLayoutEffect(()=>pub.reconcileContext());return React.createElement(Suspense,{fallback:null},React.createElement(View,{value}));}
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Harness)));
  const a=result(fixture());a.source.sourceVersion='one';await act(async()=>publisher.publish(a,'ready'));assert.equal(committed,null);
  await act(async()=>{context={...context,sourceVersion:'two'};refresh();});blocked=false;await act(async()=>release());assert.equal(committed,null);
 }finally{await act(async()=>root.unmount());}
});

test('original projection provenance captures exact first source-track read without extra getter access',()=>{
 const base=fixture(),first=base.state.tracks,later=[];let reads=0;const sourceData={...base.state};Object.defineProperty(sourceData,'tracks',{enumerable:false,get(){reads++;return reads===1?first:later;}});
 const output=projectEvidenceData({...base,sourceData},null);assert.equal(reads,1,'metadata must not repeat the original first tracks read');assert.equal(readOriginalEvidenceProjectionOrigin(output.tracks).sourceTracks.deref(),first);assert.equal(output.tracks[0],first[0]);
});

test('original projection metadata cannot invoke or certify arbitrary state-tracks getter',()=>{
 const base=fixture(),tracks=base.state.tracks,state={...base.state};let reads=0;Object.defineProperty(state,'tracks',{enumerable:false,get(){reads++;return tracks;}});const output=projectEvidenceData({...base,state},null);
 assert.equal(reads,0,'original mapping never reads state.tracks; metadata must inspect only its own data descriptor');assert.equal(readOriginalEvidenceProjectionOrigin(output.tracks).stateTracks,null);
});
