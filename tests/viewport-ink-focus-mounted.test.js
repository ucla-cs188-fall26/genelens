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

test('intervening focus before opening commit or during deferred Close is never stolen',async()=>{
 await viewportInkFocus(props(),async({env,doc,frames,external,flush})=>{
  const invoker=inspect(env),outside=external();invoker.focus();await act(async()=>{invoker.props.onClick({currentTarget:invoker});outside.focus();});assert.ok(doc.activeElement===outside,'new focus before commit must win');
  const dismiss=close(env);await act(async()=>dismiss.props.onClick());await act(async()=>flush());assert.ok(doc.activeElement===outside,'programmatic Close from outside must not restore');
  invoker.focus();await act(async()=>invoker.props.onClick({currentTarget:invoker}));const next=close(env);next.focus();await act(async()=>next.props.onClick());assert.equal(frames.size,1);outside.focus();assert.equal(frames.size,0);await act(async()=>flush());assert.ok(doc.activeElement===outside,'focus after Close must cancel the pending return');
 });
});

test('return requires a connected visible literal invoker, without guessing a fallback',async()=>{
 for(const change of [node=>{node.isConnected=false;},node=>{node.hiddenForTest=true;},node=>{node.visibility='hidden';}])await viewportInkFocus(props(),async({env,doc,frames,flush})=>{
  const invoker=inspect(env);invoker.focus();await act(async()=>invoker.props.onClick({currentTarget:invoker}));const dismiss=close(env);dismiss.focus();await act(async()=>dismiss.props.onClick());assert.equal(frames.size,1);change(invoker);await act(async()=>flush());assert.ok(doc.activeElement===doc.body,'unavailable invoker must not be replaced by a guessed target');
 });
});

test('neutral canonical clone commits do not refocus; old Close cannot adopt a new opening or owner',async()=>{
 const initial=props();await viewportInkFocus(initial,async({env,render,doc,external,frames,flush})=>{
  const invoker=inspect(env);invoker.focus();await act(async()=>invoker.props.onClick({currentTarget:invoker}));const oldClose=close(env).props.onClick,outside=external();outside.focus();
  await render({annotations:structuredClone(annotations),inspectionScope:{...initial.inspectionScope}});assert.ok(doc.activeElement===outside,'same-owner neutral commit must not refocus');
  await render({inspectionScope:{owner:{},isCurrent:()=>true}});const fresh=inspect(env);fresh.focus();await act(async()=>fresh.props.onClick({currentTarget:fresh}));const currentHeading=heading(env);assert.ok(doc.activeElement===currentHeading);await act(async()=>oldClose());await act(async()=>flush());assert.ok(heading(env)===currentHeading,'old Close must not close new inspection');assert.ok(doc.activeElement===currentHeading,'old Close must not focus another invoker');assert.equal(frames.size,0);
 });
});

test('new inspection cancels an earlier return ticket and unmount removes exact focus listeners/frames',async()=>{
 let retained;await viewportInkFocus(props(),async({env,doc,frames,listeners,flush})=>{
  const invoker=inspect(env);invoker.focus();await act(async()=>invoker.props.onClick({currentTarget:invoker}));const dismiss=close(env);dismiss.focus();await act(async()=>dismiss.props.onClick());assert.equal(frames.size,1);
  invoker.focus();await act(async()=>invoker.props.onClick({currentTarget:invoker}));await act(async()=>flush());assert.ok(doc.activeElement===heading(env),'new opening owns focus');assert.equal(frames.size,0);
  const currentClose=close(env);currentClose.focus();await act(async()=>currentClose.props.onClick());assert.equal(frames.size,1);retained={frames,listeners};
 });
 assert.equal(retained.frames.size,0);assert.equal(retained.listeners.size,0);
});

test('retired source capability denies Close before React and does not return focus',async()=>{
 let allowed=true;const initial=props();initial.inspectionScope.isCurrent=()=>allowed;
 await viewportInkFocus(initial,async({env,doc,frames,flush})=>{
  const invoker=inspect(env);invoker.focus();await act(async()=>invoker.props.onClick({currentTarget:invoker}));const target=heading(env),oldClose=close(env).props.onClick;allowed=false;await act(async()=>oldClose());await act(async()=>flush());assert.ok(doc.activeElement===target);assert.equal(frames.size,0);
 });
});

test('an invoker hidden before the opening commit cannot authorize heading focus',async()=>{
 await viewportInkFocus(props(),async({env,doc})=>{
  const invoker=inspect(env);invoker.focus();await act(async()=>{invoker.props.onClick({currentTarget:invoker});invoker.hiddenForTest=true;doc.activeElement=doc.body;});assert.ok(doc.activeElement===doc.body,'hidden origin must not authorize a new focus transfer');
 });
});

test('only explicit Inspect requests nearest reveal; neutral clones and list arrival do not scroll',async()=>{
 await viewportInkFocus(props(),async({env,render,reveals})=>{
  assert.equal(reveals.length,0);const invoker=inspect(env);invoker.focus();await act(async()=>invoker.props.onClick({currentTarget:invoker}));assert.equal(reveals.length,1,'explicit Inspect must reveal its heading in the bounded scroll area');assert.ok(reveals[0].node===heading(env));assert.deepEqual(reveals[0].options,{block:'nearest',inline:'nearest'});
  await render({annotations:structuredClone(annotations)});assert.equal(reveals.length,1,'neutral render must preserve scroll');
 });
});

test('source retirement or intervening focus during nearest reveal prevents the following heading focus',async()=>{
 for(const kind of ['source','focus']){
  let allowed=true;const initial=props();initial.inspectionScope.isCurrent=()=>allowed;
  await viewportInkFocus(initial,async({env,doc,reveals,setRevealObserver,external})=>{
   const invoker=inspect(env),outside=external();setRevealObserver(()=>{if(kind==='source')allowed=false;else outside.focus();});invoker.focus();await act(async()=>invoker.props.onClick({currentTarget:invoker}));assert.equal(reveals.length,1);assert.ok(doc.activeElement===(kind==='source'?invoker:outside),'reveal must not grant stale focus authority');
  });
 }
});

test('an observed occurrence replacement cannot resurrect an old opening or focus when original values return',async()=>{
 await viewportInkFocus(props(),async({env,render,doc,frames,flush})=>{
  const invoker=inspect(env);invoker.focus();await act(async()=>invoker.props.onClick({currentTarget:invoker}));const oldClose=close(env).props.onClick;
  await render({annotations:[{...annotations[0],points:[[.3,.4],[.5,.6]]}]});assert.ok(heading(env)===undefined);
  await render({annotations:structuredClone(annotations)});assert.ok(heading(env)===undefined,'old local opening must not reappear after observed occurrence ABA');
  await act(async()=>oldClose());await act(async()=>flush());assert.equal(frames.size,0);assert.ok(doc.activeElement===doc.body);
 });
});

test('old Close cannot adopt a reopened inspection under the same owner',async()=>{
 await viewportInkFocus(props(),async({env,doc,frames,flush})=>{
  const invoker=inspect(env);invoker.focus();await act(async()=>invoker.props.onClick({currentTarget:invoker}));const old=close(env),callback=old.props.onClick;old.focus();await act(async()=>callback());await act(async()=>flush());
  invoker.focus();await act(async()=>invoker.props.onClick({currentTarget:invoker}));const current=heading(env);await act(async()=>callback());assert.ok(heading(env)===current);assert.ok(doc.activeElement===current);assert.equal(frames.size,0);
 });
});

test('StrictMode creates only current heading transfer and removes held return work on unmount',async()=>{
 let captured;await viewportInkFocus(props(),async({env,doc,focuses,frames,listeners,flush})=>{
  assert.equal(focuses.length,0);const invoker=inspect(env);invoker.focus();await act(async()=>invoker.props.onClick({currentTarget:invoker}));assert.ok(doc.activeElement===heading(env),JSON.stringify({focusTags:focuses.map(row=>row.node.tag),active:doc.activeElement?.tag,headingConnected:heading(env)?.isConnected}));assert.equal(focuses.filter(row=>row.node.tag==='h4').length,1);
  const dismiss=close(env);dismiss.focus();await act(async()=>dismiss.props.onClick());assert.equal(frames.size,1);captured={frames,listeners,flush};
 },{strict:true});assert.equal(captured.frames.size,0);assert.equal(captured.listeners.size,0);captured.flush();
});

test('actual parent modal handoff reproduces loss of a standalone deferred child return',async()=>{
 await viewportInkFocus(props(),async({env,doc,attachParentModal,flush})=>{
  const parent=attachParentModal(),invoker=inspect(env);invoker.focus();await act(async()=>invoker.props.onClick({currentTarget:invoker}));assert.ok(doc.activeElement===heading(env));
  const dismiss=close(env);dismiss.focus();parent.handoff();await act(async()=>dismiss.props.onClick());await act(async()=>flush());assert.ok(doc.activeElement===parent.close,'parent handoff ran first and displaced the deferred child return');
 });
});

test('explicit modal return-before-close keeps the literal invoker through the actual parent handoff',async()=>{
 await viewportInkFocus({...props(),returnFocusBeforeClose:true},async({env,doc,attachParentModal,flush})=>{
  const parent=attachParentModal(),invoker=inspect(env);invoker.focus();await act(async()=>invoker.props.onClick({currentTarget:invoker}));const dismiss=close(env);dismiss.focus();parent.handoff();await act(async()=>dismiss.props.onClick());assert.ok(doc.activeElement===invoker,'modal composition must return before removing the focused child');await act(async()=>flush());assert.ok(doc.activeElement===invoker,'parent handoff must retain the deliberate child return');
 });
});
