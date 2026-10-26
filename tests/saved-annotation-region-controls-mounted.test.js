import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {useSavedRegionScope} from '../src/use-saved-region-scope.js';
const region={genome:'hg38',chrom:'chr11',start:20,sequence:'ACGT',annotations:[{label:'Original annotation'}]};
const button=(env,label)=>env.nativeNodes().find(node=>node.tag==='button'&&chromeText(node)===label);
test('saved region inspection stages exact retained copy and framing as distinct explicit actions',()=>{
 let copies=0,frames=0;const scope={isCurrent:(index,value)=>index===0&&value===region,readAvailability:()=>({canCopy:true,canFrame:false})};
 return mountedChrome('SavedAnnotationRegions',{regions:[region],scope,onCopy:value=>{assert.equal(value.region,region);assert.equal(value.scope,scope);copies++;},onFrame:()=>frames++},async({env})=>{
  assert.ok(env.nativeNodes().some(node=>node.tag==='strong'&&chromeText(node)==='hg38 · chr11:21'));
  assert.ok(env.nativeNodes().some(node=>node.tag==='small'&&chromeText(node)==='Original annotation'));
  assert.equal(button(env,'Create editable copy'),undefined);await act(async()=>button(env,'Inspect retained region').props.onClick());
  assert.equal(copies,0);assert.equal(button(env,'Frame matching working DNA').props.disabled,true);assert.equal(button(env,'Create editable copy').props.disabled,false);
  await act(async()=>button(env,'Create editable copy').props.onClick());assert.equal(copies,1);assert.equal(frames,0);
 });
});
test('stale captured saved-region button cannot invoke a current replacement source',()=>{
 let current=true,copies=0;const scope={isCurrent:()=>current,readAvailability:()=>({canCopy:true,canFrame:true})};
 return mountedChrome('SavedAnnotationRegions',{regions:[region],scope,onCopy:()=>copies++},async({env})=>{
  await act(async()=>button(env,'Inspect retained region').props.onClick());const copy=button(env,'Create editable copy');current=false;
  await act(async()=>copy.props.onClick());assert.equal(copies,0);
 });
});
test('retained unknown request offers recovery explicitly and cannot create a fresh original',()=>{
 let recovered;const scope={isCurrent:()=>true,isOwnerCurrent:()=>true,readOriginal:()=>({status:'retained',canRecover:true,index:8,revision:4,sequenceRevisionId:'original-sequence-revision'}),readAvailability:()=>({canCopy:false,canFrame:false,reason:'Recover the original request.'})};
 return mountedChrome('SavedAnnotationRegions',{regions:[region],scope,onCopy:value=>{recovered=value;}},async({env})=>{
  await act(async()=>button(env,'Inspect retained region').props.onClick());assert.equal(button(env,'Create editable copy').props.disabled,true);
  await act(async()=>button(env,'Recover original copy request').props.onClick());assert.equal(recovered.recover,true);assert.equal(recovered.region,undefined);assert.equal(recovered.index,undefined);
 });
});
test('unavailable original adapter before verified actor remains inspectable with disabled copy controls',()=>{
 const work={state:{genome:'custom',annotationLibrary:[region]}};
 return mountedChrome('SavedAnnotationRegions',{regions:[region]},async({env})=>{
  await act(async()=>button(env,'Inspect retained region').props.onClick());assert.equal(button(env,'Create editable copy').props.disabled,true);
 },{useProps:props=>({...props,scope:useSavedRegionScope({work,documentState:work.state,historyIndex:null,isCurrent:()=>true,original:null})})});
});
