import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useSelectedEvidenceDependency} from '../src/use-selected-evidence-dependency.js';
import {createEvidenceDependencySource,bindSelectedEvidenceRecord,EVIDENCE_DEPENDENCY_SOURCE} from '../shared/evidence-selected-source.js';
import {createEvidenceResourceLedger} from '../shared/evidence-resource-ledger.js';
import {createSelectionIntent} from '../shared/selection-intent.js';

test('actual committed selected routing survives neutral renders and retires source selection actor ABA before React',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT,zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0},sessionToken={},ledger=createEvidenceResourceLedger({actorId:'actor',sessionToken,isCurrent:()=>true,capacity:zero,foregroundReserve:zero}),selectionIntent=createSelectionIntent();let sourceReceipt=0,current,root;
 const make=(id,hub)=>{const intent={id,source:'UCSC',assembly:'hg38',catalogId:'catalog',sourceTrack:'provider',hubUrl:hub},token=createEvidenceDependencySource({intent,assembly:'hg38',workspaceId:'workspace',actorId:'actor',sessionToken,ledger,isCurrent:()=>true,readScope:{workspaceId:'workspace',isCurrent:()=>true},sourceOwner:{isCurrent:()=>sourceReceipt===0}});return bindSelectedEvidenceRecord({id:'same-row',track:id,start:10,end:20},{[EVIDENCE_DEPENDENCY_SOURCE]:token});};
 const a=make('alias-A','https://a.test/hub'),b=make('alias-B','https://b.test/hub');let props={selected:a,selectionIntent,actorId:'actor',sessionToken,workspaceId:'workspace',isCurrent:()=>true};
 const select=selectionIntent.wrap(selected=>{props={...props,selected};});
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Probe)));};
 function Probe(){current=useSelectedEvidenceDependency(props);return null;}
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;const canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await render({});const original=current;assert.ok(original);assert.equal(original.isCurrent(),true);await render({view:{center:999,span:100}});assert.equal(current,original);
  select(b);assert.equal(original.isCurrent(),false,'selection setter invalidates before React queues replacement');await render({});const selectedB=current;assert.equal(selectedB.isCurrent(),true);assert.notDeepEqual(selectedB.sourceKeys,original.sourceKeys);
  select(a);assert.equal(selectedB.isCurrent(),false);await render({});const replacement=current;assert.equal(replacement.isCurrent(),true);assert.notEqual(replacement.token,original.token);assert.equal(original.isCurrent(),false);
  sourceReceipt++;assert.equal(replacement.isCurrent(),false,'source receipt invalidates before React');await render({});assert.equal(current,null,'retired old selection is removed, never rebound to latest catalogue');assert.equal(replacement.isCurrent(),false);
  await render({actorId:'other'});assert.equal(current,null);await render({actorId:'actor'});assert.equal(current,null,'source retirement cannot revive through actor ABA');
  select(JSON.parse(JSON.stringify(a)));await render({});assert.equal(current,null,'resumed public JSON remains inspectable but cannot claim priority');
 }finally{if(root)await act(async()=>root.unmount());ledger.dispose();if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});
