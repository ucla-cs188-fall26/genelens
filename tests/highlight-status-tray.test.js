import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React from 'react';
import {mountedHighlight} from './helpers/highlight-controller.js';

function nodes(tree){if(!tree||typeof tree!=='object')return [];return [tree,...React.Children.toArray(tree.props?.children).flatMap(nodes)];}

test('mounted highlight keeps explicit reserved portal and native Save/Cancel ownership',{timeout:60000},()=>{
 const host={current:{id:'reserved-app-status-host'}};
 return mountedHighlight(async f=>{
  const navigation=f.holdNavigation();await f.pointer('pointerdown',0,5.05);await f.pointer('pointermove',0,3.05);await f.wheel(-120);await f.render();await f.pointer('pointerup',0,3.05);
  navigation.resolve();await f.render();await f.frame();
  const portal=f.statusPortalProps();assert.equal(portal.portal,host);assert.equal(portal.fullscreen,undefined);assert.equal(portal.style.position,'static');assert.equal(portal.style.pointerEvents,'none');
  const tree=nodes(portal.children),section=tree.find(node=>node.props?.['aria-label']==='Highlight status');assert.equal(section.props.className,'highlight-status-tray');
  const actions=tree.find(node=>node.props?.className==='highlight-status-actions');assert.ok(actions);
  assert.ok(nodes(actions).some(node=>node.type==='button'&&node.props.children==='Save highlight'));
  assert.equal(f.requests.length,0);await f.click('Save highlight');assert.equal(f.requests.length,1);assert.equal(f.document.annotations.length,1);
 },{genome:'hg38',chrom:'chr1',sceneChrom:'chr2',origin:1000,length:20,level:'genome',actionFactory:()=>({highlightStatusPortal:host})});
});

test('App reserves only one empty local-status host outside all scene chrome',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),scene=await readFile(new URL('../src/GenomeScene.jsx',import.meta.url),'utf8');
 assert.equal((app.match(/const highlightStatusPortal=useRef\(null\)/g)||[]).length,1);
 assert.match(app,/<SavedWorkspaceReadStatus[^\n]*\/>\s*<div className="highlight-status-host" ref=\{highlightStatusPortal\}\/>/);
 assert.ok(app.indexOf('<div className="highlight-status-host"')<app.indexOf('<div className="app-body">'));
 assert.match(app,/<GenomeScene\s+highlightStatusPortal=\{highlightStatusPortal\}/);
 assert.match(scene,/<SceneInteraction \{\.\.\.props\}/);
});

test('reserved tray CSS restores normal portal flow and keeps scrollbody separate from 44px actions',async()=>{
 const css=await readFile(new URL('../src/v4.css',import.meta.url),'utf8');
 const rule=selector=>{const start=css.indexOf(selector+' {');assert.ok(start>=0,selector);return css.slice(start,css.indexOf('}',start)+1);};
 assert.match(rule('.studio-app > .highlight-status-host:empty'),/display:none/);
 assert.match(rule('.studio-app > .highlight-status-host'),/flex:0 0 auto/);
 const outer=rule('.highlight-status-host > .highlight-status-portal');assert.match(outer,/position:static!important/);assert.match(outer,/transform:none!important/);assert.match(outer,/z-index:auto!important/);
 assert.match(rule('.highlight-status-host .highlight-status-tray'),/max-height:max\(60px,min\(180px,30dvh\)\)/);
 assert.match(rule('.highlight-status-tray .highlight-status-body'),/overflow:auto/);
 assert.match(rule('.highlight-status-tray .highlight-status-actions'),/flex:0 0 auto/);
 assert.match(rule('.highlight-status-tray .highlight-status-actions button'),/min-height:44px/);
});

test('only the reserved status wrapper overrides actual Drei behind-camera display hiding',async()=>{
 const drei=await readFile(new URL('../node_modules/@react-three/drei/web/Html.js',import.meta.url),'utf8'),css=await readFile(new URL('../src/v4.css',import.meta.url),'utf8');
 assert.match(drei,/isObjectBehindCamera\(group\.current, camera\)/);assert.match(drei,/el\.style\.display = visible\.current \? 'block' : 'none'/);
 const uncommented=css.replace(/\/\*[\s\S]*?\*\//g,'');
 const matches=[...uncommented.matchAll(/([^{}]+)\{([^{}]*display\s*:\s*block\s*!important[^{}]*)\}/g)].filter(match=>match[1].includes('highlight-status-portal'));assert.equal(matches.length,1);assert.equal(matches[0][1].trim(),'.highlight-status-host > .highlight-status-portal');
 assert.match(matches[0][2],/display:block!important/);assert.doesNotMatch(matches[0][1],/,/);
 // !important in the exact reserved-host selector wins over Drei's normal
 // inline display:none without changing the visibility of other scene HTML.
});
