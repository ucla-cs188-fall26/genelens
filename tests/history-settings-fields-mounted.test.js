import test from 'node:test';
import assert from 'node:assert/strict';
import React,{useRef,useLayoutEffect,useImperativeHandle} from 'react';
import {initialState} from '../shared/model.js';
import {createModalSession} from '../shared/modal-session.js';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';

for(const [id,label,tag]of [['settings.history.action-filter','Filter recorded actions','select'],['settings.history.actor-filter','Filter recorded actors','select'],['settings.history.clear-filters','Clear recorded filters','button']])test('actual History provider focuses exact original '+id+' once without filtering or recorded actions',async()=>{
 const nodes=new Set(),focuses=[],owner={},modal=createModalSession('history'),opening=modal.capture(),request={id,token:{},isCurrent:()=>modal.isCurrent(opening)},previousDocument=globalThis.document,listeners=new Map();
 globalThis.document={activeElement:{},addEventListener:(type,callback)=>listeners.set(type,callback),removeEventListener:(type,callback)=>{if(listeners.get(type)===callback)listeners.delete(type);}};
 const hostFactory=()=>{
  const Host=React.forwardRef(function Host({tag,...props},ref){const stable=useRef(null);if(!stable.current)stable.current={tag,isConnected:true,focus(){focuses.push(this);}};const node=stable.current;node.props=props;node.disabled=!!props.disabled;useImperativeHandle(ref,()=>node,[node]);useLayoutEffect(()=>{nodes.add(node);return()=>{node.isConnected=false;nodes.delete(node);};},[]);return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));});
  return {create:(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children),get nodes(){return [...nodes];},snapshot:()=>({children:[...nodes].map(node=>({type:node.tag,props:node.props}))})};
 };
 const initial=initialState(),events=[],snapshot=structuredClone(initial),actions=[];
 try{await mountedChrome('WorkspaceHistoryPanel',{open:true,historyInitial:initial,events,headRevision:0,historyIndex:0,diff:[],bookmarks:[],bookmarkName:'',speed:1,diffFrom:0,filterOwner:owner,filterOpening:opening,isCurrentFilterOwner:(expected,ticket)=>expected===owner&&modal.isCurrent(ticket),onSelectEvent:value=>actions.push(value)},async({render})=>{
  assert.equal(focuses.length,1);const target=focuses[0];assert.equal(target.tag,tag);assert.equal(target.props['data-settings-control'],id);if(tag==='select')assert.equal(target.props['aria-label'],label);else assert.equal(target.props.children,label);
  assert.equal([...nodes].find(node=>node.tag==='select'&&node.props['aria-label']==='Filter recorded actions').props.value,'all');assert.equal([...nodes].find(node=>node.tag==='select'&&node.props['aria-label']==='Filter recorded actors').props.value,'all');
  await render({historyInitial:structuredClone(initial)});assert.equal(focuses.length,1,'consumed exact request does not refocus on harmless display update');assert.ok(nodes.has(target),'same actual field remains mounted');assert.deepEqual(actions,[]);assert.deepEqual(initial,snapshot);assert.deepEqual(events,[]);assert.equal(listeners.size,0);
 },{hostFactory,settingsProviderProps:()=>({owner,panel:'history',request,open:true})});}finally{if(previousDocument===undefined)delete globalThis.document;else globalThis.document=previousDocument;}
});
