import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {initialState,applyAction} from '../shared/model.js';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';

function recordedInk(count=7){let state=initialState();for(let index=0;index<count;index++)state=applyAction(state,{id:`ink-${index}`,type:'freeformAnnotation',userId:'actor-A',payload:{color:'#123456',label:'',points:[[.1,.2],[.8,.9]],anchor:{genome:'custom',chrom:'local',sceneLevel:'sequence',center:100+index,span:72}}});return state.freeformAnnotations;}
const buttons=env=>env.nativeNodes().filter(node=>node.tag==='button');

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
