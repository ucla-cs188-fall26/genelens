import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
const model={id:'tx',name:'SIMULATED gene',start:100,end:114,strand:'+',transcriptSource:{track:'tx',source:'SIMULATED',sourceVersion:'v1'},details:{transcriptModel:{id:'TX1',status:'noncoding',strand:'+',exons:[{start:100,end:114}]}}};
const report={external:true,models:1,displayedModels:1,parts:1,geometryParts:1};function sceneHost(){const parent={nodeType:1,isConnected:true,clientLeft:0,clientTop:0,scrollLeft:0,scrollTop:0,getBoundingClientRect:()=>({left:5,top:10,width:320,height:444}),contains(node){return node.parentElement===this;}};return {nodeType:1,isConnected:true,parentElement:parent,getBoundingClientRect:()=>({left:20,top:54,width:300,height:400})};}
let serial=0;
// Actual React/components/hooks; portal DOM insertion alone is a controlled
// boundary. Native viewport rectangles and expansion are separate browser proof.
async function fixture(run,{late=false}={}){
 const key='__transcriptPortal'+(++serial),host=sceneHost(),sceneElement={current:late?null:host},calls=[],selected=[];globalThis[key]={portal:(element,target,key)=>{calls.push(target);return React.cloneElement(element,{key});}};
 function LateHost({Component,props}){useLayoutEffect(()=>{sceneElement.current=host;return()=>{sceneElement.current=null;};},[]);return React.createElement(Component,props);}
 try{await mountedChrome('TranscriptContextFallback',{sceneElement,report,models:[model],scope:{},canInspect:()=>true,onSelect:(value,options)=>selected.push({value,options})},async ui=>run({...ui,sceneElement,host,calls,selected}),{wrap:late?(Component,props)=>React.createElement(LateHost,{Component,props}):undefined,sourceTransform:(source,url)=>url.pathname.endsWith('/TranscriptContextFallback.jsx')?source.replace("import {createPortal} from 'react-dom';",'const createPortal=(element,target,portalKey)=>globalThis['+JSON.stringify(key)+'].portal(element,target,portalKey);'):source});}
 finally{delete globalThis[key];}
}
test('actual fallback resolves a later-sibling initial scene ref and keeps original controls in a collapsed viewport panel',()=>fixture(async f=>{
 assert.ok(f.calls.length);assert.ok(f.calls.every(host=>host===f.host.parentElement));const layer=f.all.find(node=>node.props['data-viewport-feedback-layer']);assert.deepEqual(layer.props.style,{position:'absolute',left:15,top:44,width:300,height:400,pointerEvents:'none'});const aside=f.all.find(node=>node.type==='aside');assert.equal(aside.props['data-transcript-panel-placement'],'viewport');const outer=f.all.find(node=>node.type==='details'&&chromeText(node).includes('Transcript context'));assert.notEqual(outer.props.open,true);assert.ok(f.all.some(node=>node.type==='summary'&&chromeText(node)==='Transcript context'));assert.ok(f.all.some(node=>node.type==='p'&&chromeText(node)==='Inspect without moving the camera.'));assert.ok(f.all.some(node=>chromeText(node).includes('separate panel')));
 const chooser=f.all.find(node=>node.type==='select');await act(async()=>{chooser.props.onKeyDown({key:'End',ctrlKey:false,metaKey:false});chooser.props.onChange({target:{value:'0'}});});assert.equal(f.selected.length,1);assert.equal(f.selected[0].value,model);assert.deepEqual(f.selected[0].options,{zoom:false});
},{late:true}));
test('fallback rejects a held chooser after host replacement before React and clears portal output on report removal',()=>fixture(async f=>{
 const held=f.all.find(node=>node.type==='select').props.onChange,other=sceneHost();f.sceneElement.current=other;await act(async()=>held({target:{value:'0'}}));assert.equal(f.selected.length,0);let nodes=await f.render({});assert.ok(f.calls.some(host=>host===other.parentElement));await act(async()=>held({target:{value:'0'}}));assert.equal(f.selected.length,0,'retired native chooser cannot adopt replacement portal');const current=nodes.find(node=>node.type==='select').props.onChange;other.isConnected=false;await act(async()=>current({target:{value:'0'}}));assert.equal(f.selected.length,0);nodes=await f.render({report:null});assert.equal(nodes.some(node=>node.type==='aside'),false);
}));
test('same browser-card parent does not revive a held chooser for a replacement scene',()=>fixture(async f=>{
 const held=f.all.find(node=>node.type==='select').props.onChange,other=sceneHost();other.parentElement=f.host.parentElement;f.sceneElement.current=other;await act(async()=>held({target:{value:'0'}}));assert.equal(f.selected.length,0);await f.render({});await act(async()=>held({target:{value:'0'}}));assert.equal(f.selected.length,0,'actual keyed React child cleanup retires old chooser even when portal parent is reused');
}));
