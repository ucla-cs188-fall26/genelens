import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{useContext} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {transform} from 'esbuild';
import {presentationBudgets} from '../shared/adaptive-presentation.js';

const require=createRequire(import.meta.url);
const source=await readFile(new URL('../src/ScenePresentationContext.jsx',import.meta.url),'utf8');
// Compile the actual module. Only the Drei leaf is substituted; context
// creation, providers, useContext and the wrapper body remain real React.
const isolated=source
  .replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`)
  .replace("import {Html as DreiHtml} from '@react-three/drei';",'const DreiHtml=props=>{globalThis.__scenePresentationLeaf=props;return null;};')
  .replace("from '../shared/adaptive-presentation.js'",`from ${JSON.stringify(new URL('../shared/adaptive-presentation.js',import.meta.url).href)}`)
  .replace("from './presentation-budget-context.js'",`from ${JSON.stringify(new URL('../src/presentation-budget-context.js',import.meta.url).href)}`);
const {code}=await transform(isolated,{loader:'jsx',format:'esm'});
const module=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
const {Html,HtmlPortalContext,PresentationBudgetContext}=module;

function readLeaf(props,portal){
  try{
    renderToStaticMarkup(React.createElement(HtmlPortalContext.Provider,{value:portal},React.createElement(Html,props)));
    return globalThis.__scenePresentationLeaf;
  }finally{delete globalThis.__scenePresentationLeaf;}
}

test('scene Html keeps portal ownership, default stacking, props and minimum font',()=>{
  const portal={current:{id:'actual-scene-portal'}},position=[1,2,3];
  const props=readLeaf({position,center:true,children:'Label'},portal);
  assert.equal(props.portal,portal);
  assert.equal(props.position,position);assert.equal(props.center,true);assert.equal(props.children,'Label');
  assert.deepEqual(props.zIndexRange,[8,0]);
  assert.deepEqual(props.style,{pointerEvents:'auto',fontSize:12});
  assert.deepEqual(readLeaf({style:{fontSize:8,color:'red',pointerEvents:'none'}},null).style,{pointerEvents:'none',fontSize:12,color:'red'});
  assert.equal(readLeaf({style:{fontSize:18}},portal).style.fontSize,18);
  assert.equal(readLeaf({style:{fontSize:'30px'}},portal).style.fontSize,12);
  assert.deepEqual(readLeaf({zIndexRange:[3,1]},portal).zIndexRange,[3,1]);
});

test('scene Html accepts explicit reserved status portal without changing default context ownership',()=>{
  const context={current:{id:'scene'}},explicit={current:{id:'status-host'}};
  const props=readLeaf({portal:explicit,wrapperClass:'highlight-status-portal',style:{position:'static',pointerEvents:'none',width:'100%'}},context);
  assert.equal(props.portal,explicit);assert.equal(props.wrapperClass,'highlight-status-portal');
  assert.equal(props.style.position,'static');assert.equal(props.style.pointerEvents,'none');assert.deepEqual(props.zIndexRange,[8,0]);
  assert.equal(readLeaf({},context).portal,context);assert.equal(readLeaf({portal:null},context).portal,context);
});

test('scene budget context retains default identity and nearest provider',()=>{
  let observed;
  function ReadBudget(){observed=useContext(PresentationBudgetContext);return null;}
  renderToStaticMarkup(React.createElement(ReadBudget));assert.equal(observed,presentationBudgets.full);
  const selected={evidenceBins:7};
  renderToStaticMarkup(React.createElement(PresentationBudgetContext.Provider,{value:selected},React.createElement(ReadBudget)));
  assert.equal(observed,selected);
});

test('scene assembly uses shared singleton contexts without moving providers',async()=>{
  const scene=await readFile(new URL('../src/GenomeScene.jsx',import.meta.url),'utf8');
  assert.match(scene,/import \{Html,HtmlPortalContext,PresentationBudgetContext,SceneViewInformationProvider\} from '\.\/ScenePresentationContext\.jsx'/);
  assert.doesNotMatch(scene,/createContext\(/);
  assert.equal((scene.match(/<HtmlPortalContext\.Provider value=\{htmlPortal\}>/g)||[]).length,1);
  assert.equal((scene.match(/<PresentationBudgetContext\.Provider value=\{presentationBudgets\[renderTier\]\}>/g)||[]).length,1);
  assert.doesNotMatch(source,/from ['"].*(?:GenomeScene|SceneAnnotations|EvidenceLane)/);
});
