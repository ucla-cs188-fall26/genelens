import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';

const fixtures=[
 ['HistoricalPlaybackControls',{readOnly:true,historyIndex:2,headRevision:8,bookmarks:[],bookmarkName:''},'History revision precision',2,0,8],
 ['WorkspaceHistoryPanel',{open:true,historyInitial:{},historyIndex:2,headRevision:8,events:[],diff:[],bookmarks:[],bookmarkName:''},'History revision precision',2,0,8],
 ['WorkspaceSequenceSurfaces',{dockOpen:true,shownView:{dockHeight:28},state:{sequence:'',start:0},range:{start:0,end:0},trackData:{tracks:[]},peers:[]},'Conventional browser height percent',28,20,50],
];
for(const [name,props,label,value,min,max]of fixtures)test('actual '+name+' owns partial precision, keys and stale navigation',async()=>{
 const actor=createVerifiedToolActor('slider-'+name),calls=[],owner={},options=name==='WorkspaceSequenceSurfaces'?{componentExport:'WorkspaceSequenceDock',sourceTransform:source=>source.replace(/import (InlineSequenceEditor|SequenceTracks|AnchoredSequenceLens) from [^;]+;/g,(_,binding)=>'const '+binding+'=()=>null;')}:{};
 try{await mountedChrome(name,{...props,navigationOwner:owner,isNavigationCurrent:()=>true,onRevisionChange:event=>calls.push(Number(event.target.value)),onDockHeightChange:event=>calls.push(Number(event.target.value))},async f=>{
  const field=()=>f.env.nativeNodes().find(node=>node.props['aria-label']===label),type=async raw=>{await act(async()=>field().props.onChange({target:{value:raw}}));},key=async(key,extra={})=>{const node=field();await act(async()=>node.props.onKeyDown({target:node,currentTarget:node,key,preventDefault(){},...extra}));};
  assert.ok(field(),'MENU10 precision companion exists on the actual surface');assert.equal(field().props.value,String(value));
  for(const raw of ['','-',String(max+1)]){await type(raw);await key('Enter');assert.deepEqual(calls,[]);assert.equal(field().props.value,raw);await key('Escape');assert.equal(field().props.value,String(value));}
  await type(String(min+1));for(const extra of [{ctrlKey:true},{metaKey:true},{altKey:true},{shiftKey:true},{isComposing:true},{nativeEvent:{keyCode:229}}])await key('Enter',extra);assert.deepEqual(calls,[]);
  let current=false;await f.render({isNavigationCurrent:()=>current});await key('Enter');assert.deepEqual(calls,[]);current=true;
  const held=field().props.onKeyDown,node=field();await key('Enter');assert.deepEqual(calls,[min+1]);
  await f.render({navigationOwner:{}});await f.render({navigationOwner:owner});await act(async()=>held({target:node,currentTarget:node,key:'Enter',preventDefault(){}}));assert.deepEqual(calls,[min+1],'A-B-A cannot revive old numeric intent');
  await type(String(min+2));await f.render({unrelatedPresentation:true});assert.equal(field().props.value,String(min+2));const picked=min+3;await f.render(name==='WorkspaceSequenceSurfaces'?{shownView:{dockHeight:picked}}:{historyIndex:picked});assert.equal(field().props.value,String(picked),'slider/playback update synchronizes numeric presentation');await type(String(min+2));const actorField=field(),actorKey=actorField.props.onKeyDown;actor.activate('other-slider-actor');await act(async()=>actorKey({target:actorField,currentTarget:actorField,key:'Enter',preventDefault(){}}));assert.deepEqual(calls,[min+1]);
 },options);}finally{actor.retire();}
});

test('actual App supplies committed reference ownership to each slider precision surface',async()=>{
 const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),{parse}=createRequire(import.meta.url)('@babel/parser'),ast=parse(source,{sourceType:'module',plugins:['jsx']}),found=new Map();
 function visit(node){if(!node||typeof node!=='object')return;if(node.type==='JSXOpeningElement'&&['HistoricalPlaybackControls','WorkspaceHistoryPanel','WorkspaceSequenceDock'].includes(node.name.name))found.set(node.name.name,node);for(const [key,value]of Object.entries(node))if(!['loc','start','end'].includes(key)){if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}}
 visit(ast);assert.equal(found.size,3);for(const node of found.values())for(const [name,member]of [['navigationOwner','token'],['isNavigationCurrent','isCurrent']]){const expression=node.attributes.find(attribute=>attribute.name?.name===name)?.value?.expression;assert.equal(expression?.object?.name,'referenceIntent');assert.equal(expression?.property?.name,member);}
});
