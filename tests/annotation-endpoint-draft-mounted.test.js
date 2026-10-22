import test from 'node:test';
import {createVerifiedToolActor,ownedToolDraftKey,ownedToolDraftRecord} from './helpers/verified-tool-actor.js';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
const require=createRequire(import.meta.url),file=new URL('../src/AnnotationIntervalFields.jsx',import.meta.url);
let source=await readFile(file,'utf8');
source=source.replace("from 'react'",`from '${pathToFileURL(require.resolve('react')).href}'`).replace(/from '(\.\.?\/[^']+\.js)'/g,(_,relative)=>`from '${new URL(relative,file).href}'`).replace('return <form','capture(<form').replace('</form>;','</form>);return null;');
const {code}=await transform('let capture;export function setup(fn){capture=fn;}\n'+source,{loader:'jsx',format:'esm'});
const module=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
let serial=0;
async function mounted(run,twins=false){
 const actorScope=createVerifiedToolActor("u");
 const oldStorage=globalThis.localStorage,oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT,values=new Map(),calls=[],pending=[],errors=[];let tree;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 const canvas={width:20,height:20},root=createRoot(canvas),captured=[];module.setup(value=>{tree=value;captured.push(value);});
 let props={annotation:{id:'a',kind:'highlight',start:20,end:30},state:{genome:'custom',chrom:'a',start:0,sequence:'A'.repeat(100),sequenceRevision:{id:'r1'}},workspaceId:'endpoint-'+(++serial),userId:'u',isLive:true,onError:value=>errors.push(value),onSave:payload=>{calls.push(payload);return new Promise((resolve,reject)=>pending.push({resolve,reject}));}};
 const find=predicate=>{function visit(node){if(!node||typeof node!=='object')return null;if(predicate(node))return node;for(const child of [node.props?.children].flat(Infinity)){const found=visit(child);if(found)return found;}return null;}return visit(tree);};
 const render=async patch=>{props={...props,...patch};actorScope.activate(props.userId);captured.length=0;await act(async()=>root.render(twins?React.createElement(React.Fragment,null,React.createElement(module.default,{...props,key:'manager'}),React.createElement(module.default,{...props,key:'scene'})):React.createElement(module.default,props)));};
 const input=part=>find(n=>n.props?.['aria-label']===`${part} base of annotation a`);
 const type=async(part,value)=>act(async()=>input(part).props.onChange({target:{value}}));
 const submit=async()=>act(async()=>{void find(n=>n.type==='form').props.onSubmit({preventDefault(){}});});
 const click=async text=>act(async()=>find(n=>n.type==='button'&&n.props.children===text).props.onClick({preventDefault(){}}));
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({render,input,type,submit,click,find,calls,pending,values,errors,captured});}
 finally{await act(async()=>root.unmount());actorScope.retire();if(oldStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=oldStorage;globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;}
}

test('numeric endpoint rejected save retains draft but cannot publish error after replay/readOnly ABA',{timeout:30000},async()=>{
 for(const field of ['isLive','readOnly'])await mounted(async f=>{
  await f.type('First','22');await f.submit();assert.equal(f.calls.length,1);
  await f.render({[field]:field==='isLive'?false:true});await f.render({[field]:field==='isLive'?true:false});
  await act(async()=>f.pending[0].reject(Error('Earlier live save failed')));
  assert.deepEqual(f.errors,[]);assert.equal(f.input('First').props.value,'22','Original actionable endpoint draft remains');
  await f.submit();assert.equal(f.calls.length,2);await act(async()=>f.pending[1].reject(Error('Current failure')));assert.deepEqual(f.errors,['Current failure']);
 });
});

test('numeric endpoint rejected save cannot surface over changed canonical sequence baseline',{timeout:30000},()=>mounted(async f=>{
 await f.type('First','22');await f.submit();await f.render({state:{genome:'custom',chrom:'a',start:0,sequence:'A'.repeat(100),sequenceRevision:{id:'r2'}}});
 await act(async()=>f.pending[0].reject(Error('Old revision failed')));assert.deepEqual(f.errors,[]);assert.equal(f.input('First').props.value,'22');assert.ok(f.find(n=>n.props?.role==='status'&&[n.props.children].flat(Infinity).filter(value=>typeof value==='string'||typeof value==='number').join('').includes('Saved endpoints or sequence context changed')));
}));
test('numeric endpoint draft preserves unsaved strings across remote reanchor and explicit discard writes no event',()=>mounted(async f=>{
 await f.type('First','22');await f.render({annotation:{id:'a',kind:'highlight',start:40,end:50}});
 assert.equal(f.input('First').props.value,'22');assert.equal(f.input('Last').props.value,'30');await f.submit();assert.equal(f.calls.length,0);
 await f.click('Discard endpoint draft');assert.equal(f.input('First').props.value,'41');assert.equal(f.calls.length,0);
}));
test('numeric endpoint clean display follows remote update, reviewed draft saves exact endpoints and deduplicates submit',()=>mounted(async f=>{
 await f.render({annotation:{id:'a',kind:'highlight',start:25,end:35}});assert.equal(f.input('First').props.value,'26');
 await f.type('First','27');await f.render({annotation:{id:'a',kind:'highlight',start:40,end:50}});
 await f.click('Apply reviewed endpoint draft');await f.submit();assert.equal(f.calls.length,1);assert.equal(f.calls[0].anchor.start,26);assert.equal(f.calls[0].anchor.end,35);
 await f.render({annotation:{id:'a',kind:'highlight',start:26,end:35}});await act(async()=>f.pending[0].resolve());assert.equal(f.input('First').props.value,'27');
 assert.ok([...f.values.values()].some(raw=>JSON.parse(raw).value===null));
}));
test('numeric endpoint blank values remain drafts and failed save can retry without losing text',()=>mounted(async f=>{
 await f.type('First','');await f.submit();assert.equal(f.calls.length,0);assert.equal(f.input('First').props.value,'');
 await f.type('First','22');await f.submit();await act(async()=>f.pending[0].reject(Error('Offline')));assert.equal(f.input('First').props.value,'22');
 await f.submit();assert.equal(f.calls.length,2);await act(async()=>f.pending[1].resolve());
}));
test('numeric endpoint historical matching value cannot acknowledge a live draft; stale callbacks cannot write read-only',()=>mounted(async f=>{
 await f.type('First','22');const stale=f.find(n=>n.type==='form').props.onSubmit;await f.submit();
 await f.render({isLive:false,annotation:{id:'a',kind:'highlight',start:21,end:30}});await act(async()=>f.pending[0].resolve());
 assert.equal(f.input('First').props.value,'22');assert.ok([...f.values.values()].some(raw=>JSON.parse(raw).value?.first==='22'));
 await act(async()=>{void stale({preventDefault(){}});});assert.equal(f.calls.length,1);
 await f.render({isLive:true,annotation:{id:'a',kind:'highlight',start:40,end:50}});await f.submit();assert.equal(f.calls.length,1);
}));
test('numeric endpoint foreign-owner late failure never surfaces in new owner',()=>mounted(async f=>{
 await f.type('First','22');await f.submit();await f.render({workspaceId:'foreign-'+(++serial)});
 await act(async()=>f.pending[0].reject(Error('Old owner failure')));assert.deepEqual(f.errors,[]);assert.equal(f.input('First').props.value,'21');
}));
test('numeric endpoint unknown persisted record stays recoverable until explicit live discard',()=>mounted(async f=>{
 const workspaceId='malformed-'+(++serial),owner=JSON.stringify(['u',workspaceId]);
 const key=ownedToolDraftKey('u',owner,'annotation-endpoints:a','input');
 f.values.set(key,ownedToolDraftRecord({version:99,first:'keep me'}));
 await f.render({workspaceId,isLive:false});
 const recovery=f.find(n=>n.props?.['aria-label']==='Unrecognized endpoint draft a');assert.match(recovery.props.value,/keep me/);
 await f.click('Discard unrecognized endpoint draft');assert.match(f.values.get(key),/keep me/);
 await f.render({isLive:true});await f.click('Discard unrecognized endpoint draft');assert.equal(f.input('First').props.value,'21');assert.equal(f.calls.length,0);
}));
test('numeric endpoint same-turn field changes preserve both raw values',()=>mounted(async f=>{
 await act(async()=>{f.input('First').props.onChange({target:{value:'22'}});f.input('Last').props.onChange({target:{value:'32'}});});
 assert.equal(f.input('First').props.value,'22');assert.equal(f.input('Last').props.value,'32');await f.submit();
 assert.equal(f.calls[0].anchor.start,21);assert.equal(f.calls[0].anchor.end,32);await act(async()=>f.pending[0].resolve());
}));
test('numeric endpoint successful save cannot clear equal numbers in an unrelated project revision',()=>mounted(async f=>{
 await f.type('First','22');await f.submit();
 await f.render({annotation:{id:'a',kind:'highlight',start:21,end:30},state:{genome:'custom',chrom:'a',start:0,sequence:'A'.repeat(100),sequenceRevision:{id:'unrelated-r2'}}});
 await act(async()=>f.pending[0].resolve());
 assert.ok([...f.values.values()].some(raw=>JSON.parse(raw).value?.first==='22'));
 assert.ok(f.find(n=>n.type==='button'&&n.props.children==='Apply reviewed endpoint draft'));
}));
test('numeric endpoint successful save cannot clear equal numbers in a changed reference domain',()=>mounted(async f=>{
 await f.type('First','22');await f.submit();
 await f.render({annotation:{id:'a',kind:'highlight',start:21,end:30,anchor:{domain:'reference',assembly:'hg38',contig:'chr2',start:21,end:30}}});
 await act(async()=>f.pending[0].resolve());
 assert.ok([...f.values.values()].some(raw=>JSON.parse(raw).value?.first==='22'));
 assert.ok(f.find(n=>n.type==='button'&&n.props.children==='Apply reviewed endpoint draft'));
}));
test('numeric endpoint two mounted surfaces merge same-turn edits through the canonical shared store',()=>mounted(async f=>{
 const firstTree=f.captured[0],secondTree=f.captured[1];
 function field(tree,label){if(!tree||typeof tree!=='object')return null;if(tree.props?.['aria-label']===label)return tree;for(const child of [tree.props?.children].flat(Infinity)){const found=field(child,label);if(found)return found;}return null;}
 const first=field(firstTree,'First base of annotation a'),last=field(secondTree,'Last base of annotation a');assert.ok(first);assert.ok(last);
 await act(async()=>{first.props.onChange({target:{value:'22'}});last.props.onChange({target:{value:'32'}});});
 assert.equal(f.input('First').props.value,'22');assert.equal(f.input('Last').props.value,'32');await f.submit();
 assert.equal(f.calls[0].anchor.start,21);assert.equal(f.calls[0].anchor.end,32);await act(async()=>f.pending[0].resolve());
},true));
test('numeric endpoint shared busy claim allows only one simultaneous cross-surface submission',()=>mounted(async f=>{
 await f.type('First','22');const forms=f.captured.slice(-2);
 await act(async()=>{void forms[0].props.onSubmit({preventDefault(){}});void forms[1].props.onSubmit({preventDefault(){}});});
 assert.equal(f.calls.length,1);assert.equal(f.input('First').props.disabled,true);
 await act(async()=>f.pending[0].reject(Error('Offline')));assert.equal(f.input('First').props.disabled,false);
 await f.submit();assert.equal(f.calls.length,2);await act(async()=>f.pending[1].resolve());
},true));
test('numeric endpoint late completion releases only its captured owner busy scope',()=>mounted(async f=>{
 await f.type('First','22');const first=f.captured.slice(-2)[0];
 await act(async()=>{void first.props.onSubmit({preventDefault(){}});});assert.equal(f.calls.length,1);
 await f.render({workspaceId:'independent-owner-'+(++serial)});await f.type('First','23');await f.submit();assert.equal(f.calls.length,2);
 await act(async()=>f.pending[0].resolve());assert.equal(f.input('First').props.disabled,true);
 await f.submit();assert.equal(f.calls.length,2,'Old owner acknowledgement cannot unlock the new owner request');
 await act(async()=>f.pending[1].resolve());assert.equal(f.input('First').props.disabled,false);
},true));
