import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {activateWorkspaceFieldActor,workspaceFieldStore} from '../src/workspace-field-owner.js';
const require=createRequire(import.meta.url),file=new URL('../src/TissuePreparationPreview.jsx',import.meta.url);
let source=await readFile(file,'utf8');
source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>{
 const href=path.startsWith('.')?new URL(path,file).href:pathToFileURL(require.resolve(path)).href;
 if(path.endsWith('/tissue-preparation-fields.js'))return `import {readTissuePreparationInputFields as originalRead,patchTissuePreparationField} from ${JSON.stringify(href)};const readTissuePreparationInputFields=(...args)=>{globalThis.__tissuePreviewProbe.builds++;return originalRead(...args);};`;
 return `import ${binding} from ${JSON.stringify(href)};`;
});
source=source.replace('return <section','capture(<section').replace(/<\/section>;\r?\n}/,'</section>);return null;\n}');
const {code}=await transform(`let capture;export function setup(fn){capture=fn;}\n${source}`,{loader:'jsx',format:'esm'}),module=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
let candidateSerial=0;
async function fixture(run,{editable=false,candidateProvider=false}={}){
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT,oldProbe=globalThis.__tissuePreviewProbe;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.__tissuePreviewProbe={builds:0};
 const actor=createVerifiedToolActor('tissue-user'),exports=[],changes=[];let tree,guard;
 module.setup(t=>{tree=t;});
 const rows=Array.from({length:1001},(_,i)=>({gene:`G${i}`,tissue:'blood',median_TPM:i,source:'user label'}));
 const raw=JSON.stringify({patient:{candidate_genes:[{gene:'G0',prior:0.25}],budget:1500},config:{budget:2000.5},expression:rows});
 const workspaceId=candidateProvider?'candidate-fixture-'+(++candidateSerial):'w';
 let props={input:raw,owner:{},sourceContext:{actorId:'tissue-user',workspaceId,kind:'tissue',source:'supplied-scenario'},readOnly:!editable,onExport:value=>exports.push(value),registerPreparationGuard:read=>{guard=read;return()=>{if(guard===read)guard=null;};}};
 const entry=candidateProvider?workspaceFieldStore.acquire(workspaceId,'research:tool:tissue','input',raw):null;
 const canvas={width:20,height:20},root=createRoot(canvas);
 const nodes=()=>{const out=[];function visit(n){if(!n||typeof n!=='object')return;out.push(n);for(const c of [n.props?.children].flat(Infinity))visit(c);}visit(tree);return out;};
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(module.default,props)));};
 if(editable)props.onChange=text=>{if(entry)workspaceFieldStore.set(entry,text);changes.push(text);props={...props,input:text};root.render(React.createElement(module.default,props));return true;};
 if(entry){props.readInputReceipt=expected=>workspaceFieldStore.value(entry)===expected?workspaceFieldStore.receipt(entry):null;props.isInputReceiptCurrent=receipt=>workspaceFieldStore.receiptCurrent(receipt);props.writeCandidateInput=(text,receipt)=>{if(props.readOnly||!workspaceFieldStore.receiptCurrent(receipt))return {accepted:false};const own=workspaceFieldStore.setWithReceipt(entry,text);changes.push(text);props={...props,input:text};root.render(React.createElement(module.default,props));return {accepted:true,receipt:own};};}
 const button=label=>nodes().find(n=>n.type==='button'&&(n.props?.['aria-label']===label||n.props?.children===label));
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({raw,rows,exports,changes,nodes,render,button,activate:actor.activate,revoke:()=>activateWorkspaceFieldActor(null),externalWrite:value=>workspaceFieldStore.set(entry,value),get guard(){return guard;},get builds(){return globalThis.__tissuePreviewProbe.builds;}});}
 finally{await act(async()=>root.unmount());actor.retire();if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;if(oldProbe===undefined)delete globalThis.__tissuePreviewProbe;else globalThis.__tissuePreviewProbe=oldProbe;}
}
test('actual candidate fields retain raw drafts across own writes and refuse store ABA',()=>fixture(async f=>{
 const inspect=f.button('Inspect candidate row 1');assert.ok(inspect,'actual candidate inspection required');
 await act(async()=>inspect.props.onClick());
 const field=name=>f.nodes().find(node=>node.props?.['data-tissue-candidate-field']===name);
 await act(async()=>field('min_reads').props.onChange({target:{value:'-'}}));assert.equal(f.guard().status,'blocked');
 await act(async()=>field('clinical_weight').props.onChange({target:{value:'2.5'}}));await act(async()=>field('clinical_weight').props.onBlur());assert.equal(f.changes.length,1);assert.equal(field('min_reads').props.value,'-');
 const node=field('min_reads');await act(async()=>node.props.onKeyDown({key:'Escape',target:node,currentTarget:node,preventDefault(){},stopPropagation(){}}));assert.equal(f.guard().status,'ready');
 const old=field('prior').props.onChange,raw=f.changes.at(-1);await act(async()=>{f.externalWrite('{"external":true}');f.externalWrite(raw);old({target:{value:'0.7'}});});assert.equal(f.changes.length,1);
},{editable:true,candidateProvider:true}));
test('actual tissue preview pages all1001 original rows and never rebuilds whole input on page/neutral updates',()=>fixture(async f=>{
 const rows=()=>f.nodes().filter(n=>typeof n.props?.['data-tissue-row']==='string'&&n.props['data-tissue-row'].startsWith('expression:'));
 assert.equal(rows().length,50);assert.equal(rows()[0].props['data-tissue-row'],'expression:0');assert.equal(f.builds,1);
 for(let page=0;page<20;page++)await act(async()=>f.button('Next expression page').props.onClick());
 assert.equal(rows().length,1);assert.equal(rows()[0].props['data-tissue-row'],'expression:1000');assert.equal(f.builds,1);
 await f.render({onExport:value=>f.exports.push(value)});assert.equal(f.builds,1);
 await act(async()=>f.button('Export original tissue input').props.onClick());assert.deepEqual(f.exports,[f.raw]);
}));

test('actual tissue numeric field names active path, retains other raw drafts and commits no implicit defaults',()=>fixture(async f=>{
 const input=key=>f.nodes().find(n=>n.props?.['data-tissue-field']===key),key=(name,field)=>{const node=input(field);return {key:name,target:node,currentTarget:node,preventDefault(){},stopPropagation(){}};};
 assert.ok(input('budget'),'effective-path numeric control required');assert.equal(input('budget').props.value,'2000.5');assert.equal(input('budget').props['data-tissue-path'],'config.budget');assert.equal(f.guard().status,'ready');
 await act(async()=>{input('budget').props.onChange({target:{value:'-'}});assert.equal(f.guard().status,'blocked');});assert.deepEqual(f.changes,[]);
 await act(async()=>input('max_tissues').props.onChange({target:{value:'5'}}));await act(async()=>input('max_tissues').props.onKeyDown(key('Enter','max_tissues')));
 assert.equal(input('budget').props.value,'-');assert.equal(f.guard().status,'blocked');assert.equal(JSON.parse(f.changes[0]).patient.max_tissues,5);assert.equal(JSON.parse(f.changes[0]).config.max_tissues,undefined);
 await act(async()=>input('budget').props.onChange({target:{value:'2000.125'}}));await act(async()=>input('budget').props.onKeyDown(key('Enter','budget')));
 const value=JSON.parse(f.changes.at(-1));assert.equal(value.config.budget,2000.125);assert.equal(value.patient.budget,1500);assert.equal(value.patient.max_invasiveness,undefined);assert.equal(f.guard().status,'ready');
 assert.ok(f.nodes().some(n=>n.props?.['data-tissue-table-scroll']&&n.props.style.overflowX==='auto'&&n.props.style.maxWidth==='100%'));
 await f.render({readOnly:true});const count=f.changes.length;await act(async()=>input('budget').props.onChange({target:{value:'999'}}));assert.equal(f.changes.length,count);assert.equal(input('budget').props.readOnly,true);
},{editable:true}));
test('actual tissue preview readonly inspection exports current original but stale actor/source callbacks cannot',()=>fixture(async f=>{
 const oldExport=f.button('Export original tissue input').props.onClick,oldPage=f.button('Next expression page').props.onClick;
 await act(async()=>{f.revoke();oldExport();oldPage();});assert.deepEqual(f.exports,[]);
 f.activate('other');assert.equal(f.nodes().some(n=>n.props?.['data-tissue-row']),false);
 f.activate('tissue-user');await act(async()=>oldExport());assert.deepEqual(f.exports,[]);
 await f.render({owner:{},sourceContext:{actorId:'tissue-user',workspaceId:'w',kind:'tissue',source:'replacement'}});
 await act(async()=>oldExport());assert.deepEqual(f.exports,[]);
 await act(async()=>f.button('Export original tissue input').props.onClick());assert.deepEqual(f.exports,[f.raw]);
}));
