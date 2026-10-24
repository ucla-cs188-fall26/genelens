import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
const require=createRequire(import.meta.url),file=new URL('../src/TissuePreparationPreview.jsx',import.meta.url);
let source=await readFile(file,'utf8');
source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>{
 const href=path.startsWith('.')?new URL(path,file).href:pathToFileURL(require.resolve(path)).href;
 if(path.endsWith('/tissue-preparation-presentation.js'))return `import {projectTissuePreparation as originalProject} from ${JSON.stringify(href)};const projectTissuePreparation=(...args)=>{globalThis.__tissuePreviewProbe.builds++;return originalProject(...args);};`;
 return `import ${binding} from ${JSON.stringify(href)};`;
});
source=source.replace('return <section','capture(<section').replace(/<\/section>;\r?\n}/,'</section>);return null;\n}');
const {code}=await transform(`let capture;export function setup(fn){capture=fn;}\n${source}`,{loader:'jsx',format:'esm'}),module=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
async function fixture(run){
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT,oldProbe=globalThis.__tissuePreviewProbe;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.__tissuePreviewProbe={builds:0};
 const actor=createVerifiedToolActor('tissue-user'),exports=[];let tree;
 module.setup(t=>{tree=t;});
 const rows=Array.from({length:1001},(_,i)=>({gene:`G${i}`,tissue:'blood',median_TPM:i,source:'user label'}));
 const raw=JSON.stringify({patient:{candidate_genes:[{gene:'G0',prior:0.25}],budget:1500},config:{budget:2000.5},expression:rows});
 let props={input:raw,owner:{},sourceContext:{actorId:'tissue-user',workspaceId:'w',kind:'tissue',source:'supplied-scenario'},readOnly:true,onExport:value=>exports.push(value)};
 const canvas={width:20,height:20},root=createRoot(canvas);
 const nodes=()=>{const out=[];function visit(n){if(!n||typeof n!=='object')return;out.push(n);for(const c of [n.props?.children].flat(Infinity))visit(c);}visit(tree);return out;};
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(module.default,props)));};
 const button=label=>nodes().find(n=>n.type==='button'&&(n.props?.['aria-label']===label||n.props?.children===label));
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({raw,rows,exports,nodes,render,button,activate:actor.activate,revoke:()=>activateWorkspaceFieldActor(null),get builds(){return globalThis.__tissuePreviewProbe.builds;}});}
 finally{await act(async()=>root.unmount());actor.retire();if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;if(oldProbe===undefined)delete globalThis.__tissuePreviewProbe;else globalThis.__tissuePreviewProbe=oldProbe;}
}
test('actual tissue preview pages all1001 original rows and never rebuilds whole input on page/neutral updates',()=>fixture(async f=>{
 const rows=()=>f.nodes().filter(n=>typeof n.props?.['data-tissue-row']==='string'&&n.props['data-tissue-row'].startsWith('expression:'));
 assert.equal(rows().length,50);assert.equal(rows()[0].props['data-tissue-row'],'expression:0');assert.equal(f.builds,1);
 for(let page=0;page<20;page++)await act(async()=>f.button('Next expression page').props.onClick());
 assert.equal(rows().length,1);assert.equal(rows()[0].props['data-tissue-row'],'expression:1000');assert.equal(f.builds,1);
 await f.render({onExport:value=>f.exports.push(value)});assert.equal(f.builds,1);
 await act(async()=>f.button('Export original tissue input').props.onClick());assert.deepEqual(f.exports,[f.raw]);
}));
test('actual tissue preview readonly inspection exports current original but stale actor/source callbacks cannot',()=>fixture(async f=>{
 const oldExport=f.button('Export original tissue input').props.onClick,oldPage=f.button('Next expression page').props.onClick;
 await act(async()=>{f.revoke();oldExport();oldPage();});assert.deepEqual(f.exports,[]);
 f.activate('other');assert.equal(f.nodes().some(n=>n.props?.['data-tissue-row']),false);
 f.activate('tissue-user');await act(async()=>oldExport());assert.deepEqual(f.exports,[]);
 await f.render({owner:{},sourceContext:{actorId:'tissue-user',workspaceId:'w',kind:'tissue',source:'replacement'}});
 await act(async()=>oldExport());assert.deepEqual(f.exports,[]);
 await act(async()=>f.button('Export original tissue input').props.onClick());assert.deepEqual(f.exports,[f.raw]);
}));
