import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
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
