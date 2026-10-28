import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {NavigationPreferencesContext,useNavigationPreferences} from '../src/navigation-preferences.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
const storage={getItem:()=>null,setItem(){}};
const preferenceWrapper={useProps:props=>({...props,navigation:useNavigationPreferences('snapshot-actor',{storage})}),wrap:(Component,{navigation,...props})=>React.createElement(NavigationPreferencesContext.Provider,{value:navigation},React.createElement(Component,props))};
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
const data=()=>{const first=Array.from({length:501},(_,index)=>({id:'same-id',name:'record '+index,start:100+index,end:101+index,strand:'+',details:{original:index}})),second=Array.from({length:500},(_,index)=>({id:'same-id',name:'record '+(501+index),start:601+index,end:602+index,strand:'-',details:{original:501+index}}));return {identity:{workspaceId:'A',runId:'run-A',module:'motif',revision:1,coordinateDomain:'project'},state:{genome:'custom',chrom:'original-A',start:100,sequence:'A'.repeat(1100)},target:{start0:100,end0:1200},view:{center:110,span:72,camera:{original:true}},selectedFeature:first[0],selectedRange:{start:0,end:1},data:{tracks:[{id:'source-A',name:'first',features:first},{id:'source-B',name:'second',features:second}]}};};
const propsTree=node=>!node||typeof node!=='object'?[]:[node,...[node.props?.children].flat(Infinity).flatMap(propsTree)];
async function fixture(run){const actor=createVerifiedToolActor('snapshot-actor');const inspection=data(),before=structuredClone(inspection),previous=globalThis.document;globalThis.document={activeElement:null,addEventListener(){},removeEventListener(){}};try{return await mountedChrome('RunSnapshotInspection',{inspection,onClose(){}},context=>run({...context,inspection,scene:()=>propsTree(context.env.output).find(node=>node.props?.workspaceId==='snapshot:A:run-A'&&node.props?.onSelect)}),{...preferenceWrapper,sourceTransform:(source,url)=>url.pathname.endsWith('/RunSnapshotInspection.jsx')?source.replace("import SequenceTracks from './SequenceTracks.jsx';",'const SequenceTracks=()=>null;').replace("const GenomeScene=lazy(()=>import('./GenomeScene.jsx'));",'const GenomeScene=()=>null;'):source});}finally{actor.retire();assert.deepEqual(inspection,before);if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}}
const find=(env,label)=>env.nativeNodes().find(node=>node.tag==='button'&&chromeText(node)===label);
const disclosure=env=>env.nativeNodes().find(node=>node.tag==='details'&&chromeText(node).startsWith('Original result records'));
const rows=env=>env.nativeNodes().filter(node=>node.tag==='button'&&node.props.title==='Inspect original record; Ctrl-click to frame');
async function open(env){const node=disclosure(env);await act(async()=>node.props.onToggle({currentTarget:{open:true}}));}

test('actual snapshot closed records do not construct all1001 occurrence buttons',()=>fixture(async({env})=>{assert.equal(rows(env).length,0,'closed disclosure eagerly constructs every result row');}));
test('actual snapshot offers explicit Frame on100-position page and Last tail with exact original occurrence',()=>fixture(async({env,scene,inspection})=>{const node=disclosure(env);assert.equal(typeof node.props.onToggle,'function','record disclosure needs owned open state');await open(env);assert.equal(rows(env).length,100);const frame=env.nativeNodes().find(node=>node.tag==='button'&&node.props['aria-label']==='Frame original record 1');assert.ok(frame,'per-record Frame must not require Ctrl');assert.ok(find(env,'Last result page'));await act(async()=>find(env,'Last result page').props.onClick());assert.equal(rows(env).length,1);assert.match(chromeText(rows(env)[0]),/record 1000/);const tail=env.nativeNodes().find(node=>node.props['aria-label']==='Frame original record 1001');await act(async()=>tail.props.onClick());assert.ok(scene().props.selectedFeature===inspection.data.tracks[1].features[499],'Frame borrowed a different original occurrence');assert.equal(scene().props.view.center,1100.5);assert.equal(scene().props.state.chrom,'original-A');}));

test('all1001 occurrences including duplicate IDs retain original order over every page',()=>fixture(async({env,inspection})=>{
 await open(env);const seen=[];for(let page=0;page<11;page++){const current=rows(env);assert.equal(current.length,page===10?1:100);for(const row of current)seen.push(chromeText(row));if(page<10)await act(async()=>find(env,'Next result page').props.onClick());}
 assert.equal(seen.length,1001);assert.match(seen[500],/record 500/);assert.match(seen[501],/record 501/);assert.match(seen[1000],/record 1000/);assert.equal(inspection.data.tracks[0].features.length,501);assert.equal(inspection.data.tracks[1].features.length,500);
}));

test('retained row and page callbacks cannot act after another page, close/reopen, replacement',()=>fixture(async({env,render,scene,inspection})=>{
 await open(env);const first=rows(env)[0],next=find(env,'Next result page'),view=scene().props.view;await act(async()=>find(env,'Last result page').props.onClick());await act(async()=>first.props.onClick({ctrlKey:true}));assert.ok(scene().props.view===view,'old page row framed snapshot');await act(async()=>next.props.onClick());assert.equal(rows(env).length,1,'old page callback moved latest page');
 const oldTail=rows(env)[0],closed=disclosure(env);await act(async()=>closed.props.onToggle({currentTarget:{open:false}}));assert.equal(rows(env).length,0);await open(env);const prior=scene().props.view;await act(async()=>oldTail.props.onClick({ctrlKey:true}));assert.ok(scene().props.view===prior,'old closed row adopted reopened list');
 await render({inspection:{...inspection,data:{tracks:inspection.data.tracks.map(track=>({...track,features:[...track.features]}))}}});assert.equal(rows(env).length,0);await act(async()=>oldTail.props.onClick({ctrlKey:true}));assert.ok(scene().props.view===prior,'old source row acted after replacement');await render({inspection});await act(async()=>oldTail.props.onClick({ctrlKey:true}));assert.ok(scene().props.view===prior,'source ABA revived old row');
}));

test('neutral snapshot camera render preserves current page callback and original occurrence',()=>fixture(async({env,scene})=>{
 await open(env);const next=find(env,'Next result page');await act(async()=>find(env,'Zoom in snapshot').props.onClick());await act(async()=>next.props.onClick());assert.match(chromeText(rows(env)[0]),/record 100/);const ordinary=rows(env)[0],view=scene().props.view;await act(async()=>ordinary.props.onClick({ctrlKey:false}));assert.ok(scene().props.view===view,'ordinary Inspect moved camera');assert.equal(scene().props.selectedFeature.name,'record 100');
}));


test('actual list callbacks retire on unmount without calling its original navigation boundary',async()=>{
 const inspection=data(),calls=[];let retained;await mountedChrome('SnapshotRecordList',{inspection,onSelect:(...args)=>calls.push(args)},async({env})=>{await open(env);retained=rows(env)[0].props.onClick;await act(async()=>retained({ctrlKey:false}));assert.equal(calls.length,1);assert.ok(calls[0][0]===inspection.data.tracks[0].features[0]);});await act(async()=>retained({ctrlKey:true}));assert.equal(calls.length,1);
});
