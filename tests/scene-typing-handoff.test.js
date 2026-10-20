import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
import {nativeSelectionSource} from '../src/workspace-selection-focus.js';
import {createSceneTypingHandoff,sceneTypingTarget,sceneOwnsTypingEvent} from '../src/scene-typing-handoff.js';
const app=(await readFile(new URL('../src/App.jsx',import.meta.url),'utf8')).replace(/\r\n/g,'\n'),start=app.indexOf('  function typeFromScene(event){'),end=app.indexOf('\n  const ',start+1);
assert.ok(start>0&&end>start);
const body=app.slice(start,end);
test('scene typing hooks initialize before the workspace-loading early return',()=>{
 const loadingReturn=app.indexOf('  if (!work)\n');
 assert.ok(loadingReturn>0);
 for(const declaration of ['const [sceneTyping,setSceneTyping]=useState(null)','useLayoutEffect(()=>{sceneTypingController.reconcile();});']){
  const position=app.indexOf(declaration);
  assert.ok(position>0&&position<loadingReturn,`${declaration} must run on boot and loaded renders`);
 }
});
function fixture(){
 const event={id:'load',type:'load',payload:{genome:'custom',chrom:'A',start:100,sequence:'ACGT'.repeat(60),source:'SIMULATED'}},initial=initialState(),state=applyAction(initial,event),work={id:'w',owner:'u',roles:{},initial,state,revision:1,events:[event]},calls=[];
 let published=null,live=true;const controller=createSceneTypingHandoff(value=>{published=value;}),viewport={contains:node=>node.tagName==='CANVAS'};
 const selected={kind:'Selection',start:102,end:104,selectionSource:nativeSelectionSource(work,'u')},token={},session={};
 const env={sceneOwnsTypingEvent,sceneTypingTarget,modal:null,historyIndex:null,readOnlyProject:false,busy:false,draftPending:false,bulkEditPreview:null,state,navigationPreviewRef:{current:null},interactionMode:'orbit',readSceneCardContext:()=>live?{}:null,workRef:{current:work},statusIdentity:{current:{userId:'u'}},user:{id:'u'},work,selected,range:{start:2,end:4},selectionIntent:{capture:()=>token,isCurrent:value=>live&&value===token},captureModalSession:()=>session,isCurrentModalSession:value=>live&&value===session,editorDockOpen:false,layout:'immersive',runLocalPresentation:fn=>fn(),sceneTypingController:controller,activeStrand:'-',setDockOpen:value=>calls.push(['dock',value]),setLensOpen:value=>calls.push(['lens',value]),setFocusToken:fn=>calls.push(['focus',fn(0)])};
 const bind=()=>Function(...Object.keys(env),body+';return typeFromScene;')(...Object.values(env));
 const key=(character='N',patch={})=>({key:character,target:viewport,currentTarget:viewport,nativeEvent:{},preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.stopped=true;},...patch});
 return {env,work,controller,calls,key,bind,get request(){return published;},retire(){live=false;}};
}
test('actual App scene typing opens only the intended editor without camera mutation and owns N before the properties shortcut',()=>{
 for(const layout of ['studio','immersive'])for(const editorDockOpen of [false,true]){
  const f=fixture();Object.assign(f.env,{layout,editorDockOpen});const event=f.key();f.bind()(event);assert.equal(event.defaultPrevented,true);assert.equal(event.stopped,true);assert.deepEqual(f.calls,[[layout==='studio'||editorDockOpen?'dock':'lens',true],['focus',1]]);assert.equal(f.request.text,'N');assert.equal(f.request.surface,layout==='studio'||editorDockOpen?'dock':'lens');assert.deepEqual(f.request.range,{start:2,end:4, ...sceneTypingTarget({work:f.work,userId:'u',selected:f.env.selected,range:f.env.range,strand:'-'})});
 }
});
test('actual App handoff respects authoring source, text/control/modifier/IME/modal/history/viewer and active gesture barriers',()=>{
 for(const patch of [{modal:'notes'},{historyIndex:1},{readOnlyProject:true},{busy:true},{draftPending:true},{bulkEditPreview:{}},{state:{browsingReference:true}},{state:{selection:{kind:'interval-set'}}},{interactionMode:'highlight'},{interactionMode:'pin'},{interactionMode:'locus-sketch'},{runLocalPresentation:()=>{throw Error('Active pointer');}}]){
  const f=fixture();Object.assign(f.env,patch);const event=f.key();f.bind()(event);assert.equal(f.request,null,JSON.stringify(Object.keys(patch)));assert.deepEqual(f.calls,[]);
 }
 for(const patch of [{ctrlKey:true},{metaKey:true},{altKey:true},{isComposing:true},{nativeEvent:{isComposing:true}},{keyCode:229},{defaultPrevented:true},{key:'X'},{target:{tagName:'TEXTAREA'}},{target:{tagName:'BUTTON'}},{target:{tagName:'BODY'}}]){
  const f=fixture();f.bind()(f.key('C',patch));assert.equal(f.request,null);assert.deepEqual(f.calls,[]);
 }
 const f=fixture();f.env.selected={...f.env.selected,selectionSource:'foreign'};f.bind()(f.key('C'));assert.equal(f.request,null);
 const disjoint=fixture();disjoint.env.workRef.current={...disjoint.work,state:{...disjoint.work.state,selection:{kind:'interval-set',intervals:[{start:2,end:4},{start:8,end:10}]}}};const event=disjoint.key('C');disjoint.bind()(event);assert.equal(disjoint.request,null,'Canonical disjoint selection cannot queue a character for an unavailable editor even when display metadata lags');assert.equal(event.defaultPrevented,undefined);assert.deepEqual(disjoint.calls,[]);
});
test('pending handoff buffers immediate scene characters once and retains explicit context-loss refusal instead of editing another source',()=>{
 const f=fixture(),type=f.bind();type(f.key('C'));type(f.key('g'));assert.equal(f.request.text,'CG');f.retire();f.controller.reconcile();assert.equal(f.request.status,'refused');assert.equal(f.request.text,'CG');assert.match(f.request.reason,/source|selection/);assert.equal(f.request.claim({}),null);const id=f.request.id;f.controller.discard(id,'other-user');assert.equal(f.request.text,'CG');f.controller.discard(id,'u');assert.equal(f.request,null);
});
test('typing target shares native revision/head authority across non-DNA acknowledgments and never accepts a same-numeric foreign source',()=>{
 const f=fixture(),view={id:'view',type:'view',payload:{center:120}},next={...f.work,revision:2,events:[...f.work.events,view],state:applyAction(f.work.state,view)};
 assert.deepEqual(sceneTypingTarget({work:next,userId:'u',selected:f.env.selected,range:f.env.range,strand:'-'}).start,2);
 assert.equal(sceneTypingTarget({work:next,userId:'other',selected:f.env.selected,range:f.env.range,strand:'-'}),null);
 assert.equal(sceneTypingTarget({work:next,userId:'u',selected:{...f.env.selected,selectionSource:'foreign'},range:f.env.range,strand:'-'}),null);
});
test('actor workspace and selection ABA never mix text, and original refused requests remain independently scoped',()=>{
 for(const change of ['actor','workspace','ABA']){
  const f=fixture();f.bind()(f.key('C'));const original=f.request;
  if(change==='ABA'){f.retire();f.env.readSceneCardContext=()=>({});f.env.selectionIntent={capture:()=>({}),isCurrent:()=>true};f.env.isCurrentModalSession=()=>true;f.bind()(f.key('G'));}
  else {const work=change==='workspace'?{...f.work,id:'other-work'}:{...f.work,owner:'other-user'};f.controller.offer(f.key('G'),{work,userId:change==='actor'?'other-user':'u',range:f.env.range,strand:'-',surface:'lens',isCurrent:()=>true});}
  assert.notEqual(f.request.id,original.id);assert.equal(f.request.text,'G');assert.deepEqual(f.request.retained.map(item=>[item.userId,item.workspaceId,item.text]),[['u','w','C']]);assert.equal(original.claim({}),null);
 }
 assert.match(app,/\.filter\(item=>item\.userId===user\.id\)/);assert.match(app,/sceneTyping\.userId===user\.id&&sceneTyping\.workspaceId===work\.id/);
});
test('transient capacity refusal is visible to the active actor before key consumption and preserves every prior retained character',()=>{
 const f=fixture();
 for(let index=0;index<128;index++){
  f.controller.offer(f.key('C'),{work:{...f.work,id:'origin-'+index},userId:'u',range:f.env.range,strand:'-',surface:'lens',isCurrent:()=>true});f.request.refuse('Deliberately retained test context');
 }
 const event=f.key('G');assert.equal(f.controller.offer(event,{work:f.work,userId:'new-user',range:f.env.range,strand:'-',surface:'lens',isCurrent:()=>true}),false);assert.equal(event.defaultPrevented,undefined);assert.equal(f.request.capacity.userId,'new-user');assert.match(f.request.capacity.reason,/not accepted|128/);assert.equal(f.request.retained.length,128);assert.ok(f.request.retained.every(item=>item.text==='C'&&item.userId==='u'));
 const text=fixture(),context={work:text.work,userId:'u',range:text.env.range,strand:'-',surface:'lens',isCurrent:()=>true};for(let index=0;index<8192;index++)assert.equal(text.controller.offer(text.key('C'),context),true);const extra=text.key('G');assert.equal(text.controller.offer(extra,context),false);assert.equal(extra.defaultPrevented,undefined);assert.equal(text.request.text.length,8192);assert.match(text.request.capacity.reason,/8,192/);
});
