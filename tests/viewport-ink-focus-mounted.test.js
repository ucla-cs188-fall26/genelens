import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {initialState,applyAction} from '../shared/model.js';
import {viewportInkFocus} from './helpers/viewport-ink-focus.js';
const annotations=applyAction(initialState(),{id:'ink-1',userId:'actor',type:'freeformAnnotation',payload:{color:'#123456',label:'Saved note',points:[[.1,.2],[.1,.2]],anchor:{genome:'custom',chrom:'local',sceneLevel:'sequence',center:100,span:72}}}).freeformAnnotations;
const props=()=>({annotations,workspaceId:'A',userId:'actor',inspectionScope:{owner:{},isCurrent:()=>true}});
const inspect=env=>env.nativeNodes().find(node=>node.props['aria-label']==='Inspect Saved note (saved mark 1)');
const heading=env=>env.nativeNodes().find(node=>node.tag==='h4');
const close=env=>env.nativeNodes().find(node=>node.tag==='button'&&node.props.children==='Close ink inspection');

test('actual explicit Inspect focuses its readonly heading and Close returns to the literal invoker',async()=>{
 await viewportInkFocus(props(),async({env,doc,focuses,flush})=>{
  assert.equal(focuses.length,0,'list arrival must not autofocus');
  const invoker=inspect(env);assert.ok(invoker?.isConnected);invoker.focus();await act(async()=>invoker.props.onClick({currentTarget:invoker}));
  const target=heading(env);assert.ok(target?.isConnected);assert.ok(doc.activeElement===target,'explicit Inspect must focus its actual readonly heading');assert.equal(target.props.tabIndex,-1);
  const dismiss=close(env);dismiss.focus();await act(async()=>dismiss.props.onClick());await act(async()=>flush());assert.ok(doc.activeElement===invoker,'Close must return to its literal current visible invoker');
 });
});
