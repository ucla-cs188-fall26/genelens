import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {initialState,applyAction} from '../shared/model.js';
function stateWithPin(){const loaded=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'SIMULATED-labels',start:1000,sequence:'AACCGG',source:'SIMULATED',tracks:[]}});return applyAction(loaded,{id:'last-pin',userId:'actor',type:'annotation',payload:{kind:'pin',start:6,end:6,label:'Last boundary'}});}
test('actual note header and manager roster share the working sequence boundary description',async()=>{
 const state=stateWithPin(),annotation=state.annotations[0],before=structuredClone(state),prior=globalThis.localStorage;
 globalThis.localStorage={getItem:()=>null,setItem(){},removeItem(){}};
 try{
  await mountedChrome('AnchoredNoteEditor',{annotation,sequenceLength:state.sequence.length,readOnly:true,onClose(){},onError(){},onSave:async()=>annotation},async({env})=>{
   assert.match(chromeText(env.output),/Project boundary.*after the last base.*6/);
  },{componentExport:'AnchoredNoteEditor'});
  await mountedChrome('AnnotationManager',{state,range:{start:0,end:1},readOnly:true,onAction(){},onFocus(){},onError(){}},async({env})=>{
   assert.match(chromeText(env.output),/Project boundary.*after the last base.*6/);
  },{componentExport:'AnnotationManager'});
  const metadataOnly={...state};delete metadataOnly.sequence;
  await mountedChrome('AnnotationManager',{state:metadataOnly,range:{start:0,end:0},readOnly:true,onAction(){},onFocus(){},onError(){}},async({env})=>{
   assert.match(chromeText(env.output),/Last boundary/);
   assert.match(chromeText(env.output),/Project boundary/);
  },{componentExport:'AnnotationManager'});
  assert.deepEqual(state,before);
 }finally{if(prior===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior;}
});
