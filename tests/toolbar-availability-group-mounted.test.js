import test from 'node:test';
import assert from 'node:assert/strict';
import React,{useRef,useLayoutEffect,useImperativeHandle} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
const props={navigationDisabled:true,tracksVisible:true,shelfOrder:[],shelfDensity:'comfortable',mode:'navigate',spanLabel:'SIMULATED 100 bases'};
const names=['Pan left','Pan right','Zoom out','Zoom in'];
test('actual replay toolbar shares one visible reason and links every original disabled control to a unique description',async()=>{
 await mountedChrome('WorkspaceViewportToolbar',props,async({all,render})=>{
  const controls=all.filter(node=>names.includes(node.props['aria-label']));assert.equal(controls.length,4);assert.ok(controls.every(node=>node.props.disabled===true));
  const reasons=all.filter(node=>node.props['data-settings-availability-group']);assert.equal(reasons.length,1);assert.equal(reasons[0].props.tabIndex,0,'one visible explanation is keyboard reachable');assert.match(chromeText(reasons[0]),/pan and zoom.*replay/i);
  const ids=controls.map(node=>node.props['aria-describedby']);assert.ok(ids.every(id=>typeof id==='string'&&id));assert.equal(new Set(ids).size,4);
  for(const id of ids){const descriptions=all.filter(node=>node.props.id===id);assert.equal(descriptions.length,1);assert.match(chromeText(descriptions[0]),/unavailable.*replay/i);}
  const live=await render({navigationDisabled:false});assert.equal(live.filter(node=>node.props['data-settings-availability-group']).length,0);assert.ok(live.filter(node=>names.includes(node.props['aria-label'])).every(node=>!node.props.disabled));
 });
});
test('two actual toolbar instances retain distinct description IDs and independent visible explanations',async()=>{
 await mountedChrome('WorkspaceViewportToolbar',props,async({all})=>{
  const controls=all.filter(node=>names.includes(node.props['aria-label']));assert.equal(controls.length,8);assert.equal(new Set(controls.map(node=>node.props['aria-describedby'])).size,8);assert.equal(all.filter(node=>node.props['data-settings-availability-group']).length,2);
 },{wrap:(Component,value)=>React.createElement(React.Fragment,null,React.createElement(Component,value),React.createElement(Component,value))});
});

test('actual disabled destination arrival focuses its visible shared reason once; retired owner cannot reuse it',async()=>{
 const nodes=new Set(),focuses=[],owner={},request={id:'settings.navigation.pan-left',token:{},isCurrent:()=>true};
 const Host=React.forwardRef(function Host({tag,...props},ref){const state=useRef(null);if(!state.current)state.current={isConnected:true,focus(){focuses.push(this);}};const node=state.current;node.props=props;node.disabled=!!props.disabled;useImperativeHandle(ref,()=>node,[node]);useLayoutEffect(()=>{nodes.add(node);return()=>{node.isConnected=false;nodes.delete(node);};},[]);return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));});
 const hostFactory=()=>({create:(type,value,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...value,tag:type}:value,...children),snapshot:()=>({children:[...nodes].map(node=>({type:node.props.tag,props:node.props}))}),nodes});
 await mountedChrome('WorkspaceViewportToolbar',{...props,focusRequest:request,focusOwner:owner},async({render})=>{
  assert.equal(focuses.length,1);assert.equal(focuses[0].props['data-settings-availability-group'],true);assert.equal(focuses[0].props.tabIndex,0);await render({});assert.equal(focuses.length,1);
  await render({focusOwner:{}});assert.equal(focuses.length,1,'a consumed token cannot cross owner scope');
  await render({focusRequest:{id:request.id,token:{},isCurrent:()=>false}});assert.equal(focuses.length,1);
  await render({navigationDisabled:false,focusRequest:{id:request.id,token:{},isCurrent:()=>true}});assert.equal(focuses.length,2);assert.equal(focuses[1].props['aria-label'],'Pan left');
 },{hostFactory,settingsProviderProps:value=>({panel:'scene-controls',owner:value.focusOwner,request:value.focusRequest})});
});

test('graphics and metadata reasons stay independently visible and healthy callbacks remain literal',async()=>{
 const calls=[],onPanLeft=()=>calls.push('pan');
 await mountedChrome('WorkspaceViewportToolbar',{...props,graphicsLost:true,metadataStatus:'pending',metadataAssembly:'SIMULATED',onPanLeft},async({all,render})=>{
  const separate=all.filter(node=>node.props['data-settings-unavailable']&&!node.props.className);assert.ok(separate.some(node=>chromeText(node).includes('graphics recovery')));assert.ok(separate.some(node=>chromeText(node).includes('already being read')));
  const live=await render({navigationDisabled:false});const pan=live.find(node=>node.props['aria-label']==='Pan left');assert.equal(pan.props.onClick,onPanLeft);pan.props.onClick();assert.deepEqual(calls,['pan']);
 });
});
