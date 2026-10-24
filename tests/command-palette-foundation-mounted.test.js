import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';
import {EVIDENCE_SCALE_SETTINGS_HANDLER} from '../shared/evidence-scale-settings.js';
const require=createRequire(import.meta.url);let serial=0;
async function fixture(run){
 const host=createMountedNativeHost(),prior=globalThis.__commandPaletteFixture,priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.__commandPaletteFixture={create:host.create};globalThis.IS_REACT_ACT_ENVIRONMENT=true;let root;
 try{
  const url=new URL('../src/CommandPaletteDialog.jsx',import.meta.url);let source=await readFile(url,'utf8');source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>path==='./WorkspaceModal.jsx'?'function Modal({children}){return React.createElement(React.Fragment,null,children);}':`import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href)};`);source+='\nconst {create}=globalThis.__commandPaletteFixture;';
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'create'}),{default:Palette}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#palette-'+(++serial));
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});let props={};const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Palette,props)));};await render({});
  const all=()=>host.snapshot().children,input=()=>all().find(x=>x.type==='input'),button=label=>all().find(x=>x.type==='button'&&x.props['aria-label']===label),change=async value=>act(async()=>input().props.onChange({target:{value}})),key=async value=>act(async()=>input().props.onKeyDown({key:value,nativeEvent:{},preventDefault(){}}));
  await run({render,all,input,button,change,key,unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());if(prior===undefined)delete globalThis.__commandPaletteFixture;else globalThis.__commandPaletteFixture=prior;if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;}
}
test('actual palette preserves all six legacy callbacks without fake unwired execution',()=>fixture(async f=>{
 const calls=[];await f.render({onTutorial:()=>calls.push('tutorial'),onLayout:name=>calls.push(name),onSearch:()=>calls.push('search'),onBrowser:()=>calls.push('browser'),onAnnotations:()=>calls.push('annotations')});
 for(const name of ['Personalized tutorial','Switch to Studio','Switch to Immersive','Search genome','Open conventional sequence browser','Manage annotations']){assert.equal(f.button(name).props['aria-disabled'],false);await act(async()=>f.button(name).props.onClick());}
 assert.deepEqual(calls,['tutorial','studio','immersive','search','browser','annotations']);assert.equal(f.button('New structure prediction').props['aria-disabled'],true);
}));
test('actual palette searches aliases, guards IME and invokes current allowed command by Enter',()=>fixture(async f=>{
 let calls=0;await f.render({context:{ownerToken:{}},handlers:{'models.pretrained':()=>calls++}});await f.change('chat');assert.ok(f.button('Use pretrained model'));await act(async()=>f.input().props.onKeyDown({key:'Enter',nativeEvent:{isComposing:true},preventDefault(){throw Error('IME must remain native');}}));assert.equal(calls,0);await f.key('Enter');assert.equal(calls,1);
 await f.change('no-command-with-this-name');await f.key('ArrowDown');await f.key('Enter');assert.equal(calls,1);
}));
test('retained command callbacks reject retired owner and unmount',()=>fixture(async f=>{
 let calls=0;const owner={};await f.render({context:{ownerToken:owner},handlers:{'view.frame':()=>calls++}});const retired=f.button('Frame opened DNA').props.onClick;await f.render({context:{ownerToken:{}},handlers:{'view.frame':()=>calls++}});await act(async()=>retired());assert.equal(calls,0);const current=f.button('Frame opened DNA').props.onClick;await f.unmount();await act(async()=>current());assert.equal(calls,0);
}));
test('initial and query-reset arrows select first/last while Home End and empty results remain bounded',()=>fixture(async f=>{
 const buttons=()=>f.all().filter(node=>node.type==='button'),active=()=>buttons().filter(node=>node.props['aria-current']==='true'),label=node=>node.props['aria-label'];assert.equal(active().length,0);await f.key('ArrowDown');assert.equal(active().length,1);assert.equal(label(active()[0]),label(buttons()[0]),'Down from no selection chooses presented first row');assert.match(active()[0].props.style.outline,/2px solid/);
 await f.change('layout');assert.equal(active().length,0);await f.key('ArrowUp');assert.equal(label(active()[0]),label(buttons().at(-1)),'Up from no selection chooses presented last row');await f.key('Home');assert.equal(label(active()[0]),label(buttons()[0]));await f.key('End');assert.equal(label(active()[0]),label(buttons().at(-1)));
 await f.change('nothing-matches-this-string');for(const key of ['ArrowDown','ArrowUp','Home','End','Enter'])await f.key(key);assert.equal(active().length,0);assert.equal(buttons().length,0);
}));
test('focusing a long exact source command keeps full current feedback in a bounded stable status region',()=>fixture(async f=>{
 const source={id:'SIMULATED-long-source',label:'SIMULATED signal',type:'bigWig',kind:'signal',source:'UCSC',assembly:'hg38',sourceVersion:'SIMULATED-v1',hubUrl:'https://example.invalid/'+ 'long/'.repeat(70),catalogId:'SIMULATED',units:'fixture units',features:[]},catalog={workspaceId:'SIMULATED',tracks:[source],readOnly:false,isCurrent:()=>true};
 await f.render({context:{ownerToken:{},evidenceScaleSettingsCatalog:catalog},handlers:{[EVIDENCE_SCALE_SETTINGS_HANDLER]:()=>{}}});await f.change('SIMULATED-long-source minimum');
 const row=f.all().find(node=>node.type==='button'&&node.props['aria-label'].startsWith('Signal scale minimum')),status=()=>f.all().find(node=>node.props.role==='status');assert.ok(row);const before=[status().props.children].flat(Infinity).join('');await act(async()=>row.props.onFocus());const after=[status().props.children].flat(Infinity).join('');assert.ok(after.includes(row.props['aria-label']));assert.ok(after.length>before.length,'actual focus adds the long current-label feedback');
 assert.equal(status().props.className,'command-palette-status','status must opt into stable reserved geometry');const css=await readFile(new URL('../src/styles.css',import.meta.url),'utf8'),rule=css.match(/\.command-palette-status\s*\{([^}]+)\}/)?.[1];assert.ok(rule);assert.match(rule,/height:\s*[\d.]+(?:em|rem|px)/);assert.match(rule,/overflow:\s*auto/);assert.match(rule,/overflow-wrap:\s*anywhere/);
}));

test('actual source provenance disclosure is a lazy keyboard-native sibling, never the execute button',()=>fixture(async f=>{
 let calls=0;const track={id:'SIMULATED-disclosure',label:'SIMULATED source',source:'UCSC',assembly:'hg38',catalogId:'SIMULATED',hubUrl:'https://example.invalid/'+'path/'.repeat(1800)+'original-tail',sourceVersion:'A',type:'bigWig',units:'fixture',features:[]},catalog={workspaceId:'SIMULATED',tracks:[track],readOnly:false,isCurrent:()=>true};await f.render({context:{ownerToken:{},evidenceScaleSettingsCatalog:catalog},handlers:{[EVIDENCE_SCALE_SETTINGS_HANDLER]:()=>calls++}});await f.change('SIMULATED-disclosure minimum');
 const execute=f.all().find(node=>node.type==='button'&&node.props['aria-label'].startsWith('Signal scale minimum'));assert.ok(execute);const details=f.all().find(node=>node.type==='details'&&node.props['data-command-source-details']===execute.props['data-command-id']);assert.ok(details,'original command needs a separate native details sibling');assert.equal(f.all().some(node=>node.props['data-command-source-fields']),false,'full source fields are lazy');await act(async()=>details.props.onToggle({currentTarget:{open:true}}));const fields=f.all().find(node=>node.props['data-command-source-fields']);assert.ok(fields);assert.equal(fields.props.tabIndex,0);assert.ok(f.all().some(node=>node.type==='dd'&&String(node.props.children).includes('original-tail')));assert.equal(calls,0);await act(async()=>execute.props.onClick());assert.equal(calls,1);
}));

test('disabled source reasons remain visible beside lazy provenance and Arrow/Enter keeps original execute targets',()=>fixture(async f=>{
 let current=true,calls=0;const track={id:'SIMULATED-disabled-source',label:'SIMULATED retained source',source:'UCSC',assembly:'hg38',catalogId:'SIMULATED',hubUrl:'https://example.invalid/retained',type:'bigWig',units:'fixture',features:[]},catalog={workspaceId:'SIMULATED',tracks:[track],readOnly:true,isCurrent:()=>current},owner={},handlers={[EVIDENCE_SCALE_SETTINGS_HANDLER]:()=>calls++};await f.render({context:{ownerToken:owner,evidenceScaleSettingsCatalog:catalog},handlers});await f.change('SIMULATED-disabled-source minimum');await f.key('Home');const execute=f.all().find(node=>node.type==='button'&&node.props['aria-label'].startsWith('Signal scale minimum'));assert.equal(execute.props['aria-current'],'true');assert.equal(execute.props['aria-disabled'],true);assert.ok(f.all().some(node=>node.type==='small'&&String(node.props.children).includes('read-only')));const details=f.all().find(node=>node.type==='details');await act(async()=>details.props.onToggle({currentTarget:{open:true}}));await f.key('Enter');assert.equal(calls,0);current=false;await f.render({context:{ownerToken:owner,evidenceScaleSettingsCatalog:catalog}});assert.equal(f.all().some(node=>node.props['data-command-source-fields']),false);await act(async()=>execute.props.onClick());assert.equal(calls,0);
}));
