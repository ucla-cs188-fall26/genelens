import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';

test('actual History comparison operand retains incomplete draft while valid changes remain immediate',async()=>{
 const actor=createVerifiedToolActor('history-diff-draft'),calls=[],owner={};let current=true;
 try{await mountedChrome('WorkspaceHistoryPanel',{open:true,readOnly:true,historyInitial:{},historyIndex:3,headRevision:9,events:[],diff:[],diffFrom:2,bookmarks:[],bookmarkName:'',navigationOwner:owner,isNavigationCurrent:()=>current,onDiffFromChange:event=>calls.push(Number(event.target.value))},async f=>{
  const field=()=>f.env.nativeNodes().find(node=>node.props['aria-label']==='Diff base revision'),type=async value=>act(async()=>field().props.onChange({target:{value}})),key=async(key,extra={})=>{const node=field();await act(async()=>node.props.onKeyDown({target:node,currentTarget:node,key,preventDefault(){},...extra}));};
  for(const raw of ['','-','10','2.5']){await type(raw);assert.equal(field().props.value,raw);assert.deepEqual(calls,[]);await key('Enter');assert.deepEqual(calls,[]);await key('Escape');assert.equal(field().props.value,'2');}
  await type('4');assert.deepEqual(calls,[4],'existing valid comparison change remains immediate');await f.render({diffFrom:4});await type('');await f.render({unrelated:true});assert.equal(field().props.value,'');await key('Escape');assert.equal(field().props.value,'4');
  await type('-');for(const extra of [{ctrlKey:true},{metaKey:true},{altKey:true},{shiftKey:true},{isComposing:true},{nativeEvent:{keyCode:229}}])await key('Escape',extra);assert.equal(field().props.value,'-');await key('Escape');
  const composed=field();await act(async()=>composed.props.onChange({target:{value:'5'},nativeEvent:{isComposing:true}}));assert.deepEqual(calls,[4],'composition retains raw text without immediate navigation');await key('Escape');
  const node=field(),held=node.props.onChange;current=false;await act(async()=>held({target:{value:'5'}}));assert.deepEqual(calls,[4]);current=true;await f.render({navigationOwner:{}});await f.render({navigationOwner:owner});await act(async()=>held({target:{value:'6'}}));assert.deepEqual(calls,[4]);
  const actorHeld=field().props.onChange;actor.activate('other-history-comparison');await act(async()=>actorHeld({target:{value:'7'}}));assert.deepEqual(calls,[4],'retained immediate action cannot cross actor lifetime');
 });}finally{actor.retire();}
});

test('actual original-record page keeps incomplete text and existing immediate valid navigation',async()=>{
 const records=Array.from({length:301},(_,id)=>({id})),selection={id:'page-summary'},owner={};let current=true;
 await mountedProviderUI('ObservedOriginalRecords.jsx',{selection,records,declaredCount:records.length,scope:{owner,isCurrent:()=>current}},{download(){}},async f=>{
  await f.act(async()=>f.find(node=>node.type==='details').props.onToggle({currentTarget:{open:true}}));
  const field=()=>f.find(node=>node.props?.['aria-label']==='Original records page'),first=()=>f.find(node=>node.type==='li').props['data-original-record-ordinal'],type=async value=>f.act(async()=>field().props.onChange({target:{value}})),key=async(key,extra={})=>{const node=field();await f.act(async()=>node.props.onKeyDown({target:node,currentTarget:node,key,preventDefault(){},...extra}));};
  for(const raw of ['','-','0','5','1.5']){await type(raw);assert.equal(field().props.value,raw);await key('Enter');assert.equal(first(),1);await key('Escape');assert.equal(field().props.value,'1');}
  await type('3');assert.equal(first(),201,'valid page navigation remains immediate');assert.equal(field().props.value,'3');await type('');await key('Escape');assert.equal(field().props.value,'3');
  await type('-');await key('Escape',{isComposing:true});assert.equal(field().props.value,'-');await key('Escape');const node=field(),held=node.props.onChange;current=false;await f.act(async()=>held({target:{value:'4'}}));assert.equal(first(),201);current=true;
  await f.act(async()=>f.find(node=>node.type==='button'&&text(node)==='First original records').props.onClick());await f.act(async()=>held({target:{value:'4'}}));assert.equal(first(),1,'retired page callbacks cannot navigate');assert.equal(field().props.value,'1');
 });
});
