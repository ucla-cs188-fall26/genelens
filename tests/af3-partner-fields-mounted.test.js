import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {useWorkspaceField} from '../src/use-workspace-field.js';
import {workspaceFieldStore} from '../src/workspace-field-owner.js';
const require=createRequire(import.meta.url);let serial=0;
async function fixture(run,{custom=false,extra=false,reentrant=false,replay=false}={}){
 const actor=createVerifiedToolActor('partner-fields'),prior={fetch:globalThis.fetch,act:globalThis.IS_REACT_ACT_ENVIRONMENT},host=createMountedNativeHost(),key='__partners'+(++serial),workspaceId='SIMULATED-partners-'+serial,initial='[{"type":"dna","sequence":"ACGT","unknown":9007199254740993}]';let panelScope=replay?'alphafold:replay:SIMULATED':'alphafold',root,current,props={owner:{},sourceContext:{sequenceRevision:'SIMULATED-r1'},editable:true},calls=0;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis[key]=host.create;globalThis.fetch=()=>{throw Error('No provider/read/run/export during partner preparation');};
 try{const url=new URL('../src/AF3PartnerFields.jsx',import.meta.url);let source=await readFile(url,'utf8');source=source.replace(/from\s+(['"])([^'"]+)\1/g,(_,quote,path)=>'from '+JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href));const transformed=await transform(`const native=globalThis[${JSON.stringify(key)}];\n`+source,{loader:'jsx',format:'esm',jsxFactory:'native'}),Fields=(await import('data:text/javascript;base64,'+Buffer.from(transformed.code).toString('base64'))).default;
  function Probe(){const [value,setValue]=useWorkspaceField(workspaceId,panelScope,'partners',initial),[fake,setFake]=useState(null);current={value,setValue};return React.createElement(Fields,{workspaceId,panelScope,value:custom&&fake!==null?fake:value,...props,onChange:text=>{calls++;if(custom)setFake(text);else{setValue(text);if(extra)setValue(text);if(reentrant){setValue('[]');setValue(text);}}}});}
  const canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Probe)));};await render({});
  const field=(index,key)=>host.nodes.find(node=>node.props['data-partner-index']===index&&node.props['data-partner-field']===key),button=name=>host.nodes.find(node=>node.tag==='button'&&node.props['aria-label']===name),selectAdd=()=>host.nodes.find(node=>node.props['aria-label']==='New partner chain type');
  const entry=workspaceFieldStore.acquire(workspaceId,panelScope,'partners',initial);
  await run({get current(){return current;},get calls(){return calls;},actor,field,button,selectAdd,render,listenerCount:()=>entry.listeners.size,setScope:async value=>{panelScope=value;await render({});},unmount:async()=>{await act(async()=>root.unmount());root=null;},props:()=>props,change:async(index,key,value)=>act(async()=>field(index,key).props.onChange({target:{value}})),click:async name=>act(async()=>button(name).props.onClick()),act,nodes:()=>host.snapshot().children});
 }finally{if(root)await act(async()=>root.unmount());actor.retire();delete globalThis[key];if(prior.fetch===undefined)delete globalThis.fetch;else globalThis.fetch=prior.fetch;if(prior.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior.act;}
}
test('actual form changes same canonical raw field losslessly and preserves exact own echoed native row',()=>fixture(async f=>{
 const original=f.field(0,'sequence');await f.change(0,'sequence','>partner\nac gt');assert.ok(f.field(0,'sequence')===original);assert.ok(f.current.value.includes('9007199254740993'));assert.equal(JSON.parse(f.current.value)[0].sequence,'>partner\nac gt');assert.equal(f.calls,1);
}));
test('explicit add/type/order/remove operations use original canonical JSON only',()=>fixture(async f=>{
 assert.equal(f.button('Add partner chain').props.disabled,true);await f.act(async()=>f.selectAdd().props.onChange({target:{value:'rna'}}));await f.click('Add partner chain');assert.deepEqual(JSON.parse(f.current.value)[1],{type:'rna',sequence:''});await f.change(1,'sequence','ACGU');const row=f.field(1,'sequence');await f.click('Move partner 2 up');assert.ok(f.field(0,'sequence')===row);await f.click('Remove partner 1');assert.equal(JSON.parse(f.current.value).length,1);assert.ok(f.current.value.includes('9007199254740993'));
}));
test('unmarked raw equal/A-B-A notifications retire literal old handlers before commit',()=>fixture(async f=>{
 const old=f.field(0,'sequence').props.onChange,raw=f.current.value;await f.act(async()=>{f.current.setValue('[]');f.current.setValue(raw);old({target:{value:'TGCA'}});});assert.equal(f.calls,0);assert.equal(f.current.value,raw);
}));
test('extra actual entry notification cannot certify own row identity transfer',()=>fixture(async f=>{
 const old=f.field(0,'sequence');await f.change(0,'sequence','TGCA');assert.equal(JSON.parse(f.current.value)[0].sequence,'TGCA');assert.ok(f.field(0,'sequence')!==old);await f.act(async()=>old.props.onChange({target:{value:'ACGA'}}));assert.equal(f.calls,1);
},{extra:true}));
test('React/custom setter echo cannot certify acknowledgement without actual canonical entry update',()=>fixture(async f=>{
 const old=f.field(0,'sequence');await f.change(0,'sequence','TGCA');assert.equal(JSON.parse(f.current.value)[0].sequence,'ACGT');assert.ok(f.field(0,'sequence')!==old);await f.act(async()=>old.props.onChange({target:{value:'ACGA'}}));assert.equal(f.calls,1);
},{custom:true}));
test('actor/source/owner/editability retirement rejects retained callbacks',()=>fixture(async f=>{
 const old=f.field(0,'sequence').props.onChange;await f.render({owner:{},sourceContext:{sequenceRevision:'SIMULATED-r2'}});await f.act(async()=>old({target:{value:'TGCA'}}));assert.equal(f.calls,0);const current=f.field(0,'sequence').props.onChange;f.props().sourceContext.sequenceRevision='SIMULATED-mutated';await f.act(async()=>current({target:{value:'TGCA'}}));assert.equal(f.calls,0);await f.render({editable:false});assert.equal(f.field(0,'sequence').props.disabled,true);await f.act(async()=>f.actor.retire());await f.act(async()=>current({target:{value:'TGCA'}}));assert.equal(f.calls,0);
}));
test('replay-scoped local preparation stays editable and explicitly is not a recorded-job mutation',()=>fixture(async f=>{
 assert.equal(f.field(0,'sequence').props.disabled,false);await f.change(0,'sequence','TGCA');assert.equal(JSON.parse(f.current.value)[0].sequence,'TGCA');assert.ok(f.nodes().some(node=>node.children.join('').includes('not recorded job input')));
},{replay:true}));
test('unverified actor never displays a retained partner sequence from stale props',()=>fixture(async f=>{
 assert.ok(f.field(0,'sequence'));await f.act(async()=>f.actor.retire());assert.equal(f.field(0,'sequence'),undefined);assert.ok(f.nodes().some(node=>node.children.join('').includes('Verified account unavailable')));
}));
test('reentrant raw B→A cannot transfer old native handles despite matching final own output',()=>fixture(async f=>{
 const old=f.field(0,'sequence');await f.change(0,'sequence','TGCA');assert.equal(JSON.parse(f.current.value)[0].sequence,'TGCA');assert.ok(f.field(0,'sequence')!==old);await f.act(async()=>old.props.onChange({target:{value:'ACGA'}}));assert.equal(f.calls,1);
},{reentrant:true}));
test('same-value unmarked notification alone retires native handles and old row dispatch',()=>fixture(async f=>{
 const old=f.field(0,'sequence');await f.act(async()=>{f.current.setValue(f.current.value);old.props.onChange({target:{value:'TGCA'}});});assert.equal(f.calls,0);assert.ok(f.field(0,'sequence')!==old);
}));
test('old moved/removed row callback cannot edit different current partner',()=>fixture(async f=>{
 await f.act(async()=>f.selectAdd().props.onChange({target:{value:'rna'}}));await f.click('Add partner chain');await f.change(1,'sequence','ACGU');const old=f.field(0,'sequence').props.onChange;await f.click('Move partner 2 up');const raw=f.current.value,calls=f.calls;await f.act(async()=>old({target:{value:'TGCA'}}));assert.equal(f.current.value,raw);assert.equal(f.calls,calls);const removed=f.field(0,'sequence').props.onChange;await f.click('Remove partner 1');const after=f.current.value;await f.act(async()=>removed({target:{value:'AAAA'}}));assert.equal(f.current.value,after);
}));
test('owner/source/replay and actor ABA retire old handlers while current local data remains',()=>fixture(async f=>{
 const old=f.field(0,'sequence').props.onChange,owner={};await f.render({owner,sourceContext:{sequenceRevision:'A'}});await f.render({owner:{},sourceContext:{sequenceRevision:'B'}});await f.render({owner,sourceContext:{sequenceRevision:'A'}});await f.setScope('alphafold:replay:SIMULATED-other');await f.setScope('alphafold');await f.act(async()=>{f.actor.activate(null);f.actor.activate('SIMULATED-other-actor');f.actor.activate('partner-fields');});await f.act(async()=>old({target:{value:'TGCA'}}));assert.equal(f.calls,0);assert.ok(f.field(0,'sequence'));await f.change(0,'sequence','ACGA');assert.equal(f.calls,1);
}));
test('existing entry observer stays bounded across source changes and fully cleans up',()=>fixture(async f=>{
 const initial=f.listenerCount();assert.ok(initial>=2);for(let i=0;i<4;i++){await f.render({owner:{},sourceContext:{sequenceRevision:'SIMULATED-'+i}});assert.equal(f.listenerCount(),initial);}const old=f.field(0,'sequence').props.onChange,calls=f.calls;await f.unmount();assert.equal(f.listenerCount(),0);await old({target:{value:'TGCA'}});assert.equal(f.calls,calls);
}));
