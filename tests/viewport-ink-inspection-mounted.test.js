import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {initialState,applyAction} from '../shared/model.js';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {viewportInkLocationAvailability} from '../shared/viewport-ink-inspection.js';

function recordedInk(count=7){let state=initialState();for(let index=0;index<count;index++)state=applyAction(state,{id:`ink-${index}`,type:'freeformAnnotation',userId:'actor-A',payload:{color:'#123456',label:'',points:[[.1,.2],[.8,.9]],anchor:{genome:'custom',chrom:'local',sceneLevel:'sequence',center:100+index,span:72}}});return state.freeformAnnotations;}
const buttons=env=>env.nativeNodes().filter(node=>node.tag==='button');
const label=node=>node.props['aria-label']||node.props.children;
const click=async node=>{assert.ok(node);assert.notEqual(node.props.disabled,true);await act(async()=>node.props.onClick({currentTarget:node}));};
const preview=env=>env.nativeNodes().find(node=>node.tag==='polyline');

test('actual saved-ink tail retains original removal and order before requiring read-only Inspect',async()=>{
 const annotations=recordedInk(),original=structuredClone(annotations),removed=[],scope={owner:{},isCurrent:()=>true};
 await mountedChrome('ViewportInkList',{annotations,workspaceId:'A',userId:'actor-A',inspectionScope:scope,onRemove:id=>removed.push(id)},async({env})=>{
  assert.deepEqual(buttons(env).filter(node=>node.props['aria-label']?.startsWith('Remove freeform annotation')).map(node=>node.props['aria-label']),Array.from({length:6},(_,index)=>`Remove freeform annotation ink-${6-index}`));
  const older=buttons(env).find(node=>node.props.children==='Older viewport annotations');assert.ok(older);await act(async()=>older.props.onClick());
  assert.ok(buttons(env).some(node=>node.props['aria-label']==='Remove freeform annotation ink-0'));assert.deepEqual(removed,[]);assert.deepEqual(annotations,original);
  const inspect=buttons(env).find(node=>node.props['aria-label']==='Inspect Viewport stroke 1 (saved mark 1)');assert.ok(inspect,'original S11 requires an actual read-only inspection action for the retained tail');
  await act(async()=>inspect.props.onClick({currentTarget:inspect}));
  const preview=env.nativeNodes().find(node=>node.tag==='polyline');assert.ok(preview,'inspection must render the actual retained point preview');assert.equal(preview.props.points,'0.1,0.2 0.8,0.9');
  assert.deepEqual(removed,[]);assert.deepEqual(annotations,original);
 });
});

test('same-label and duplicate-ID marks inspect exact original occurrences, including all 1024 points',async()=>{
 const a=recordedInk(1)[0],points=Array.from({length:1024},(_,index)=>[index/1023,(1023-index)/1023]),annotations=[{...a,label:'Same mark'},{...a,label:'Same mark',points}],original=structuredClone(annotations),removed=[];
 await mountedChrome('ViewportInkList',{annotations,workspaceId:'A',userId:'actor-A',inspectionScope:{owner:{},isCurrent:()=>true},onRemove:id=>removed.push(id)},async({env})=>{
  assert.equal(buttons(env).filter(node=>node.props['aria-label']==='Remove freeform annotation ink-0').length,2);
  await click(buttons(env).find(node=>label(node)==='Inspect Same mark (saved mark 2)'));assert.equal(preview(env).props.points,points.map(point=>point.join(',')).join(' '));
  await click(buttons(env).find(node=>label(node)==='Inspect Same mark (saved mark 1)'));assert.equal(preview(env).props.points,'0.1,0.2 0.8,0.9');assert.deepEqual(annotations,original);assert.deepEqual(removed,[]);
 });
});

test('canonical neutral list clones preserve selection and retained current row callbacks; unknown clones retire',async()=>{
 const owner={},annotations=recordedInk(2),scope={owner,isCurrent:()=>true};
 await mountedChrome('ViewportInkList',{annotations,workspaceId:'A',userId:'actor-A',inspectionScope:scope},async({env,render})=>{
  const node=buttons(env).find(node=>label(node)==='Inspect Viewport stroke 1 (saved mark 1)'),retained=node.props.onClick;
  await render({annotations:structuredClone(annotations),inspectionScope:{...scope}});await act(async()=>retained({currentTarget:node}));assert.equal(preview(env).props.points,'0.1,0.2 0.8,0.9');
  await render({annotations:structuredClone(annotations)});assert.ok(preview(env));
  const unknown={...annotations[0],points:[[NaN,.2],[.8,.9]],extra:'recorded unknown'};await render({annotations:[unknown]});await click(buttons(env).find(node=>label(node)==='Inspect Viewport stroke 1 (saved mark 1)'));assert.equal(preview(env),undefined);
  assert.ok(env.nativeNodes().some(node=>node.tag==='p'&&String(node.props.children).includes('outside the recorded normalized viewport')));
  await render({annotations:[structuredClone(unknown)]});assert.equal(env.nativeNodes().filter(node=>node.props['aria-label']==='Saved viewport ink inspection').length,0);
 });
});

test('readonly and historical inspection has no removal or navigation on arrival; current compatible restore is explicit',async()=>{
 const annotations=recordedInk(1),removed=[],restored=[];
 await mountedChrome('ViewportInkList',{annotations,workspaceId:'A',userId:'actor-A',isLive:false,readOnly:true,inspectionScope:{owner:{},isCurrent:()=>true},onRemove:id=>removed.push(id),readRestoreAvailability:record=>viewportInkLocationAvailability(record,{genome:'custom',chrom:'local'}),onRestoreSavedView:(record,index)=>restored.push({record,index})},async({env})=>{
  assert.equal(buttons(env).find(node=>label(node)==='Remove freeform annotation ink-0').props.disabled,true);
  await click(buttons(env).find(node=>label(node)==='Inspect Viewport stroke 1 (saved mark 1)'));assert.ok(preview(env));assert.deepEqual(removed,[]);assert.deepEqual(restored,[]);
  assert.ok(env.nativeNodes().some(node=>node.tag==='p'&&node.props.children==='Camera orientation was not stored with this mark.'));
  await click(buttons(env).find(node=>label(node)==='Restore saved view location'));assert.equal(restored.length,1);assert.ok(restored[0].record===annotations[0],'restore must receive the literal retained record');assert.equal(restored[0].index,0);assert.deepEqual(removed,[]);
 });
});

test('retired parent epoch rejects held Inspect before React, and owner/occurrence replacement rejects old Close',async()=>{
 const annotations=recordedInk(1),owner={};let epoch=0;
 await mountedChrome('ViewportInkList',{annotations,workspaceId:'A',userId:'actor-A',inspectionScope:{owner,isCurrent:()=>epoch===0}},async({env,render})=>{
  const old=buttons(env).find(node=>label(node)==='Inspect Viewport stroke 1 (saved mark 1)');epoch=2;await click(old);assert.equal(preview(env),undefined);
  await render({inspectionScope:{owner:{},isCurrent:()=>true}});await click(buttons(env).find(node=>label(node)==='Inspect Viewport stroke 1 (saved mark 1)'));
  const close=buttons(env).find(node=>label(node)==='Close ink inspection').props.onClick;await render({inspectionScope:{owner:{},isCurrent:()=>true}});await click(buttons(env).find(node=>label(node)==='Inspect Viewport stroke 1 (saved mark 1)'));await act(async()=>close());assert.ok(preview(env),'literal old Close cannot adopt the fresh inspection');
  const retainedNode=buttons(env).find(node=>label(node)==='Inspect Viewport stroke 1 (saved mark 1)'),retained=retainedNode.props.onClick;await render({annotations:[{...annotations[0],points:[[.3,.4],[.5,.6]]}]});await act(async()=>retained({currentTarget:retainedNode}));assert.equal(preview(env),undefined);
 });
});

test('restore rechecks after its availability reader, and a held restore does not block readonly inspection',async()=>{
 const annotations=recordedInk(2),owner={};let allowed=true,held,reject,calls=0,retire=false;
 await mountedChrome('ViewportInkList',{annotations,workspaceId:'A',userId:'actor-A',inspectionScope:{owner,isCurrent:()=>allowed},readRestoreAvailability:()=>{if(retire)allowed=false;return {enabled:true};},onRestoreSavedView:()=>{calls++;return new Promise((yes,no)=>{reject=no;});}},async({env,render})=>{
  await click(buttons(env).find(node=>label(node)==='Inspect Viewport stroke 1 (saved mark 1)'));retire=true;await click(buttons(env).find(node=>label(node)==='Restore saved view location'));assert.equal(calls,0);
  retire=false;allowed=true;await render({});const restore=buttons(env).find(node=>label(node)==='Restore saved view location');await act(async()=>{held=restore.props.onClick();});assert.equal(calls,1);
  await click(buttons(env).find(node=>label(node)==='Inspect Viewport stroke 2 (saved mark 2)'));assert.ok(preview(env));await act(async()=>{reject(Error('Old restore failed'));await held;});assert.equal(env.nativeNodes().filter(node=>node.props.role==='status').length,0);
 });
});

test('partial or primitive-owner metadata never pretends the new inspection connection is ready',async()=>{
 for(const inspectionScope of [undefined,{owner:{}},{isCurrent:()=>true},{owner:'actor-A',isCurrent:()=>true}])await mountedChrome('ViewportInkList',{annotations:recordedInk(1),workspaceId:'A',userId:'actor-A',inspectionScope},async({env})=>{
  const inspect=buttons(env).find(node=>label(node)==='Inspect Viewport stroke 1 (saved mark 1)');assert.equal(inspect.props.disabled,true);await act(async()=>inspect.props.onClick({currentTarget:inspect}));assert.equal(preview(env),undefined);
 });
});

test('retained row admission sends the original occurrence proof rather than borrowing a neutral clone',async()=>{
 const annotations=recordedInk(1),proofs=[],owner={};await mountedChrome('ViewportInkList',{annotations,workspaceId:'A',userId:'actor-A',inspectionScope:{owner,isCurrent:proof=>{proofs.push(proof);return true;}}},async({env,render})=>{
  const node=buttons(env).find(node=>label(node)==='Inspect Viewport stroke 1 (saved mark 1)'),callback=node.props.onClick;
  await render({annotations:structuredClone(annotations)});await act(async()=>callback({currentTarget:node}));assert.ok(preview(env));assert.ok(proofs.length>=2);for(const proof of proofs){assert.ok(proof.records===annotations,'parent must receive the literal originally captured array');assert.ok(proof.record===annotations[0],'parent must receive the original occurrence');assert.equal(proof.index,0);}
 });
});
