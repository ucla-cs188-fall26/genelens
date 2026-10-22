import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useMemo,useImperativeHandle,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {loadJasparVertebrates,parseJaspar} from '../shared/jaspar-library.js';
import {searchWorkspaceCommands} from '../shared/workspace-command-registry.js';
import {SettingsDestinationProvider} from '../src/settings-destination-context.js';
import {useSettingsDestinationContext} from '../src/settings-destination-context.js';
import {automaticPresentationValue,updateAutomaticPresentation} from '../shared/automatic-result-presentation.js';
const require=createRequire(import.meta.url),library=await loadJasparVertebrates();let serial=0;
assert.equal(library.motifs.length,1019);assert.match(library.sha256,/^[0-9a-f]{64}$/);
const target=library.motifs[75],sameName=library.motifs.find((row,index)=>index>40&&library.motifs.some(other=>other!==row&&other.name===row.name));assert.ok(sameName);
const exactId=motif=>`settings.jaspar.profile:${library.sha256}:${motif.id}`;

async function mounted(run,{selectedIds,allowChanges=false,holdDisclosure=false}={}){
 const key='__dynamicProfileBaseline'+(++serial),priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT,nodes=new Set(),changes=[];let root;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const Host=React.forwardRef(function Host({tag,...props},ref){const node=useMemo(()=>({tag,isConnected:true,focus(){}}),[]);node.props=props;useImperativeHandle(ref,()=>node,[node]);useLayoutEffect(()=>{nodes.add(node);return()=>{nodes.delete(node);node.isConnected=false;};},[]);return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));});
 globalThis[key]=(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children);
 try{
  const rebase=(source,url)=>source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>`import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href)};`);
  const settingsURL=new URL('../src/settings-destination-context.js',import.meta.url),settings=await transform(rebase(await readFile(settingsURL,'utf8'),settingsURL).replaceAll('React.createElement','native')+`\nconst native=globalThis.${key};`,{loader:'jsx',format:'esm'}),settingsData='data:text/javascript;base64,'+Buffer.from(settings.code).toString('base64');
  const url=new URL('../src/JasparCollection.jsx',import.meta.url);let source=rebase(await readFile(url,'utf8'),url).replace(JSON.stringify(settingsURL.href),JSON.stringify(settingsData));const {code}=await transform(source+`\nconst native=globalThis.${key};`,{loader:'jsx',format:'esm',jsxFactory:'native'}),Collection=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default;
  const controller={status:'ready',library,error:'',retry(){throw Error('Arrival must not retry');}},selected=selectedIds||[library.motifs[0].id],owner={};let scopeOwner=owner,request=null,context;
  function CollectionHost(){const [values,setValues]=React.useState({}),destination=useSettingsDestinationContext();React.useLayoutEffect(()=>{context=destination;});const presentation=holdDisclosure?{value:(key,fallback)=>automaticPresentationValue(values,key,fallback),set:(key,next,fallback)=>setValues(previous=>updateAutomaticPresentation(previous,key,next,fallback)),detail:()=>Object.defineProperty({open:false,onClick(){}},'setOpen',{value(){}})}:undefined;return React.createElement(Collection,{controller,value:selected,onChange:value=>changes.push(value),sequenceLength:200,presentation});}
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async(next,options={})=>{request=next;if(Object.hasOwn(options,'owner'))scopeOwner=options.owner;await act(async()=>root.render(React.createElement(SettingsDestinationProvider,{owner:scopeOwner,panel:'automatic',open:true,request},React.createElement(CollectionHost))));};await render(null);
  await run({nodes,changes,selected,controller,render,owner,pending:()=>context.controller.pending(context.scope,context.id)});
 }finally{if(root)await act(async()=>root.unmount());if(!allowChanges)assert.deepEqual(changes,[],'readiness/navigation must not select a model');delete globalThis[key];if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;}
}
const text=value=>value==null?'':typeof value==='string'?value:Array.isArray(value)?value.map(text).join(''):text(value.props?.children);

test('verified immutable matrix IDs, including equal names, are individually searchable exact setting destinations',()=>{
 assert.notEqual(target.id,sameName.id);assert.ok(library.motifs.filter(row=>row.name===sameName.name).length>1);
 for(const motif of [target,sameName]){
  const results=searchWorkspaceCommands(motif.id,{profileSettingsCatalog:{library,isCurrent:()=>true}},{});
  assert.ok(results.some(row=>row.id===exactId(motif)),`exact verified matrix destination ${motif.id}`);
 }
});

test('actual >40-profile collection materializes exact request without replacing the user catalog query or selecting a profile',()=>mounted(async f=>{
 assert.equal([...f.nodes].filter(node=>node.tag==='input'&&node.props.type==='checkbox').length,40,'actual original row window remains bounded');
 const query=()=>[...f.nodes].find(node=>node.tag==='input'&&node.props['data-settings-control']==='settings.jaspar.query');assert.ok(query());
 await act(async()=>query().props.onChange({target:{value:'preserve my unmatched catalog draft'}}));assert.equal(query().props.value,'preserve my unmatched catalog draft');assert.deepEqual(f.changes,[]);
 await f.render({id:exactId(target),token:{},isCurrent:()=>true});
 assert.equal(query().props.value,'preserve my unmatched catalog draft');assert.deepEqual(f.selected,[library.motifs[0].id]);assert.equal(f.controller.library,library);
 const field=[...f.nodes].find(node=>node.props['data-settings-control']===exactId(target));assert.ok(field,'exact original matrix checkbox must be reachable outside the existing filter/page');assert.equal(field.tag,'input');assert.equal(field.props.type,'checkbox');assert.equal(field.props.checked,false);
 await f.render(null);assert.equal(query().props.value,'preserve my unmatched catalog draft');assert.equal([...f.nodes].filter(node=>node.tag==='input'&&node.props.type==='checkbox').length,0,'retirement restores original unmatched filter rather than keeping requested window');
}));

test('same actual40-row window preserves a nonzero saved page, reuses current checkbox and restores on each request retirement',()=>mounted(async f=>{
 const rows=()=>[...f.nodes].filter(node=>node.tag==='input'&&node.props.type==='checkbox'),next=()=>[...f.nodes].find(node=>node.props['data-settings-control']==='settings.jaspar.next');
 await act(async()=>next().props.onClick());const existing=rows().find(node=>node.props['data-settings-control']===exactId(target));assert.ok(existing);await f.render({id:exactId(target),token:{},isCurrent:()=>true});assert.equal(rows().find(node=>node.props['data-settings-control']===exactId(target)),existing,'an already present canonical row is not duplicated or replaced');assert.equal(rows().length,40);await f.render(null);
 await act(async()=>next().props.onClick());const saved=rows().map(node=>node.props['data-settings-control']);assert.equal(saved[0],exactId(library.motifs[80]));
 for(let index=0;index<2;index++){await f.render({id:exactId(target),token:{},isCurrent:()=>true});assert.equal(rows().length,40);assert.ok(rows().some(node=>node.props['data-settings-control']===exactId(target)));await f.render(null);assert.deepEqual(rows().map(node=>node.props['data-settings-control']),saved);}
}));

test('typing the catalog query intentionally cancels temporary row override and pending effects cannot reassert it',()=>mounted(async f=>{
 const request={id:exactId(target),token:{},isCurrent:()=>true};await f.render(request);assert.ok([...f.nodes].some(node=>node.props['data-settings-control']===exactId(target)));assert.equal(f.pending(),true,'controlled closed disclosure keeps request genuinely pending');const query=()=>[...f.nodes].find(node=>node.props['data-settings-control']==='settings.jaspar.query');await act(async()=>query().props.onChange({target:{value:'keep my newly typed unmatched query'}}));assert.equal(query().props.value,'keep my newly typed unmatched query');assert.equal([...f.nodes].filter(node=>node.tag==='input'&&node.props.type==='checkbox').length,0);await f.render(request);assert.equal(f.pending(),true);assert.equal([...f.nodes].filter(node=>node.tag==='input'&&node.props.type==='checkbox').length,0);
},{holdDisclosure:true}));

test('selection-limit target stays disabled and exact arrival does not change the100 selected IDs',()=>{
 const selected=library.motifs.slice(0,100).map(row=>row.id),limited=library.motifs.find((row,index)=>index>150&&row.supported);assert.ok(limited);
 return mounted(async f=>{await f.render({id:exactId(limited),token:{},isCurrent:()=>true});const field=[...f.nodes].find(node=>node.props['data-settings-control']===exactId(limited));assert.ok(field);assert.equal(field.props.disabled,true);assert.equal(field.props.checked,false);assert.ok([...f.nodes].some(node=>node.props['data-settings-unavailable']===exactId(limited)));assert.deepEqual(f.selected,selected);},{selectedIds:selected});
});

test('already selected original profile remains checked and only explicit checkbox action changes selection once',()=>mounted(async f=>{
 await f.render({id:exactId(target),token:{},isCurrent:()=>true});const field=[...f.nodes].find(node=>node.props['data-settings-control']===exactId(target));assert.equal(field.props.checked,true);assert.equal(field.props.disabled,false);assert.deepEqual(f.changes,[]);await act(async()=>field.props.onChange());assert.deepEqual(f.changes,[[]]);assert.deepEqual(f.selected,[target.id]);
},{selectedIds:[target.id],allowChanges:true}));

test('changed canonical matrix version or array membership cannot materialize a stale exact target',()=>mounted(async f=>{
 const version=target.version,index=library.motifs.indexOf(target),adjacent=library.motifs[index+1];
 try{target.version='forged-version';await f.render({id:exactId(target),token:{},isCurrent:()=>true});assert.equal([...f.nodes].some(node=>node.props['data-settings-control']===exactId(target)),false);target.version=version;
  library.motifs[index]=adjacent;library.motifs[index+1]=target;await f.render({id:exactId(target),token:{},isCurrent:()=>true});assert.equal([...f.nodes].some(node=>node.props['data-settings-control']===exactId(target)),false);
 }finally{target.version=version;library.motifs[index]=target;library.motifs[index+1]=adjacent;}
 await f.render({id:exactId(target),token:{},isCurrent:()=>true});assert.ok([...f.nodes].some(node=>node.props['data-settings-control']===exactId(target)));
}));

test('equal profile names retain distinct matrix IDs and never select a sibling by arrival',()=>mounted(async f=>{
 const siblings=library.motifs.filter(row=>row.name===sameName.name).slice(0,2);assert.equal(siblings.length,2);assert.notEqual(siblings[0].id,siblings[1].id);
 for(const motif of siblings){await f.render({id:exactId(motif),token:{},isCurrent:()=>true});const matches=[...f.nodes].filter(node=>node.props['data-settings-control']===exactId(motif));assert.equal(matches.length,1);assert.equal(matches[0].tag,'input');assert.deepEqual(f.changes,[]);await f.render(null);}
}));

test('actual checkbox predicate preserves unsupported width and selected-row removal permissions without inventing a verified unsupported matrix',async()=>{
 assert.ok(library.motifs.every(row=>row.supported),'the pinned1019 fixture currently has no unsupported matrix');
 const unsupported=parseJaspar('>MA999999.1 SIMULATED unsupported-width control\n'+['A','C','G','T'].map(base=>base+' [ '+Array(101).fill(1).join(' ')+' ]').join('\n'))[0];assert.equal(unsupported.supported,false);assert.equal(unsupported.width,101);
 const source=await readFile(new URL('../src/JasparCollection.jsx',import.meta.url),'utf8'),{parse}=require('@babel/parser'),all=[];function visit(node){if(!node||typeof node!=='object')return;if(node.type==='JSXOpeningElement'&&node.name.name==='input'&&node.attributes.some(item=>item.name?.name==='type'&&item.value?.value==='checkbox'))all.push(node);for(const [key,value]of Object.entries(node))if(key!=='loc'&&value&&typeof value==='object')Array.isArray(value)?value.forEach(visit):visit(value);}visit(parse(source,{sourceType:'module',plugins:['jsx']}));assert.equal(all.length,1);const predicate=all[0].attributes.find(item=>item.name?.name==='disabled').value.expression,disabled=Function('selected','motif','return '+source.slice(predicate.start,predicate.end));assert.equal(disabled([],unsupported),true);assert.equal(disabled([unsupported.id],unsupported),false);assert.equal(disabled(Array(100).fill('other'),{...unsupported,supported:true}),true);
});

test('owner replacement and ABA retire an old row-window request and restore saved catalog view',()=>mounted(async f=>{
 const original={id:exactId(target),token:{},isCurrent:()=>true},field=()=>[...f.nodes].find(node=>node.props['data-settings-control']===exactId(target));await f.render(original);assert.ok(field());await f.render(original,{owner:{}});assert.equal(field(),undefined);await f.render(original,{owner:f.owner});assert.equal(field(),undefined,'the old token cannot reenter a new scope with the same owner object');await f.render({id:exactId(target),token:{},isCurrent:()=>false});assert.equal(field(),undefined);await f.render({id:exactId(target),token:{},isCurrent:()=>true});assert.ok(field());assert.deepEqual(f.changes,[]);
}));
