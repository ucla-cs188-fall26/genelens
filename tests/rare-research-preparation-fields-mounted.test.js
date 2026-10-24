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
const require=createRequire(import.meta.url),file=new URL('../src/RareResearchPreparationFields.jsx',import.meta.url);
let source=await readFile(file,'utf8');
source=source.replace(/from (['"])react\1/g,`from '${pathToFileURL(require.resolve('react')).href}'`).replace(/from (['"])(\.\.?\/[^'"]+\.js)\1/g,(_,quote,path)=>`from '${new URL(path,file).href}'`)
 .replace('return <fieldset','capture(<fieldset').replace('</fieldset>;','</fieldset>);return null;');
const {code}=await transform(`let capture;export function setup(fn){capture=fn;}\n${source}`,{loader:'jsx',format:'esm'}),module=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
async function fixture(run){
 const oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT,oldStorage=globalThis.localStorage,actor=createVerifiedToolActor('rare-user'),values=new Map(),calls=[];
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 let tree,guard;module.setup(t=>{tree=t;});
 const raw='{ "config":{"capacity":120,"months":12,"seed":42},"unknown":900719925474099312345 }';
 let props={input:raw,owner:{},sourceContext:{actorId:'rare-user',workspaceId:'w',source:'scenario'},onChange:text=>calls.push(text),registerPreparationGuard:read=>{guard=read;return()=>{if(guard===read)guard=null;};}};
 const canvas={width:20,height:20},root=createRoot(canvas);
 const nodes=()=>{const out=[];function visit(n){if(!n||typeof n!=='object')return;out.push(n);for(const c of [n.props?.children].flat(Infinity))visit(c);}visit(tree);return out;};
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(module.default,props)));};
 const input=key=>nodes().find(n=>n.props?.['data-rare-field']===key);
 const key=(name,extra={})=>{const node=input('capacity');return {key:name,target:node,currentTarget:node,preventDefault(){},stopPropagation(){},...extra};};
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({raw,calls,input,key,nodes,render,activate:actor.activate,revoke:()=>activateWorkspaceFieldActor(null),get props(){return props;},get guard(){return guard;}});}
 finally{await act(async()=>root.unmount());actor.retire();if(oldAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;if(oldStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=oldStorage;}
}
test('actual rare leaf keeps incomplete text locally and blocks synchronously before commit',()=>fixture(async f=>{
 assert.equal(f.guard().status,'ready');
 await act(async()=>{f.input('capacity').props.onChange({target:{value:'1e-'}});assert.equal(f.guard().status,'blocked');});
 assert.equal(f.input('capacity').props.value,'1e-');assert.deepEqual(f.calls,[]);
 await act(async()=>f.input('capacity').props.onKeyDown(f.key('Enter')));assert.deepEqual(f.calls,[]);
 await act(async()=>f.input('capacity').props.onKeyDown(f.key('Escape')));assert.equal(f.input('capacity').props.value,'120');assert.equal(f.guard().status,'ready');
}));
test('actual rare leaf commits exact decimal and preserves draft across fresh callback identity',()=>fixture(async f=>{
 await act(async()=>f.input('capacity').props.onChange({target:{value:'120.125'}}));let latest=[];
 await f.render({onChange:text=>latest.push(text)});assert.equal(f.input('capacity').props.value,'120.125');
 await act(async()=>f.input('capacity').props.onKeyDown(f.key('Enter')));assert.deepEqual(f.calls,[]);assert.deepEqual(latest,[f.raw.replace('120','120.125')]);
}));
test('actual rare leaf retires literal callbacks on owner replacement and preserves advanced seed',()=>fixture(async f=>{
 const old=f.input('capacity').props.onChange;await f.render({owner:{},input:'{"config":{"seed":null,"capacity":1}}'});
 await act(async()=>old({target:{value:'999'}}));assert.equal(f.input('capacity').props.value,'1');assert.equal(f.input('seed').props.readOnly,true);assert.deepEqual(f.calls,[]);
}));
test('actual rare leaf preserves native composition/modifier ownership and rejects precommit actor revocation/ABA',()=>fixture(async f=>{
 const old=f.input('capacity').props.onChange;
 await act(async()=>{f.input('capacity').props.onCompositionStart();f.input('capacity').props.onChange({target:{value:'200'}});f.input('capacity').props.onBlur();f.input('capacity').props.onKeyDown(f.key('Enter',{isComposing:true}));});assert.deepEqual(f.calls,[]);
 await act(async()=>{f.input('capacity').props.onCompositionEnd();f.input('capacity').props.onKeyDown(f.key('Enter',{ctrlKey:true}));});assert.deepEqual(f.calls,[]);
 await act(async()=>f.input('capacity').props.onKeyDown(f.key('Escape')));
 await act(async()=>{f.revoke();old({target:{value:'Private retired'}});});assert.deepEqual(f.calls,[]);assert.equal(f.guard().status,'blocked');
 f.activate('other');f.activate('rare-user');await act(async()=>old({target:{value:'Old ABA'}}));assert.equal(f.input('capacity').props.value,'120');
 await act(async()=>f.input('capacity').props.onChange({target:{value:'1'}}));await act(async()=>f.input('capacity').props.onKeyDown(f.key('Enter')));assert.equal(f.calls.length,1);
}));
test('actual rare leaf refuses source mutated in place and readonly literal callbacks',()=>fixture(async f=>{
 const old=f.input('capacity').props.onChange;f.props.sourceContext.source='replacement';await act(async()=>old({target:{value:'999'}}));assert.deepEqual(f.calls,[]);assert.equal(f.guard().status,'blocked');
 await f.render({sourceContext:{actorId:'rare-user',workspaceId:'w',source:'new'},readOnly:true});await act(async()=>f.input('capacity').props.onChange({target:{value:'100'}}));assert.deepEqual(f.calls,[]);assert.equal(f.input('capacity').props.readOnly,true);
}));
test('actual rare leaf includes all assumptions and policy without materializing defaults',()=>fixture(async f=>{
 for(const key of ['dynamics','discovery_rate','uncertainty','calibration_bias','review_log_sigma','clinical_weight','cooldown','max_reviews','planning_horizon','time_limit','robust_radius','fairness_min_share','max_allocation_disparity','fixed_interval','enforce_urgency','forecast_mode','solver_warmstart','$policy'])assert.ok(f.input(key),key+' actual control');
 assert.deepEqual(f.calls,[]);assert.equal(f.input('clinical_weight').props.value,'');
 await act(async()=>f.input('calibration_bias').props.onChange({target:{value:'-'}}));assert.equal(f.guard().status,'blocked');
 await act(async()=>f.input('calibration_bias').props.onBlur());assert.deepEqual(f.calls,[]);
 const node=f.input('calibration_bias');await act(async()=>node.props.onKeyDown({key:'Escape',target:node,currentTarget:node,preventDefault(){},stopPropagation(){}}));assert.equal(f.guard().status,'ready');
 await act(async()=>f.input('$policy').props.onChange({target:{value:'fair_milp'}}));assert.equal(JSON.parse(f.calls.at(-1)).policy,'fair_milp');assert.ok(f.calls.at(-1).includes('"unknown":900719925474099312345'));
}));
test('new rare scalars preserve fractional values nullable explicit null and actual composition',()=>fixture(async f=>{
 await f.render({input:'{"config":{"cooldown":1.5,"max_reviews":2.5,"planning_horizon":2.5,"fixed_interval":1.5,"max_allocation_disparity":0.2}}'});
 for(const key of ['cooldown','max_reviews','planning_horizon','fixed_interval'])assert.equal(f.input(key).props.readOnly,false);
 const scalar=()=>f.input('clinical_weight');
 await act(async()=>{scalar().props.onCompositionStart();scalar().props.onChange({target:{value:'-1.5'}});scalar().props.onBlur();});assert.deepEqual(f.calls,[]);
 await act(async()=>scalar().props.onCompositionEnd());await act(async()=>scalar().props.onBlur());assert.equal(JSON.parse(f.calls.at(-1)).config.clinical_weight,-1.5);
 await f.render({input:f.calls.at(-1)});
 await act(async()=>f.input('max_allocation_disparity').props.onChange({target:{value:'null'}}));await act(async()=>f.input('max_allocation_disparity').props.onBlur());assert.equal(JSON.parse(f.calls.at(-1)).config.max_allocation_disparity,null);
}));
test('new rare choices explicitly replace advanced values and old callbacks cannot borrow owner or readonly',()=>fixture(async f=>{
 await f.render({input:'{"policy":"future","config":{"dynamics":{"custom":true},"solver_warmstart":1,"seed":null}}'});
 assert.equal(f.input('$policy').props.value,'__advanced__');assert.equal(f.input('dynamics').props.value,'__advanced__');assert.equal(f.input('solver_warmstart').props.value,'__advanced__');
 const old=f.input('dynamics').props.onChange;
 await act(async()=>f.input('solver_warmstart').props.onChange({target:{value:'false'}}));assert.equal(JSON.parse(f.calls.at(-1)).config.solver_warmstart,false);assert.equal(JSON.parse(f.calls.at(-1)).config.seed,null);
 const count=f.calls.length;await f.render({owner:{},readOnly:true});await act(async()=>old({target:{value:'linear'}}));await act(async()=>f.input('$policy').props.onChange({target:{value:'oldest'}}));assert.equal(f.calls.length,count);
}));
test('own accepted field change cannot erase another scalar composition barrier',()=>fixture(async f=>{
 await act(async()=>{f.input('uncertainty').props.onCompositionStart();f.input('uncertainty').props.onChange({target:{value:'0.2'}});});
 await act(async()=>f.input('clinical_weight').props.onChange({target:{value:'1.5'}}));await act(async()=>f.input('clinical_weight').props.onBlur());assert.equal(f.calls.length,1);
 await f.render({input:f.calls[0]});await act(async()=>f.input('uncertainty').props.onBlur());assert.equal(f.calls.length,1,'another accepted field may not finalize active native composition');
 await act(async()=>f.input('uncertainty').props.onCompositionEnd());await act(async()=>f.input('uncertainty').props.onBlur());assert.equal(f.calls.length,2);
}));
