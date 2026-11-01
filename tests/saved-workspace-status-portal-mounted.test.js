import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
function sceneHost(){const parent={nodeType:1,isConnected:true,clientLeft:0,clientTop:0,scrollLeft:0,scrollTop:0,getBoundingClientRect:()=>({left:5,top:10,width:320,height:444}),contains(node){return node.parentElement===this;}};return {nodeType:1,isConnected:true,parentElement:parent,getBoundingClientRect:()=>({left:20,top:54,width:300,height:400})};}
let serial=0;
// Portal insertion alone is controlled; real DOM bounds are browser duties.
async function fixture(run,{scene=true,late=false}={}){
 const key='__savedStatusPortal'+(++serial),host=sceneHost(),sceneElement={current:late?null:host},calls=[],retries=[];globalThis[key]={portal:(element,target,key)=>{calls.push(target);return React.cloneElement(element,{key});}};
 function LateHost({Component,props}){useLayoutEffect(()=>{sceneElement.current=host;return()=>{sceneElement.current=null;};},[]);return React.createElement(Component,props);}
 try{return await mountedChrome('SavedWorkspaceReadStatus',{status:{status:'unavailable',message:'Original read failure retained.'},onRetry:()=>retries.push('retry'),...(scene?{sceneElement}:{})},async ui=>run({...ui,host,sceneElement,calls,retries}),{wrap:late?(Component,props)=>React.createElement(LateHost,{Component,props}):undefined,sourceTransform:(source,url)=>url.pathname.endsWith('/SavedWorkspaceReadStatus.jsx')?source.replace("import {createPortal} from 'react-dom';",'const createPortal=(element,target,portalKey)=>globalThis['+JSON.stringify(key)+'].portal(element,target,portalKey);'):source});}
 finally{delete globalThis[key];}
}
test('early no-scene status keeps full genuine error and enabled Retry in fixed external presentation',()=>fixture(async f=>{
 assert.equal(f.calls.length,0);const section=f.all.find(node=>node.props.className==='saved-workspace-read-status');assert.equal(section.props['data-saved-status-placement'],'external');const message=f.all.find(node=>node.props.role==='status'||node.props.role==='alert');assert.equal(message.props.role,'alert');assert.match(chromeText(message),/Saved workspace refresh unavailable/);const details=f.all.find(node=>node.type==='details');assert.match(chromeText(details),/Current document and local changes retained.*Original read failure retained/);assert.equal(details.props.open,undefined);const button=f.all.find(node=>node.type==='button');assert.equal(button.props.disabled,false);await act(async()=>button.props.onClick());assert.deepEqual(f.retries,['retry']);
},{scene:false}));
test('saved status resolves later scene ref and retires old Retry on host/status change and unmount',async()=>{
 let held,retries;
 await fixture(async f=>{
  retries=f.retries;assert.ok(f.calls.length);assert.ok(f.calls.every(value=>value===f.host.parentElement));assert.equal(f.all.find(node=>node.props.className==='saved-workspace-read-status').props['data-saved-status-placement'],'viewport');held=f.all.find(node=>node.type==='button').props.onClick;await act(async()=>held());assert.equal(retries.length,1);const other=sceneHost();f.sceneElement.current=other;await act(async()=>held());assert.equal(retries.length,1);let nodes=await f.render({});assert.ok(f.calls.some(value=>value===other.parentElement));await act(async()=>held());assert.equal(retries.length,1);const current=nodes.find(node=>node.type==='button').props.onClick;await act(async()=>current());assert.equal(retries.length,2);nodes=await f.render({status:{status:'reading'}});assert.equal(nodes.find(node=>node.props.role==='status'||node.props.role==='alert').props.role,'status');assert.equal(nodes.some(node=>node.type==='button'),false);await act(async()=>current());assert.equal(retries.length,2);nodes=await f.render({status:null});assert.equal(nodes.some(node=>node.props.className==='saved-workspace-read-status'),false);
 },{late:true});
 held();assert.equal(retries.length,2);
});
