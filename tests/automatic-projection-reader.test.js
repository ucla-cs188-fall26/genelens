import test from 'node:test';
import assert from 'node:assert/strict';
import {createAutomaticProjectionReader} from '../shared/automatic-projection-reader.js';
import {originalEvidence} from './fixtures/automatic-projection-before.js';
import {assembleTranscriptTemplate} from '../shared/transcript-primers.js';
import {sequenceRevision} from '../shared/coordinate-model.js';
import React,{act,memo,useState} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {Group} from 'three';
function freeze(x){if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.freeze(x);Object.values(x).forEach(freeze);}return x;}
function fixture(){const state={genome:'hg38',chrom:'chr1',start:100,end:112,sequence:'ACGTACGTACGT',reference:'ACGTACGTACGT',tracks:[{id:'automatic-motifs',features:[{start:100,end:101,value:0}]},{id:'measured',features:[{start:100,end:102,value:-2}]}]};state.sequenceRevision={...sequenceRevision(state),id:'r'};const context={state,sourceData:state,workspaceId:'w',historyIndex:null,draftPending:false,analyses:[],hasEvidenceIntent:true,evidenceTracks:[{id:'automatic-motifs',features:[]}]};const source={genome:state.genome,chrom:state.chrom,start:100,sequence:state.sequence,revision:'r',domain:'project',sourceVersion:'v1'};return {context,result:{owner:'w',source,motifs:{hits:[{id:'m',start:1,end:3}],capped:true},orfs:{candidates:[{id:'o',start:2,end:5}]},guides:{candidates:[]},primers:{candidates:[]}}};}
const automatic=data=>data.tracks.find(t=>t.id==='automatic-motifs');
test('retained layers reuse exact projected references while merges/order remain fresh',()=>{
 const {context,result}=fixture(),read=createAutomaticProjectionReader();freeze(context);freeze(result);
 const a=read(context,result),b=read({...context}, {...result,selection:{range:{start:3,end:4}}});
 assert.deepEqual(b,originalEvidence(context,result));assert.notEqual(a,b);assert.notEqual(a.tracks,b.tracks);
 for(let i=0;i<a.tracks.length;i++)assert.equal(a.tracks[i],b.tracks[i]);
 assert.equal(a.tracks[1],context.state.tracks[1]);assert.deepEqual(a.tracks.map(t=>t.id),['automatic-motifs','measured','automatic-orfs','automatic-guides','automatic-primers']);
 const changed={...result,motifs:{...result.motifs,hits:[{id:'new',start:4,end:6}]}};
 const c=read(context,changed);assert.notEqual(automatic(c),automatic(b));assert.equal(c.tracks[2],b.tracks[2]);assert.deepEqual(c,originalEvidence(context,changed));
 const independent=createAutomaticProjectionReader()(context,changed);assert.notEqual(automatic(c),automatic(independent));
});
test('source identity/metadata and owner changes invalidate; removed/ineligible layers release previous entries',()=>{
 const {context,result}=fixture(),read=createAutomaticProjectionReader();freeze(context);freeze(result);
 let previous=automatic(read(context,result));
 for(const source of [{...result.source},{...result.source,sourceVersion:'v2'},{...result.source,revision:'r2'},{...result.source,coverage:{partial:true}}]){
  const next={...result,source},actual=read(context,next);assert.deepEqual(actual,originalEvidence(context,next));assert.notEqual(automatic(actual),previous);previous=automatic(actual);
 }
 const ownerResult={...result,owner:'other'},ownerContext={...context,workspaceId:'other'};
 const own=read(ownerContext,ownerResult);assert.deepEqual(own,originalEvidence(ownerContext,ownerResult));assert.notEqual(automatic(own),previous);
 for(const [c,r]of [[context,null],[context,{...result,motifs:null}],[{...context,historyIndex:0},result],[{...context,draftPending:true},result],[{...context,workspaceId:'foreign'},result],[context,{...result,source:{...result.source,sequence:'T'}}]]){
  const before=automatic(read(context,result));assert.deepEqual(read(c,r),originalEvidence(c,r));assert.notEqual(automatic(read(context,result)),before,'a removed or ineligible layer must not survive in dormant cache');
 }
});
test('valid spliced primers preserve project/reference mapping and source changes',()=>{
 const {context,result}=fixture(),read=createAutomaticProjectionReader();
 const templateContext=assembleTranscriptTemplate(context.state,{id:'tx',strand:'+',exons:[{start:100,end:104},{start:108,end:112}]});assert.equal(templateContext.status,'ready');
 for(const domain of ['project','reference']){
  const value={...result,source:{...result.source,domain},primers:{templateContext,candidates:[{id:'p',coordinateDomain:'transcript',forward:{start:2,end:6},reverse:{start:5,end:8},amplicon:{start:2,end:8}}]}};
  freeze(value);freeze(context);const actual=read(context,value);assert.deepEqual(actual,originalEvidence(context,value));
  const primer=actual.tracks.find(t=>t.id==='automatic-primers');assert.deepEqual(primer.features.filter(f=>f.part==='forward').map(f=>[f.start,f.end]),[[102,104],[108,110]]);
  assert.equal(read(context,{...value}).tracks.find(t=>t.id==='automatic-primers'),primer);
 }
});
test('actual partial shape retains motif identity while omitted layers disappear and warm collisions update',()=>{
 const {context,result}=fixture(),read=createAutomaticProjectionReader();freeze(context);freeze(result);
 const full=read(context,result),partial=freeze({owner:result.owner,source:result.source,motifs:result.motifs,orfs:result.orfs,presentation:{status:'partial-pending',selection:{status:'pending',range:{start:3,end:4}}}});
 const reduced=read(context,partial);assert.deepEqual(reduced,originalEvidence(context,partial));
 assert.equal(automatic(reduced),automatic(full));assert.ok(!reduced.tracks.some(t=>t.id==='automatic-guides'||t.id==='automatic-primers'));
 const restored=read(context,result);assert.equal(automatic(restored),automatic(full));
 for(const id of ['automatic-guides','automatic-primers'])assert.notEqual(restored.tracks.find(t=>t.id===id),full.tracks.find(t=>t.id===id));
 const changed=freeze({...context,sourceData:{...context.sourceData,tracks:[{id:'first',features:[]},...context.sourceData.tracks,{id:'new-measured',features:[{start:102,end:103,value:7}]}]},evidenceTracks:[{id:'automatic-motifs',features:[{start:101,end:102,name:'collision'}]},{id:'measured',features:[{start:100,end:102,value:-8}]}]});
 const actual=read(changed,partial);assert.deepEqual(actual,originalEvidence(changed,partial));
 assert.equal(automatic(actual),automatic(full));assert.equal(actual.tracks.find(t=>t.id==='measured'),changed.evidenceTracks[1]);
 const absent=read(changed,{...partial,motifs:null});assert.deepEqual(absent,originalEvidence(changed,{...partial,motifs:null}));
 assert.equal(automatic(absent),changed.evidenceTracks[0],'removing prediction reveals current imported collision, not old cached prediction');
});
test('mounted memo consumer skips retained layer but updates changed layers and removal',async()=>{
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 extend({Group});
 const {context,result}=fixture(),renders=new Map(),canvas={width:10,height:10},root=createRoot(canvas);
 const Lane=memo(function Lane({track}){renders.set(track.id,(renders.get(track.id)||0)+1);return React.createElement('group',{name:track.id,userData:{track}});});
 function Harness({context,value}){const [read]=useState(createAutomaticProjectionReader);return React.createElement(React.Fragment,null,read(context,value).tracks.map(track=>React.createElement(Lane,{key:track.id,track})));}
 let store;
 const draw=(c,value)=>act(async()=>{store=root.render(React.createElement(Harness,{context:c,value}));});
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});
  await draw(context,result);assert.equal(renders.get('automatic-motifs'),1);
  const partial={owner:result.owner,source:result.source,motifs:result.motifs,orfs:result.orfs,presentation:{status:'partial-pending',selection:{status:'pending',range:{start:3,end:4}}}};
  await draw({...context},partial);assert.equal(renders.get('automatic-motifs'),1);
  assert.ok(!store.getState().scene.getObjectByName('automatic-guides'),'omitted layer is removed from actual scene');
  await draw(context,{...partial,motifs:{...partial.motifs,hits:[{id:'changed',start:4,end:5}]}});
  assert.equal(renders.get('automatic-motifs'),2);
  assert.equal(store.getState().scene.getObjectByName('automatic-motifs').userData.track.features[0].id,'changed');
  await draw({...context,historyIndex:0},result);
  assert.equal(store.getState().scene.getObjectByName('automatic-motifs').userData.track,context.state.tracks[0],'replay restores original measured collision immediately');
 }finally{await act(async()=>root.unmount());}
});
