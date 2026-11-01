import {createRequire} from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React from 'react';
import {mountedHighlight} from './helpers/highlight-controller.js';

function nodes(tree){if(!tree||typeof tree!=='object')return [];return [tree,...React.Children.toArray(tree.props?.children).flatMap(nodes)];}
function origin(f){const node=nodes(f.statusPortalProps().children).find(node=>node.props?.['aria-label']==='Drag origin');assert.ok(node);return {anchor:node.props['data-highlight-anchor'],domain:node.props['data-highlight-domain'],assembly:node.props['data-highlight-assembly'],contig:node.props['data-highlight-contig'],text:React.Children.toArray(node.props.children).join('')};}
function intervalText(f){const text=nodes(f.statusPortalProps().children).filter(node=>node.type==='div').map(node=>React.Children.toArray(node.props.children).filter(child=>typeof child!=='object').join('')).find(text=>text.includes(' bp · '));assert.ok(text,'visible interval is present');return text;}

test('stationary real contact saves exactly one base after layout-only resize for project and reference',{timeout:60000},async()=>{
 for(const reference of [false,true])await mountedHighlight(async f=>{
  const point=f.clientPoint(reference?0:-5.05,reference?5.05:0);await f.pointerClient('pointerdown',point);const captured=origin(f),interval=intervalText(f);
  await f.resize({top:90,width:1000,height:710});await f.frame();assert.equal(intervalText(f),interval);assert.deepEqual(origin(f),captured);
  await f.pointerClient('pointermove',point);assert.equal(intervalText(f),interval);await f.pointerClient('pointerup',point);assert.equal(f.requests.length,1);const saved=f.requests[0].payload.anchor;assert.equal(saved.end-saved.start,1);assert.equal(saved.start+(reference?0:100),captured.anchor);
 },reference?{genome:'hg38',chrom:'chr1',sceneChrom:'chr2',origin:1000,length:20,level:'genome'}:{});
});

test('layout preserves a dragged endpoint while later real camera zoom still reprojects the held contact',{timeout:60000},()=>mountedHighlight(async f=>{
 await f.pointer('pointerdown',-5.05);const captured=origin(f);const point=f.clientPoint(3.05);await f.pointerClient('pointermove',point);const dragged=intervalText(f);
 await f.resize({top:45,width:1000,height:710});await f.frame();assert.equal(intervalText(f),dragged);await f.pointerClient('pointermove',point);assert.equal(intervalText(f),dragged);
 f.camera.zoom=2;f.camera.updateProjectionMatrix();await f.frame();assert.notEqual(intervalText(f),dragged);assert.deepEqual(origin(f),captured);const zoomed=intervalText(f);
 await f.pointerClient('pointerup',point);assert.equal(f.requests.length,1);const saved=f.requests[0].payload.anchor;assert.ok([saved.start+100,saved.end-1+100].includes(captured.anchor));assert.ok(zoomed);
}));

test('actual dock view offsets preserve held endpoints through clearing and stationary release while pointer motion still updates focus',{timeout:60000},async()=>{
 for(const moveAfterLayout of [false,true])await mountedHighlight(async f=>{
  await f.pointer('pointerdown',-5.05);const captured=origin(f),point=f.clientPoint(3.05);await f.pointerClient('pointermove',point);const dragged=intervalText(f);
  f.camera.setViewOffset(1000,800,0,112,1000,800);f.camera.updateProjectionMatrix();await f.frame();assert.equal(intervalText(f),dragged);assert.deepEqual(origin(f),captured);await f.pointerClient('pointermove',point);assert.equal(intervalText(f),dragged);
  f.camera.clearViewOffset();f.camera.updateProjectionMatrix();await f.frame();assert.equal(intervalText(f),dragged);await f.pointerClient('pointermove',point);assert.equal(intervalText(f),dragged);
  let releasePoint=point;
  if(moveAfterLayout){releasePoint=f.clientPoint(7.05);await f.pointerClient('pointermove',releasePoint);assert.notEqual(intervalText(f),dragged);assert.deepEqual(origin(f),captured);}
  const beforeRelease=intervalText(f),match=beforeRelease.match(/:([\d,]+)–([\d,]+) ·/);assert.ok(match);const expected=[Number(match[1].replaceAll(',',''))-1,Number(match[2].replaceAll(',',''))];
  await f.pointerClient('pointerup',releasePoint);assert.equal(f.requests.length,1);const saved=f.requests[0].payload.anchor;assert.deepEqual([saved.start+100,saved.end+100],expected);assert.ok([saved.start+100,saved.end-1+100].includes(captured.anchor));
 });
});

test('actual project controller retains visible captured origin through tray resize, camera and sequence navigation',{timeout:60000},()=>mountedHighlight(async f=>{
 await f.pointer('pointerdown',-5.05);const captured=origin(f);assert.equal(captured.domain,'project');assert.equal(captured.assembly,'custom');assert.equal(captured.contig,'local');assert.equal(captured.text,`Drag origin: project · custom · local:${(captured.anchor+1).toLocaleString()}`);
 await f.resize({top:90,width:1000,height:710});await f.frame();assert.deepEqual(origin(f),captured);
 await f.pointer('pointermove',3.05);await f.pointer('pointermove',4.05,.3,{buttons:3});await f.wheel(-120);await f.transition({sceneLevel:'sequence',view:{center:110,span:20}});await f.frame();assert.deepEqual(origin(f),captured);
 await f.pointer('pointermove',3.05);await f.pointer('pointerup',3.05);assert.equal(f.requests.length,1);const saved=f.requests[0].payload.anchor;assert.ok([saved.start+100,saved.end-1+100].includes(captured.anchor));
}));

test('actual off-selected reference controller retains visible origin through resize and frozen browse ACK',{timeout:60000},()=>mountedHighlight(async f=>{
 const navigation=f.holdNavigation();await f.pointer('pointerdown',0,5.05);const captured=origin(f);assert.equal(captured.domain,'reference');assert.equal(captured.assembly,'hg38');assert.equal(captured.contig,'chr2');assert.equal(captured.text,`Drag origin: reference · hg38 · chr2:${(captured.anchor+1).toLocaleString()}`);
 await f.resize({top:90,width:1000,height:710});await f.frame();assert.deepEqual(origin(f),captured);await f.pointer('pointermove',0,3.05);await f.wheel(-120);await f.render();await f.pointer('pointerup',0,3.05);assert.deepEqual(origin(f),captured);assert.equal(f.requests.length,0);
 navigation.resolve();await f.render();await f.frame();await f.resize({width:390,height:360});await f.frame();assert.deepEqual(origin(f),captured);assert.equal(f.requests.length,0);await f.click('Save highlight');assert.equal(f.requests.length,1);const saved=f.requests[0].payload.anchor;assert.ok([saved.start,saved.end-1].includes(captured.anchor));
},{genome:'hg38',chrom:'chr1',sceneChrom:'chr2',origin:1000,length:20,level:'genome'}));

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
 const host='<div className="highlight-status-host" data-highlight-tool-active={interactionMode===\'highlight\'} ref={highlightStatusPortal}/>';
 assert.equal(app.split(host).length-1,1,'Exactly one empty host remains outside scene chrome');
 const savedStatus=app.indexOf('<SavedWorkspaceReadStatus '),hostPosition=app.indexOf(host),body=app.indexOf('<div className="app-body">');
 assert.ok(savedStatus>=0&&savedStatus<hostPosition&&hostPosition<body,'Saved-read status precedes the reserved host; all scene chrome remains inside the later app body');
 // Attribute order is not the portal contract: viewer registration may precede
 // it, but the same actual GenomeScene opening tag must retain this binding.
 assert.match(app,/<GenomeScene\b[^>]*\bhighlightStatusPortal=\{highlightStatusPortal\}/);
 assert.match(scene,/<SceneInteraction \{\.\.\.props\}/);
});

test('reserved tray CSS restores normal portal flow and keeps scrollbody separate from 44px actions',async()=>{
 const css=await readFile(new URL('../src/v4.css',import.meta.url),'utf8');
 const rule=selector=>{const start=css.indexOf(selector+' {');assert.ok(start>=0,selector);return css.slice(start,css.indexOf('}',start)+1);};
 assert.match(rule('.studio-app > .highlight-status-host:empty:not([data-highlight-tool-active="true"])'),/display:none/);
 const host=rule('.studio-app > .highlight-status-host');
 assert.match(host,/--highlight-status-budget:max\(60px,min\(180px,30dvh\)\)/);
 assert.match(host,/flex:0 0 var\(--highlight-status-budget\)/);
 assert.match(host,/height:var\(--highlight-status-budget\)/);
 assert.match(rule('.studio-app > .highlight-status-host:empty[data-highlight-tool-active="true"]::before'),/content:"Highlight interval:/);
 assert.doesNotMatch(css,/\.highlight-status-host\[data-highlight-tool-active="false"\]\s*\{/,'Leaving the tool must not hide a populated retained status');
 const outer=rule('.highlight-status-host > .highlight-status-portal');assert.match(outer,/position:static!important/);assert.match(outer,/transform:none!important/);assert.match(outer,/z-index:auto!important/);
 assert.match(rule('.highlight-status-host .highlight-status-tray'),/max-height:max\(60px,min\(180px,30dvh\)\)/);
 assert.match(rule('.highlight-status-tray .highlight-status-body'),/overflow:auto/);
 assert.match(rule('.highlight-status-tray .highlight-status-actions'),/flex:0 0 auto/);
 assert.match(rule('.highlight-status-tray .highlight-status-actions'),/flex-wrap:nowrap/);
 const actionButton=rule('.highlight-status-tray .highlight-status-actions button');
 for(const declaration of ['flex:1 1 0','min-width:44px','min-height:44px','white-space:normal','overflow-wrap:anywhere'])assert.ok(actionButton.includes(declaration),declaration);
});

test('only the reserved status wrapper overrides actual Drei behind-camera display hiding',async()=>{
 const drei=await readFile(createRequire(import.meta.url).resolve('@react-three/drei/web/Html.js'),'utf8'),css=await readFile(new URL('../src/v4.css',import.meta.url),'utf8');
 assert.match(drei,/isObjectBehindCamera\(group\.current, camera\)/);assert.match(drei,/el\.style\.display = visible\.current \? 'block' : 'none'/);
 const uncommented=css.replace(/\/\*[\s\S]*?\*\//g,'');
 const matches=[...uncommented.matchAll(/([^{}]+)\{([^{}]*display\s*:\s*block\s*!important[^{}]*)\}/g)].filter(match=>match[1].includes('highlight-status-portal'));assert.equal(matches.length,1);assert.equal(matches[0][1].trim(),'.highlight-status-host > .highlight-status-portal');
 assert.match(matches[0][2],/display:block!important/);assert.doesNotMatch(matches[0][1],/,/);
 // !important in the exact reserved-host selector wins over Drei's normal
 // inline display:none without changing the visibility of other scene HTML.
});
