import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
const require=createRequire(import.meta.url),app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),css=await readFile(new URL('../src/v4.css',import.meta.url),'utf8');
function menuCallback(name,environment){
 const ast=require('@babel/parser').parse(app,{sourceType:'module',plugins:['jsx']});let callbacks;
 function visit(node){if(!node||typeof node!=='object')return;if(node.type==='VariableDeclarator'&&node.id?.name==='menuCallbacks')callbacks=node.init;for(const value of Object.values(node))if(value&&typeof value==='object')Array.isArray(value)?value.forEach(visit):visit(value);}visit(ast);
 const property=callbacks.properties.find(node=>node.key.name===name);assert.ok(property,`actual shared menu callback ${name}`);
 return Function(...Object.keys(environment),`return (${app.slice(property.value.start,property.value.end)});`)(...Object.values(environment));
}
async function component(file,replace){let source=await readFile(new URL('../src/'+file,import.meta.url),'utf8');source=source.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`);for(const [from,to] of replace)source=source.replace(from,to);const {code}=await transform(source,{loader:'jsx',format:'esm'});return (await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default;}
const Modebar=await component('WorkspaceModebar.jsx',[["import { Dna } from 'lucide-react';",'const Dna="test-dna";']]),Guidance=await component('NavigationHintsDialog.jsx',[["import Modal from './WorkspaceModal.jsx';",'const Modal="test-modal";']]);
const nodes=node=>!node||typeof node!=='object'?[]:[node,...[node.props?.children].flat(Infinity).flatMap(nodes)],text=node=>node==null||typeof node==='boolean'?'':typeof node!=='object'?String(node):[node.props?.children].flat(Infinity).map(text).join('');

test('first-use entry is compact in existing modebar and only deliberate activation opens guidance',()=>{
 const calls=[],props={nav:[],shownPanel:'explore',projectName:'P',onActivatePanel(){},onHints:()=>calls.push('open')},tree=Modebar({...props,showHints:true}),all=nodes(tree),entry=all.find(node=>node.props?.className==='first-use-hints'),button=nodes(entry).find(node=>node.type==='button');assert.ok(entry);assert.equal(text(button),'Workspace hints');assert.equal(button.props['aria-haspopup'],'dialog');assert.ok(all.every(node=>node.props.autoFocus===undefined));assert.deepEqual(calls,[]);button.props.onClick();assert.deepEqual(calls,['open']);assert.equal(nodes(Modebar({...props,showHints:false})).some(node=>node.props?.className==='first-use-hints'),false);assert.doesNotMatch(app,/className="first-use-hints"/);assert.match(app,/showHints=\{hintOpen&&!toolOpen\}/);assert.match(css,/\.studio-modebar > \.first-use-hints \{[^}]*position:static/);
});

test('canonical deliberate guidance retains original full text, scrollable keyboard region and separate Got it',()=>{
 const calls=[],tree=Guidance({onClose:()=>calls.push('close'),onDismiss:()=>calls.push('dismiss')}),all=nodes(tree),body=all.find(node=>node.props?.className==='first-use-hints-text'),button=all.find(node=>node.type==='button');assert.equal(tree.type,'test-modal');assert.equal(tree.props.title,'Navigation and editing hints');assert.equal(body.props.tabIndex,0);assert.match(text(body),/Drag empty space to rotate\. Drag on readable sequence to select\. Scroll to zoom\./);assert.match(text(body),/Click a base or boundary to type\. Pin places a note between bases\. F frames the selection\./);assert.equal(text(button),'Got it');assert.ok(all.every(node=>node.props.autoFocus===undefined));assert.equal(tree.props.children[1],button);assert.deepEqual(calls,[]);button.props.onClick();tree.props.onClose();assert.deepEqual(calls,['dismiss','close']);assert.match(css,/\.modal > \.first-use-hints-text \{[^}]*max-height:min\(160px,25dvh\)[^}]*overflow:auto/);assert.match(css,/\.first-use-hints-text \+ button \{ min-height:44px/);
});

test('App keeps dismissal preference and no default modal while explicit Help reopens the same canonical dialog',async()=>{
 const element=app.match(/<NavigationHintsDialog onClose=.*?\/>/s)?.[0];assert.ok(element);const {code}=await transform(`import React from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};const NavigationHintsDialog='test-guidance';export function make({setHintOpen,setModal,localStorage}){return ${element};}`,{loader:'jsx',format:'esm'}),{make}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')),calls=[],saved=new Map(),tree=make({setHintOpen:value=>calls.push(value),setModal:value=>calls.push(value),localStorage:{setItem:(key,value)=>saved.set(key,value)}});assert.deepEqual(calls,[]);tree.props.onClose();assert.deepEqual(calls,[null]);tree.props.onDismiss();assert.deepEqual(calls,[null,false,null]);assert.equal(saved.get('biolens:hints-dismissed'),'1');assert.match(app,/modal === 'workspace-hints' && <NavigationHintsDialog/);const reopen=[];menuCallback('onHints',{setHintOpen:value=>reopen.push(['hint',value]),setModal:value=>reopen.push(['modal',value])})();assert.deepEqual(reopen,[['hint',true],['modal','workspace-hints']]);assert.match(app,/const toolOpen = \["alphafold", "research", "training", "analysis"\]\.includes\(shownPanel\)/);
});
