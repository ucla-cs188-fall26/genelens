import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {transform} from 'esbuild';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
const require=createRequire(import.meta.url),url=new URL('../src/FeatureList.jsx',import.meta.url);
let source=await readFile(url,'utf8');
// Mount actual production state/subscriptions and capture actual JSX, not DOM
// layout. These are prospective contract tests; runtime implementation is held.
assert.ok(source.includes('return <section'));source=source.replace('return <section','captured=<section');
const end=source.lastIndexOf('\n}');assert.ok(end>0);source=source.slice(0,end)+'\nreturn null;'+source.slice(end)+'\nexport let captured;';
source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`);
const {code}=await transform(source,{loader:'jsx',format:'esm'}),module=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
function nodes(node){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
function text(node){return Array.isArray(node)?node.map(text).join(''):node&&typeof node==='object'?text(node.props?.children):node==null?'':String(node);}
const feature=(id,name)=>({id,name,start:102,end:108});
async function fixture(data){
 const oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const canvas={width:20,height:20},root=createRoot(canvas),selected=[];
 let closed=false;const close=async()=>{if(closed)return;closed=true;try{await act(async()=>root.unmount());}finally{if(oldAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;}};
 const render=async next=>{data=next??data;await act(async()=>root.render(React.createElement(module.FeatureList,{data,view:{center:105,span:20},onSelect:record=>selected.push(record)})));};
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();}
 catch(error){try{await close();}catch(cleanupError){throw new AggregateError([error,cleanupError],'Feature list fixture setup and cleanup failed');}throw error;}
 return {selected,render,get tree(){return module.captured;},close};
}
function row(tree,name){return nodes(tree).find(node=>node.type==='li'&&text(node).includes(name));}
function pick(node){return nodes(node).find(node=>node.type==='button');}

test('loaded browser truthfully labels retained hidden layers without removing their ordinary inspection',async()=>{
 const tracks=[{id:'kind-hidden',kind:'genes',features:[feature('a','Hidden by kind')]},{id:'id-hidden',kind:'custom',features:[feature('b','Hidden by source')]},{id:'shown',kind:'custom',enabled:false,features:[feature('c','Shown by canonical overlays')]}],f=await fixture({overlays:{genes:false,'id-hidden':false},tracks});
 try{assert.equal(nodes(f.tree).find(node=>node.type==='input').props.placeholder,'Filter loaded evidence');assert.match(text(f.tree),/loaded records/i);for(const name of ['Hidden by kind','Hidden by source']){const item=row(f.tree,name);assert.ok(item);assert.match(text(item),/Layer hidden/i);assert.notEqual(pick(item).props.disabled,true);await act(async()=>pick(item).props.onClick());}assert.match(text(row(f.tree,'Shown by canonical overlays')),/Layer shown/i);assert.equal(f.selected.length,2);assert.deepEqual(f.selected.map(record=>record.track),['kind-hidden','id-hidden']);assert.equal(f.selected[0].name,'Hidden by kind');}
 finally{await f.close();}
});

test('automatic projection invalidation updates readable status and disables ordinary selection with event-time protection',async()=>{
 let current=true;const listeners=new Set(),gate={isCurrent:()=>current,subscribe:listener=>{listeners.add(listener);return()=>listeners.delete(listener);}},f=await fixture({overlays:{},tracks:[{id:'automatic-motifs',kind:'custom',source:'Local versioned motif scan',[AUTOMATIC_PRESENTATION_GATE]:gate,features:[{...feature('motif','Retained automatic record'),details:{method:'original captured method'}}]}]});
 try{const before=pick(row(f.tree,'Retained automatic record'));assert.notEqual(before.props.disabled,true);current=false;await act(async()=>before.props.onClick());assert.equal(f.selected.length,0,'same-event invalidation must block even a retained pre-render callback');await act(async()=>{for(const listener of [...listeners])listener();});const item=row(f.tree,'Retained automatic record');assert.ok(item,'stale record remains readable');assert.match(text(item),/automatic projection.*no longer current/i);assert.match(text(item),/Local versioned motif scan/);assert.match(text(item),/original captured method/);assert.ok(nodes(item).some(node=>node.type==='details'));const button=pick(item);assert.equal(button.props.disabled,true);const described=String(button.props['aria-describedby']||'').split(/\s+/).filter(Boolean);assert.ok(described.length);const reasons=nodes(item).filter(node=>described.includes(node.props?.id));assert.ok(reasons.length);assert.match(reasons.map(text).join(' '),/no longer current|cannot.*select|selection.*unavailable/i);assert.ok(listeners.size>0);}
 finally{await f.close();}assert.equal(listeners.size,0,'mounted subscriptions release on unmount');
});

test('same record ID in different loaded sources retains distinct row identity and source-qualified inspection',async()=>{
 const f=await fixture({overlays:{},tracks:[{id:'one',kind:'genes',features:[feature('same','First source record')]},{id:'two',kind:'genes',features:[feature('same','Second source record')]}]});
 try{const first=row(f.tree,'First source record'),second=row(f.tree,'Second source record');assert.notEqual(first.key,second.key);await act(async()=>pick(first).props.onClick());await act(async()=>pick(second).props.onClick());assert.deepEqual(f.selected.map(record=>record.track),['one','two']);assert.deepEqual(f.selected.map(record=>record.id),['same','same']);}
 finally{await f.close();}
});

test('standalone loaded browser without canonical overlay policy never invents a shown layer',async()=>{
 const f=await fixture({tracks:[{id:'retained',kind:'genes',features:[feature('x','Policy unknown record')]}]});try{const item=row(f.tree,'Policy unknown record');assert.match(text(item),/Layer visibility unavailable/i);assert.doesNotMatch(text(item),/Layer shown|Layer hidden/);assert.notEqual(pick(item).props.disabled,true);await act(async()=>pick(item).props.onClick());assert.equal(f.selected[0].id,'x');}finally{await f.close();}
});

test('App passes canonical overlays even when loaded reference data has no visibility policy',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),marker='<FeatureListDialog data={',start=app.indexOf(marker);assert.ok(start>=0);const end=app.indexOf(' view=',start);assert.ok(end>start);const expression=app.slice(start+marker.length,end-1),trackData={tracks:[{id:'reference-loaded'}]},state={overlays:{'reference-loaded':false}};
 const projected=Function('trackData','state',`return (${expression});`)(trackData,state);assert.equal(projected.tracks,trackData.tracks);assert.equal(projected.overlays,state.overlays);assert.equal(trackData.overlays,undefined);
});
