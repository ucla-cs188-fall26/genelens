import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {captureToolMutationPermission} from '../shared/tool-mutation-permission.js';

const require=createRequire(import.meta.url);let serial=0;
const labelText=value=>typeof value==='string'||typeof value==='number'?String(value):Array.isArray(value)?value.map(labelText).join(''):value?.props?labelText(value.props.children):'';
const source={id:'SIMULATED-signal',label:'SIMULATED measured-source fixture',description:'SIMULATED metadata, no biological measurement claim',type:'bigWig',compatibility:{state:'available',renderer:'signal'}};
async function fixture(run,{readOnly=false,mutationsAllowed=true,rows=[source],schemaGate=null,holdAdd=null}={}){
 const actor=createVerifiedToolActor('catalog-availability'),host=createMountedNativeHost(),key='__catalogAvailability'+(++serial),prior=globalThis.IS_REACT_ACT_ENVIRONMENT;
 const reads=[],attempts=[],writes=[];let root,live=true,ownerCurrent=true,props={workspaceId:'SIMULATED-catalog-'+serial,genome:'hg38',enabledTracks:[],readOnly,mutationsAllowed,isOwnerCurrent:()=>ownerCurrent};
 const permission={current:{owner:props.workspaceId,allowed:!readOnly&&mutationsAllowed}};
 const request=async path=>{reads.push(path);if(path.includes('/schema?'))return schemaGate?schemaGate.promise:{fields:[{name:'SIMULATED-original-field'}]};assert.match(path,/\/tracks\?/);return rows;};
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis[key]={api:request,native:host.create};
 async function compile(name,replacements={}){
  const url=new URL('../src/'+name,import.meta.url);let text=await readFile(url,'utf8');
  text=text.replace(/^import (.+?) from (['"])([^'"]+)\2;/gm,(original,binding,quote,path)=>{
   if(path==='./api.js')return `const api=globalThis[${JSON.stringify(key)}].api;`;
   return `import ${binding} from ${JSON.stringify(replacements[path]??(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href))};`;
  });
  text+=`\nconst native=globalThis[${JSON.stringify(key)}].native;`;
  return 'data:text/javascript;base64,'+Buffer.from((await transform(text,{loader:'jsx',format:'esm',jsxFactory:'native',jsxFragment:'React.Fragment'})).code).toString('base64');
 }
 try{
  const recovery=await compile('LegacyToolDraftRecovery.jsx'),status=await compile('ToolDraftStatus.jsx',{'./LegacyToolDraftRecovery.jsx':recovery}),Catalog=(await import(await compile('TrackCatalog.jsx',{'./ToolDraftStatus.jsx':status}))).default;
  const canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});
  const render=async patch=>{props={...props,...patch};permission.current={owner:props.workspaceId,allowed:!props.readOnly&&props.mutationsAllowed};const workspace=props.workspaceId,permit=captureToolMutationPermission(permission,workspace);
   const onAdd=async value=>{attempts.push(value);if(!live||props.workspaceId!==workspace||!permit())throw Error('Current catalog permission denied');writes.push(value);if(holdAdd&&writes.length===1)await holdAdd.promise;};
   await act(async()=>root.render(React.createElement(Catalog,{...props,onAdd})));
  };
  const text=()=>host.snapshot().children.flatMap(node=>node.children).join('\n'),button=label=>host.nodes.find(node=>node.tag==='button'&&labelText(node.props.children)===label);
  await render({});await run({reads,attempts,writes,render,text,button,act,nodes:()=>host.nodes,props:()=>props,setCurrent:value=>{ownerCurrent=value;},actor:next=>act(async()=>actor.activate(next)),unmount:async()=>{live=false;permission.current.allowed=false;await act(async()=>root.unmount());root=null;}});
 }finally{live=false;if(root)await act(async()=>root.unmount());actor.retire();delete globalThis[key];if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}

for(const mode of ['replay','viewer'])test(`${mode}: actual source catalog retains schema inspection but Add is disabled with its current reason`,()=>fixture(async f=>{
 const inspect=f.button('Inspect schema: '+source.label);assert.ok(inspect,'actual current catalog row mounted');
 await f.act(async()=>inspect.props.onClick());assert.equal(f.reads.length,2);assert.match(f.text(),/SIMULATED-original-field/);assert.deepEqual(f.attempts,[]);
 const add=f.button('Add '+source.label);assert.ok(add);assert.equal(add.props.disabled,true,'read-only Add must disclose availability before a rejected action');
 assert.match(f.text(),mode==='replay'?/Return to live/i:/editable copy|edit permission/i);assert.deepEqual(f.writes,[]);
},{readOnly:mode==='replay',mutationsAllowed:mode!=='viewer'}));

test('editable current source preserves the original exact Add payload and inspection remains read only',()=>fixture(async f=>{
 const add=f.button('Add '+source.label);assert.ok(add);assert.equal(add.props.disabled,false);
 await f.act(async()=>add.props.onClick());assert.equal(f.attempts.length,1);assert.deepEqual(f.writes,[{catalogSelection:true,id:source.id,catalogId:source.id,assembly:'hg38',hubUrl:undefined,kind:'signal'}]);assert.equal(f.reads.length,1);
}));

test('retained Add handler does not invoke mutation adapter after catalog unmount',()=>fixture(async f=>{
 const old=f.button('Add '+source.label).props.onClick;await f.unmount();await f.act(async()=>old());
 assert.deepEqual(f.writes,[],'real permission adapter denies the retired mutation');
 assert.deepEqual(f.attempts,[],'retired leaf must not invoke its old adapter');
}));

test('permission ABA retires old Add without reloading metadata and current permission restores a new Add',()=>fixture(async f=>{
 const old=f.button('Add '+source.label).props.onClick,reads=[...f.reads];
 await f.render({mutationsAllowed:false});await f.act(async()=>old());assert.deepEqual(f.attempts,[]);
 await f.render({mutationsAllowed:true});await f.act(async()=>old());assert.deepEqual(f.attempts,[],'old permission token must not revive');
 assert.deepEqual(f.reads,reads,'permission changes do not fetch a new source catalog');
 await f.act(async()=>f.button('Add '+source.label).props.onClick());assert.equal(f.writes.length,1);
}));

test('fresh inline readers do not retire unchanged owner; false and throwing current readers deny dispatch synchronously',()=>fixture(async f=>{
 const old=f.button('Add '+source.label).props.onClick;
 f.setCurrent(false);await f.act(async()=>old());assert.deepEqual(f.attempts,[],'live reader retirement denies dispatch before another render');f.setCurrent(true);
 await f.render({isOwnerCurrent:()=>true});await f.act(async()=>old());assert.equal(f.writes.length,1,'same owner uses current committed reader');
 f.setCurrent(false);await f.render({isOwnerCurrent:()=>{throw Error('retired');}});await f.act(async()=>f.button('Add '+source.label).props.onClick());assert.equal(f.attempts.length,1);
 await f.render({isOwnerCurrent:()=>false});await f.act(async()=>f.button('Add '+source.label).props.onClick());assert.equal(f.attempts.length,1);
}));

test('hub source A/B/A retires old actions while retaining current editable catalog choices',()=>fixture(async f=>{
 const old=f.button('Add '+source.label).props.onClick;
 const hub=()=>f.nodes().find(node=>node.tag==='input'&&node.props.type==='url'),form=()=>f.nodes().find(node=>node.tag==='form');
 await f.act(async()=>hub().props.onChange({target:{value:'https://example.test/SIMULATED-hub.txt'}}));
 await f.act(async()=>form().props.onSubmit({preventDefault(){}}));assert.match(f.reads.at(-1),/hubUrl=/);
 await f.act(async()=>f.button('Use assembly catalog').props.onClick());const reads=f.reads.length;
 await f.act(async()=>old());assert.deepEqual(f.attempts,[]);assert.equal(f.reads.length,reads);
 await f.act(async()=>f.button('Add '+source.label).props.onClick());assert.equal(f.writes.length,1);
}));

test('actor null/B/A retires literal callbacks and cannot publish held schema data into a new catalog owner',async()=>{
 let resolve;const schemaGate={promise:new Promise(done=>{resolve=done;})};
 await fixture(async f=>{
  const oldAdd=f.button('Add '+source.label).props.onClick,oldInspect=f.button('Inspect schema: '+source.label).props.onClick;let pending;
  await f.act(async()=>{pending=oldInspect();});assert.equal(f.reads.length,2);
  await f.actor(null);await f.act(async()=>oldAdd());assert.deepEqual(f.attempts,[]);
  await f.actor('catalog-other');await f.actor('catalog-availability');
  await f.act(async()=>{resolve({fields:[{name:'SIMULATED-retired-schema'}]});await pending;});
  assert.doesNotMatch(f.text(),/SIMULATED-retired-schema/);
  const count=f.reads.length;await f.act(async()=>oldInspect());await f.act(async()=>oldAdd());assert.equal(f.reads.length,count);assert.deepEqual(f.attempts,[]);
  await f.act(async()=>f.button('Add '+source.label).props.onClick());assert.equal(f.writes.length,1);
 },{schemaGate});
});

for(const field of ['workspaceId','genome'])test(`${field} replacement and return do not revive old source actions`,()=>fixture(async f=>{
 const oldAdd=f.button('Add '+source.label).props.onClick,oldInspect=f.button('Inspect schema: '+source.label).props.onClick,original=f.props()[field];
 await f.render({[field]:field==='genome'?'mm39':original+'-next'});await f.render({[field]:original});const reads=f.reads.length;
 await f.act(async()=>oldAdd());await f.act(async()=>oldInspect());assert.equal(f.reads.length,reads);assert.deepEqual(f.attempts,[]);
 await f.act(async()=>f.button('Add '+source.label).props.onClick());assert.equal(f.writes.length,1);
}));

test('held preset ACK cannot dispatch its second source after permission retirement, and pending blocks duplicate invocation',async()=>{
 let resolve;const holdAdd={promise:new Promise(done=>{resolve=done;})},rows=[{...source,id:'ncbiRefSeqCurated',label:'SIMULATED gene',compatibility:{state:'available',renderer:'gene'}},{...source,id:'phastCons100way',label:'SIMULATED conservation'}];
 await fixture(async f=>{
  const preset=f.button('Add preset sources');assert.equal(preset.props.disabled,false);let pending;
  await f.act(async()=>{pending=preset.props.onClick();preset.props.onClick();});assert.equal(f.writes.length,1);assert.equal(f.writes[0].id,'ncbiRefSeqCurated');
  await f.render({mutationsAllowed:false});await f.render({mutationsAllowed:true});
  await f.act(async()=>{resolve();await pending;});assert.equal(f.writes.length,1,'issued first Add stands but old sequence must not issue a second Add');
  await f.act(async()=>f.button('Add preset sources').props.onClick());assert.equal(f.writes.length,3);assert.deepEqual(f.writes.slice(1).map(row=>row.id),['ncbiRefSeqCurated','phastCons100way']);
 },{rows,holdAdd});
});
