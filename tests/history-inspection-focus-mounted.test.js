import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect,useRef} from 'react';
import {initialState,applyAction,inverseAction} from '../shared/model.js';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';

// Actual panel/hooks with explicit native ref/focus/visibility boundaries.
// This does not emulate browser layout, scroll mechanics or assistive technology.
function focusHost(){
 const nodes=new Set(),focuses=[];
 function Host({tag,ref:forwarded,...props}){
  const own=useRef(null);if(!own.current)own.current={tag,isConnected:false,getClientRects(){return this.hidden?[]:[{}];},closest(selector){if(selector==='.history-panel')return [...nodes].find(n=>n.props.className==='history-panel')||null;return this.hidden?{}:null;},contains(node){return nodes.has(node);},focus(options){focuses.push({node:this,options});}};
  const node=own.current;node.props=props;node.hidden=!!props.hidden;
  useLayoutEffect(()=>{node.isConnected=true;nodes.add(node);return()=>{node.isConnected=false;nodes.delete(node);};},[]);
  useLayoutEffect(()=>{if(typeof forwarded==='function'){const cleanup=forwarded(node);return typeof cleanup==='function'?cleanup:()=>forwarded(null);}if(forwarded){forwarded.current=node;return()=>{forwarded.current=null;};}},[forwarded]);
  return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));
 }
 const text=value=>typeof value==='string'||typeof value==='number'?String(value):Array.isArray(value)?value.map(text).join(''):React.isValidElement(value)?text(value.props.children):'';
 return {focuses,get nodes(){return [...nodes];},create:(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children),snapshot:()=>({children:[...nodes].map(node=>({type:node.tag,props:node.props,children:[text(node.props.children)]}))})};
}
function fixture(){const initial=initialState(),load={id:'load',revision:1,type:'load',payload:{genome:'custom',chrom:'SIMULATED-focus',start:100,sequence:'AACCGGTT',source:'SIMULATED'}},edit={id:'edit',revision:2,type:'edit',payload:{start:2,end:4,sequence:'T'}};edit.inverse=inverseAction(applyAction(initial,load),edit);return {historyInitial:initial,events:[load,edit],headRevision:2,historyIndex:null,playing:false,speed:1,diffFrom:0,diff:[],bookmarks:[],bookmarkName:''};}
test('explicit inspection focuses its titled comparison once; strand keeps focus and close restores current literal invoker',async()=>{
 const host=focusHost();await mountedChrome('WorkspaceHistoryPanel',fixture(),async({render})=>{
  assert.equal(host.focuses.length,0);const invoker=host.nodes.find(n=>n.props['aria-label']==='Inspect recorded DNA edit edit');
  await act(async()=>invoker.props.onClick({currentTarget:invoker}));
  const region=host.nodes.find(n=>n.props['aria-label']==='Recorded DNA edit comparison');
  assert.equal(host.focuses.length,1,'explicit inspection must focus the newly materialized comparison');assert.equal(host.focuses[0].node,region);assert.deepEqual(host.focuses[0].options,{preventScroll:true});assert.equal(region.props.tabIndex,-1);
  const strand=host.nodes.find(n=>n.props['aria-label']==='Historical comparison display strand');await act(async()=>strand.props.onChange({target:{value:'-'}}));await render({});assert.equal(host.focuses.length,1,'strand updates must not steal focus back from the select');
  const close=host.nodes.find(n=>n.tag==='button'&&n.props.children==='Close recorded edit comparison');await act(async()=>close.props.onClick());assert.equal(host.focuses.at(-1).node,invoker);
 },{hostFactory:()=>host});
});
test('retired document handlers cannot focus a replacement document; hidden invoker restores only local current heading',async()=>{
 const host=focusHost(),props=fixture();await mountedChrome('WorkspaceHistoryPanel',props,async({render})=>{
  const invoker=host.nodes.find(n=>n.props['aria-label']==='Inspect recorded DNA edit edit'),oldInspect=invoker.props.onClick;await act(async()=>oldInspect({currentTarget:invoker}));
  const close=host.nodes.find(n=>n.tag==='button'&&n.props.children==='Close recorded edit comparison');invoker.hidden=true;
  await act(async()=>close.props.onClick());assert.ok(host.focuses.length,'close must restore local focus');assert.equal(host.focuses.at(-1).node,host.nodes.find(n=>n.tag==='h2'));
  invoker.hidden=false;await act(async()=>invoker.props.onClick({currentTarget:invoker}));const retiredClose=host.nodes.find(n=>n.tag==='button'&&n.props.children==='Close recorded edit comparison'),count=host.focuses.length;
  await render({historyInitial:initialState()});await act(async()=>{oldInspect({currentTarget:invoker});retiredClose.props.onClick();});assert.equal(host.focuses.length,count,'old document cannot restore or focus a new document');
  await render({historyInitial:props.historyInitial});await act(async()=>{oldInspect({currentTarget:invoker});retiredClose.props.onClick();});assert.equal(host.focuses.length,count,'source ABA cannot borrow retired inspection focus');assert.equal(host.nodes.some(n=>n.props['aria-label']==='Recorded DNA edit comparison'),false,'source ABA cannot reveal a retired comparison');
 },{hostFactory:()=>host});
});


test('revision focus handoff is one-shot and refuses another focus, retired owner and unavailable playback',async()=>{
 for(const scenario of ['handoff','other-focus','retired-owner','hidden-target','untrusted']){
  const host=focusHost(),props=fixture(),document={body:{},activeElement:null,defaultView:{getComputedStyle:()=>({visibility:'visible',display:'block'})}},target={isConnected:true,disabled:false,closest:()=>null,getClientRects:()=>scenario==='hidden-target'?[]:[{}],focus:options=>host.focuses.push({node:target,options})};
  await mountedChrome('WorkspaceHistoryPanel',props,async({render})=>{
   const input=host.nodes.find(node=>node.props['aria-label']==='History revision'),heading=host.nodes.find(node=>node.tag==='h2');
   input.ownerDocument=document;document.activeElement=input;heading.closest=selector=>selector==='.app'?{querySelector:()=>target}:null;
   input.props.onInputCapture({isTrusted:scenario!=='untrusted',currentTarget:input});
   document.activeElement=scenario==='other-focus'?{}:document.body;
   await render({open:false,...(scenario==='retired-owner'?{historyInitial:{...props.historyInitial}}:{})});
   assert.equal(host.focuses.length,scenario==='handoff'?1:0,scenario);
   if(scenario==='handoff')assert.deepEqual(host.focuses[0],{node:target,options:{preventScroll:true}});
   await render({open:false});assert.equal(host.focuses.length,scenario==='handoff'?1:0,'no repeated focus after request consumed');
  },{hostFactory:()=>host});
 }
});
