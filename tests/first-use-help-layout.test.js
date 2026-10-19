import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),css=await readFile(new URL('../src/v4.css',import.meta.url),'utf8'),require=createRequire(import.meta.url);
const match=app.match(/\{(hintOpen && !toolOpen && <aside className="first-use-hints">.*?<\/aside>)\}/s);assert.ok(match);
const {code}=await transform(`import React from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};export function render({hintOpen=true,toolOpen=false,setHintOpen,localStorage}){return (${match[1]});}`,{loader:'jsx',format:'esm'}),{render}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const nodes=node=>!node||typeof node!=='object'?[]:[node,...[node.props?.children].flat(Infinity).flatMap(nodes)],text=node=>node==null||typeof node==='boolean'?'':typeof node!=='object'?String(node):[node.props?.children].flat(Infinity).map(text).join('');

test('actual first-use help producer is outside app-body/scene and retains text, focusable scroll region and original dismissal preference',()=>{
 const calls=[],saved=new Map(),tree=render({setHintOpen:value=>calls.push(value),localStorage:{setItem:(key,value)=>saved.set(key,value)}}),all=nodes(tree);assert.equal((app.match(/className="first-use-hints"/g)||[]).length,1);assert.ok(match.index<app.indexOf('<div className="app-body">'));assert.ok(match.index>app.indexOf('<SavedWorkspaceReadStatus '));const content=all.find(node=>node.props?.className==='first-use-hints-text');assert.equal(content.props.tabIndex,0);assert.equal(content.props['aria-label'],'Schematic genome workspace guidance');assert.match(text(content),/Drag empty space to rotate\. Drag on readable sequence to select\. Scroll to zoom\./);assert.match(text(content),/Click a base or boundary to type\. Pin places a note between bases\. F frames the selection\./);assert.ok(all.every(node=>node.props.autoFocus===undefined));const button=all.find(node=>node.type==='button');assert.equal(text(button),'Got it');assert.equal(tree.props.children[1],button);assert.deepEqual(calls,[]);button.props.onClick();assert.deepEqual(calls,[false]);assert.equal(saved.get('biolens:hints-dismissed'),'1');
});

test('normal-flow guidance reserves space and bounds only its text scrollport rather than overlaying or passing through scene targets',()=>{
 const strip=css.match(/\.studio-app\.spec2-app > \.first-use-hints \{([^}]+)\}/)?.[1],body=css.match(/\.studio-app\.spec2-app > \.first-use-hints > \.first-use-hints-text \{([^}]+)\}/)?.[1];assert.ok(strip&&body);assert.match(strip,/position:relative/);assert.match(strip,/inset:auto/);assert.match(strip,/flex:0 0 auto/);assert.match(strip,/grid-template-columns:minmax\(0,1fr\) auto/);assert.match(strip,/max-height:min\(180px,25dvh\)/);assert.doesNotMatch(strip,/pointer-events:none|position:absolute|font-size/);assert.match(body,/overflow:auto/);assert.match(body,/min-height:0/);assert.match(body,/calc\(min\(180px,25dvh\) - 16px\)/);assert.match(css,/\.first-use-hints > button \{[^}]*min-height:44px/);
});

test('first-use guidance honors dismissed preference and canonical scientific-tool visibility without changing that preference',()=>{
 const calls=[],props={setHintOpen:value=>calls.push(value),localStorage:{setItem:()=>calls.push('persist')}};assert.equal(render({...props,hintOpen:false}),false);assert.equal(render({...props,toolOpen:true}),false);assert.equal(render({...props,toolOpen:false}).type,'aside');assert.deepEqual(calls,[]);assert.match(app,/const toolOpen = \["alphafold", "research", "training", "analysis"\]\.includes\(shownPanel\)/);
});
