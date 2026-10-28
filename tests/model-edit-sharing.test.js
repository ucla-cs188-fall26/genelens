import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {applyAction,initialState} from '../shared/model.js';
import {createAnchor} from '../shared/coordinate-model.js';

const url=new URL('../shared/model.js',import.meta.url);
const source=await readFile(url,'utf8');
const needle="['browse', 'view', 'selection', 'overlay', 'edit', 'annotation', 'freeformAnnotation', 'removeFreeformAnnotation', 'removeAnnotation', 'updateAnnotation', 'restoreAnnotation']";
assert.equal(source.split(needle).length,2,'Oracle must replace exactly one production clone decision');
const original=source.replace(needle,"['browse', 'view', 'selection', 'overlay', 'annotation', 'freeformAnnotation', 'removeFreeformAnnotation', 'removeAnnotation', 'updateAnnotation', 'restoreAnnotation']")
 .replace(/from (['"])(\.\/[^'"]+)\1/g,(_match,_quote,path)=>`from '${new URL(path,url).href}'`);
const {applyAction:oldApply}=await import('data:text/javascript;base64,'+Buffer.from(original).toString('base64'));
function freeze(value){if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.freeze(value);Object.values(value).forEach(freeze);}return value;}
function fixture(){
 const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'test',start:100,sequence:'ACGT'.repeat(20),tracks:[{id:'signal',scaleLock:{min:-5,max:10},provenance:{release:'1'},features:[{id:'f',start:102,end:130,value:-8,details:{original:'retained'}}]}]}});
 state.annotations=[{id:'a',start:3,end:20,label:'target',anchor:createAnchor(state,{start:3,end:20})}];
 state.selection={kind:'interval',start:4,end:10};
 state.analyses=[{id:'run',input:{sequence:'AAAA'},result:{score:42}}];
 state.sourceManifest={version:'v1',source:'test'};
 return state;
}
test('edit copy-on-write equals old deep-clone reducer across exact mapped geometry and histories',()=>{
 for(const reverse of [false,true]){
  let state=fixture();if(reverse)state.sequenceRevision={...state.sequenceRevision,segments:state.sequenceRevision.segments.map(segment=>({...segment,orientation:'-'}))};
  const edits=[{start:5,end:6,sequence:'T'},{start:10,end:10,sequence:'GG'},{start:2,end:8,sequence:''},{start:0,end:3,sequence:'NNNN'},{start:4,end:6,sequence:'CA',restoreSegments:[{id:'restored',offset:2,length:2,referenceStart:105,orientation:'-'}],restoreAnnotations:[{id:'a',start:1,end:3,anchor:createAnchor(state,{start:1,end:3})}]}];
  for(const [i,payload]of edits.entries()){
   const before=structuredClone(state);freeze(state);freeze(payload);const event=freeze({id:`edit-${i}`,type:'edit',payload});
   const next=applyAction(state,event);assert.deepEqual(next,oldApply(state,event));assert.deepEqual(state,before);
   assert.notEqual(next,state);assert.notEqual(next.tracks,state.tracks);assert.notEqual(next.tracks[0].features,state.tracks[0].features);assert.notEqual(next.tracks[0].features[0].mappedSegments,state.tracks[0].features[0].mappedSegments);
   assert.notEqual(next.annotations,state.annotations);assert.notEqual(next.sequenceRevision,state.sequenceRevision);assert.notEqual(next.selection,state.selection);
   for(const key of ['view','analyses','sourceManifest','trackIntents'])assert.equal(next[key],state[key],`${key} is intentionally immutable/shared`);
   assert.equal(next.tracks[0].provenance,state.tracks[0].provenance);assert.equal(next.tracks[0].features[0].details,state.tracks[0].features[0].details);
   state=next;
  }
 }
});
test('subsequent mutating reducer actions isolate shared prior state; invalid edits do not mutate',()=>{
 const state=freeze(fixture()),next=freeze(applyAction(state,{id:'edit',type:'edit',payload:{start:5,end:6,sequence:'A'}}));
 const before=structuredClone(next);const changed=applyAction(next,{id:'run2',type:'analysis',payload:{kind:'motif',input:{},result:{score:7}}});assert.notEqual(changed.analyses,next.analyses);assert.deepEqual(next,before);
 for(const payload of [{start:-1,end:1,sequence:'A'},{start:0,end:1000,sequence:''},{start:0,end:0,sequence:'!'}])assert.throws(()=>applyAction(next,{type:'edit',payload}));
 assert.deepEqual(next,before);
});
test('seeded mixed-edit chain retains exact old geometry, tombstones and original metadata',()=>{
 let state=fixture(),seed=123456;
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
 for(let i=0;i<80;i++){
  const start=random()%(state.sequence.length+1),removed=Math.min(random()%5,state.sequence.length-start),added=random()%5;
  const event=freeze({id:`mixed-${i}`,type:'edit',payload:{start,end:start+removed,sequence:'ACGT'.repeat(2).slice(0,added)}});
  freeze(state);const next=applyAction(state,event);assert.deepEqual(next,oldApply(state,event));state=next;
 }
});
