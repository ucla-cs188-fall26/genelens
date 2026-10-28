import {workspaceLayoutKey,workspaceLayoutRecord} from '../shared/workspace-layout-preferences.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useMemo} from 'react';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {useLayoutPreferences} from '../src/use-layout-preferences.js';
import {createModalSession} from '../shared/modal-session.js';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),{parse}=createRequire(import.meta.url)('@babel/parser'),ast=parse(source,{sourceType:'module',plugins:['jsx']}),app=ast.program.body.find(node=>node.type==='ExportDefaultDeclaration').declaration;
const declaration=name=>{const rows=app.body.body.filter(node=>node.type==='VariableDeclaration'&&node.declarations.some(row=>row.id.name===name));assert.equal(rows.length,1);return source.slice(rows[0].start,rows[0].end);},reader=app.body.body.find(node=>node.type==='FunctionDeclaration'&&node.id.name==='isCurrentLayoutDraft');assert.ok(reader);
const bridge=Function('work','workRef','useMemo','authIdentity','user','layout','captureModalSession','statusIdentity','isCurrentModalSession','readLocalPresentationIdentity',declaration('layoutDraftSession')+'\n'+declaration('layoutDraftOwner')+'\n'+source.slice(reader.start,reader.end)+'\nreturn {draftOwner:layoutDraftOwner,draftOpening:layoutDraftOpening,isCurrentDraft:isCurrentLayoutDraft};');
async function mounted(run){
 const keys=['window','document','localStorage','requestAnimationFrame','cancelAnimationFrame'],prior=new Map(keys.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)])),storage=new Map(),writes=[],frames=new Map();let nextFrame=0,prefs,user={id:'SIMULATED-layout-A',newSession:false},bound;
 const work={id:'layout-fixture'},workRef={current:work};const session={phase:'verified',userId:user.id},authIdentity={current:session},statusIdentity={current:{userId:user.id}},modal=createModalSession('layout-arrangement'),legacy={dockOpen:true};
 Object.assign(globalThis,{window:new EventTarget(),document:{activeElement:null,getElementById:()=>null,querySelectorAll:()=>[]},localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>{storage.set(key,value);writes.push({key,value});}},requestAnimationFrame:callback=>{frames.set(++nextFrame,callback);return nextFrame;},cancelAnimationFrame:key=>frames.delete(key)});
 try{await mountedChrome('LayoutArrangement',{},async harness=>run({...harness,get prefs(){return prefs;},get bound(){return bound;},authIdentity,statusIdentity,modal,session,storage,writes,frames,setUser:value=>{user=value;},emit:(type,props={})=>{const event=new Event(type);for(const [key,value]of Object.entries(props))Object.defineProperty(event,key,{value});window.dispatchEvent(event);}}),{useProps:()=>{prefs=useLayoutPreferences(user,legacy,'layout-fixture');bound=bridge(work,workRef,useMemo,authIdentity,user,prefs.layout,()=>modal.capture(),statusIdentity,ticket=>modal.isCurrent(ticket),prefs.readLocalPresentationIdentity);return {layout:prefs.layout,presentation:prefs.presentation,onChange:prefs.setPresentation,...bound};}});}finally{for(const [key,descriptor]of prior)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}
}

test('actual App draft predicate and actual preference writer commit only explicit current layout width',()=>mounted(async f=>{
 const field=()=>f.env.nativeNodes().find(node=>node.tag==='input'&&node.props.min===240);await act(async()=>field().props.onChange({target:{value:'400'}}));assert.equal(field().props.value,'400');const target={};await act(async()=>field().props.onKeyDown({key:'Enter',target,currentTarget:target,preventDefault(){}}));assert.equal(f.prefs.presentation.panelWidths.inspector,400);assert.equal(f.prefs.presentation.windowSizes.properties.width,400);assert.equal(JSON.parse(f.storage.get(workspaceLayoutKey("SIMULATED-layout-A",'layout-fixture'))).arrangements.studio.panelWidths.inspector,400);
 await act(async()=>field().props.onChange({target:{value:'500'}}));const retained=field().props.onKeyDown,writes=f.writes.length;let prevented=0;
 await act(async()=>{f.emit('pointerdown',{pointerId:10,buttons:1});f.prefs.requestLayout('immersive');assert.equal(f.prefs.readLocalPresentationIdentity().pending,true);assert.equal(f.bound.isCurrentDraft(f.bound.draftOwner,f.bound.draftOpening),false);retained({key:'Enter',target,currentTarget:target,preventDefault:()=>prevented++});assert.equal(prevented,0,'pending layout intent denies before React and before the canonical writer');assert.equal(f.writes.length,writes);});
}));

test('actual App actor/session and modal predicates retire literal width callbacks before React',()=>mounted(async f=>{
 const field=()=>f.env.nativeNodes().find(node=>node.tag==='input'&&node.props.min===240);await act(async()=>field().props.onChange({target:{value:'400'}}));const old=field().props.onKeyDown,writes=f.writes.length,target={};
 f.authIdentity.current={phase:'verified',userId:'SIMULATED-layout-B'};await act(async()=>old({key:'Enter',target,currentTarget:target,preventDefault(){throw Error('retired owner must not consume key');}}));assert.equal(f.writes.length,writes);
 f.authIdentity.current=f.session;f.modal.intent();await act(async()=>old({key:'Enter',target,currentTarget:target,preventDefault(){throw Error('retired opening must not consume key');}}));assert.equal(f.writes.length,writes);
 await f.render({});assert.equal(field().props.value,290);await act(async()=>field().props.onChange({target:{value:'450'}}));await act(async()=>field().props.onKeyDown({key:'Enter',target,currentTarget:target,preventDefault(){}}));assert.equal(f.prefs.presentation.panelWidths.inspector,450);
 const tag=source.match(/<LayoutArrangementDialog[^>]+>/)?.[0];assert.ok(tag);for(const pair of ['draftOwner={layoutDraftOwner}','draftOpening={layoutDraftOpening}','isCurrentDraft={isCurrentLayoutDraft}'])assert.ok(tag.includes(pair),pair);assert.ok(tag.includes('onChange={setPresentation}'),'original canonical callback remains unchanged');
}));
