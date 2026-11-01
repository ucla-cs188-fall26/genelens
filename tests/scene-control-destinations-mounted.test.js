// Actual complete footer / toolbar / statusbar components; only native output
// and decorative icons are adapted. No App/browser/CSS/hardware proof.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useMemo,useImperativeHandle,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {SettingsDestinationProvider} from '../src/settings-destination-context.js';
import {resolveWorkspaceCommand} from '../shared/workspace-command-registry.js';
import {createActionStatus} from '../shared/action-status.js';
import {actionStatusText} from '../shared/action-status.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');let serial=0;
const text=value=>typeof value==='string'||typeof value==='number'?String(value):Array.isArray(value)?value.map(text).join(''):React.isValidElement(value)?text(value.props.children):'';
async function mounted(file,run,{panel='scene-controls',patch={}}={}){
 const key='__sceneSettings'+(++serial),nodes=new Set(),focuses=[],calls=[],prior={act:globalThis.IS_REACT_ACT_ENVIRONMENT,document:globalThis.document};let root;
 const Host=React.forwardRef(function Host({tag,...props},ref){const node=useMemo(()=>({tag,isConnected:true,focus(){focuses.push(this);}}),[]);node.props=props;node.disabled=props.disabled===true;useImperativeHandle(ref,()=>node,[node]);useLayoutEffect(()=>{nodes.add(node);return()=>{node.isConnected=false;nodes.delete(node);};},[]);return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));});
 globalThis[key]={native:(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children)};globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.document={activeElement:{},addEventListener(){},removeEventListener(){}};
 const cache=new Map(),native=`const native=globalThis[${JSON.stringify(key)}].native;`;
 async function compile(url){if(cache.has(url.href))return cache.get(url.href);const result=(async()=>{let source=await readFile(url,'utf8');const imports=parse(source,{sourceType:'module',plugins:['jsx']}).program.body.filter(node=>node.type==='ImportDeclaration'),changes=[];for(const item of imports){const name=item.source.value,target=name.startsWith('.')?new URL(name,url):null;let href;if(name==='lucide-react'){const names=item.specifiers.map(spec=>spec.imported.name);href='data:text/javascript;base64,'+Buffer.from(names.map(name=>`export const ${name}=()=>null;`).join('\n')).toString('base64');}else href=target?(target.pathname.endsWith('.jsx')||target.pathname.endsWith('/settings-destination-context.js')?await compile(target):target.href):name.startsWith('node:')?name:pathToFileURL(require.resolve(name)).href;changes.push({start:item.source.start,end:item.source.end,href});}for(const item of changes.sort((a,b)=>b.start-a.start))source=source.slice(0,item.start)+JSON.stringify(item.href)+source.slice(item.end);source=source.replaceAll('React.createElement','native');const {code}=await transform(source+'\n'+native,{loader:'jsx',format:'esm',jsxFactory:'native'});return 'data:text/javascript;base64,'+Buffer.from(code).toString('base64');})();cache.set(url.href,result);return result;}
 try{
  const Component=(await import(await compile(new URL('../src/'+file,import.meta.url)))).default;
  const identity={workspaceId:'workspace-A',userId:'actor-A'},store=createActionStatus(()=>identity);store.setPending(2);
  const callback=name=>(...args)=>calls.push([name,...args]),props={chromosomeSpan:1000,sceneLevel:'sequence',geneView:false,span:72,rotation:0,onDetail:callback('detail'),onRotationChange:callback('rotation'),shelfOrder:[],shelfDensity:'comfortable',busy:false,mode:'orbit',dockOpen:false,propertiesOpen:false,tracksVisible:false,graphicsLost:false,navigationDisabled:false,spanLabel:'72bp',metadataAssembly:'SIMULATED',metadataStatus:'failed',metadataKnownSizes:false,metadataMessage:'SIMULATED metadata unavailable',onMode:callback('mode'),onDock:callback('dock'),onLayers:callback('layers'),onProperties:callback('properties'),onHistory:callback('history'),onFrame:callback('frame'),onToggleTracks:callback('tracks'),onPanLeft:callback('pan-left'),onPanRight:callback('pan-right'),onZoom:callback('zoom'),onResetHeadOn:callback('head-on'),onRetryMetadata:callback('metadata-retry'),onMetadataDetails:callback('metadata-details'),actionStatus:store,statusIdentity:identity,draftPending:true,busy:false,viewDirty:{current:false},online:true,syncPaused:false,canToggleSync:true,onToggleSync:callback('sync'),retryState:'exhausted',retryAttempt:3,retryNextDelay:0,onRetry:callback('save-retry'),onReviewRejected:callback('review'),source:'SIMULATED',unknownSequence:false,genome:'custom',chrom:'SIMULATED',sequenceLength:1000,...patch};
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});const owner={};
  const render=async(id,changes={})=>{Object.assign(props,changes);return act(async()=>root.render(React.createElement(SettingsDestinationProvider,{owner,panel,open:true,request:id?{id,token:{},isCurrent:()=>true}:null},React.createElement(Component,props))));};
  await render();await run({nodes,focuses,calls,render,text,props,store});
 }finally{if(root)await act(async()=>root.unmount());delete globalThis[key];if(prior.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior.act;if(prior.document===undefined)delete globalThis.document;else globalThis.document=prior.document;}
}
test('existing Scene controls and workspace status are real searchable shared destinations, not fabricated execution',()=>{
 for(const id of ['view.scene-controls','workspace.status']){const descriptor=resolveWorkspaceCommand(id);assert.ok(descriptor,id+' needs a shared descriptor');assert.equal(descriptor.enabled,false,'an unwired handler must fail closed');}
});
test('all six actual representation controls and rotation gain exact focus without changing locus or rotation',()=>mounted('WorkspaceViewFooter.jsx',async f=>{
 assert.equal([...f.nodes].filter(node=>node.tag==='button').length,6);assert.equal([...f.nodes].find(node=>node.tag==='input').props.value,0);assert.deepEqual(f.calls,[]);
 for(const key of ['bases','helix','sequence','gene','chromosome','genome','rotation']){const id='settings.navigation.'+(key==='rotation'?key:'scale.'+key),before=f.focuses.length;await f.render(id);assert.equal(f.focuses.length,before+1,id+' must focus its actual field');assert.equal(f.focuses.at(-1).props['data-settings-control'],id);assert.deepEqual(f.calls,[],'arrival must not frame/rotate');}
}));
test('actual 2D tracks and failed metadata controls gain exact destinations without toggling or reading',()=>mounted('WorkspaceViewportToolbar.jsx',async f=>{
 assert.ok([...f.nodes].some(node=>node.tag==='button'&&f.text(node.props.children).includes('2D tracks')));assert.ok([...f.nodes].some(node=>node.tag==='button'&&f.text(node.props.children)==='Retry chromosome metadata'));assert.deepEqual(f.calls,[]);
 for(const key of ['tracks','metadata.retry','metadata.details']){const id='settings.navigation.'+key,before=f.focuses.length;await f.render(id);assert.equal(f.focuses.length,before+1,id+' must focus its actual control');assert.equal(f.focuses.at(-1).props['data-settings-control'],id);assert.deepEqual(f.calls,[],'arrival must not toggle layers or retry metadata');}
}));
test('current pending-save status retains exact Sync and Retry actions while adding quiet-status focus routes',()=>mounted('WorkspaceStatusbar.jsx',async f=>{
 const sync=[...f.nodes].find(node=>node.tag==='button'&&f.text(node.props.children)==='Pause syncing'),retry=[...f.nodes].find(node=>node.tag==='button'&&f.text(node.props.children)==='Retry pending saves');assert.ok(sync);assert.ok(retry);assert.deepEqual(f.calls,[]);
 for(const key of ['sync','retry']){const id='settings.status.'+key,before=f.focuses.length;await f.render(id);assert.equal(f.focuses.length,before+1,id+' must focus its actual control');assert.equal(f.focuses.at(-1).props['data-settings-control'],id);assert.deepEqual(f.calls,[]);}
 await act(async()=>retry.props.onClick());assert.deepEqual(f.calls,[['save-retry']],'only explicit activation invokes original retry');
},{panel:'workspace-status'}));
test('unknown chromosome size focuses the actual unavailable reason and never substitutes a guessed span',()=>mounted('WorkspaceViewFooter.jsx',async f=>{
 await f.render('settings.navigation.scale.chromosome',{chromosomeSpan:null});assert.equal(f.focuses.length,1);assert.equal(f.focuses[0].props['data-settings-unavailable'],'settings.navigation.scale.chromosome');assert.equal([...f.nodes].find(node=>node.tag==='button'&&f.text(node.props.children)==='Chromosome').props.disabled,true);assert.deepEqual(f.calls,[]);
}));
test('actual scale and rotation callbacks are preserved and execute only after explicit action',()=>mounted('WorkspaceViewFooter.jsx',async f=>{
 await f.render('settings.navigation.scale.genome');assert.deepEqual(f.calls,[]);await act(async()=>f.focuses[0].props.onClick());assert.deepEqual(f.calls,[['detail','Genome',300000000]]);
 await f.render('settings.navigation.rotation');const event={target:{value:'.6'}};await act(async()=>f.focuses.at(-1).props.onChange(event));assert.equal(f.calls[1][0],'rotation');assert.equal(f.calls[1][1],event,'existing event/argument contract remains literal');
}));
test('all actual pan/zoom/head-on destinations preserve exact native callbacks without navigation on arrival',()=>mounted('WorkspaceViewportToolbar.jsx',async f=>{
 for(const key of ['pan-left','pan-right','zoom-in','zoom-out','head-on']){const before=f.focuses.length;await f.render('settings.navigation.'+key);assert.equal(f.focuses.length,before+1);assert.equal(f.focuses.at(-1).props['data-settings-control'],'settings.navigation.'+key);assert.deepEqual(f.calls,[]);}
 await act(async()=>f.focuses.at(-1).props.onClick());assert.deepEqual(f.calls,[['head-on']]);await f.render('settings.navigation.zoom-in');await act(async()=>f.focuses.at(-1).props.onClick());assert.deepEqual(f.calls.at(-1),['zoom',.5]);
}));
test('pending metadata, replay navigation and graphics recovery explain the same disabled native controls',()=>mounted('WorkspaceViewportToolbar.jsx',async f=>{
 for(const [id,patch]of [['settings.navigation.metadata.retry',{metadataStatus:'pending'}],['settings.navigation.pan-left',{navigationDisabled:true}],['settings.navigation.tracks',{graphicsLost:true}]]){
  await f.render(id,patch);
  if(id==='settings.navigation.pan-left'){
   assert.equal(f.focuses.at(-1).props['data-settings-availability-group'],true);
   assert.equal(f.text(f.focuses.at(-1).props.children),'Toolbar pan and zoom controls are unavailable during replay.');
   const control=[...f.nodes].find(node=>node.props['data-settings-control']===id),description=[...f.nodes].find(node=>node.props.id===control.props['aria-describedby']);
   assert.equal(control.disabled,true);assert.equal(description.props['data-settings-unavailable'],id);assert.match(f.text(description.props.children),/unavailable.*replay/);
  }else assert.equal(f.focuses.at(-1).props['data-settings-unavailable'],id);
  assert.deepEqual(f.calls,[]);
 }
}));
test('ready metadata missing-control request is truthful and never starts an unnecessary read',()=>mounted('WorkspaceViewportToolbar.jsx',async f=>{
 for(const id of ['settings.navigation.metadata.retry','settings.navigation.metadata.details']){await f.render(id,{metadataStatus:'ready'});assert.equal(f.focuses.at(-1).props['data-settings-prerequisite'],id);assert.deepEqual(f.calls,[]);}
}));
test('explicit tracks/failed-metadata activation retains original callback once, never on arrival',()=>mounted('WorkspaceViewportToolbar.jsx',async f=>{
 await f.render('settings.navigation.tracks');assert.deepEqual(f.calls,[]);await act(async()=>f.focuses.at(-1).props.onClick());assert.deepEqual(f.calls,[['tracks']]);await f.render('settings.navigation.metadata.retry');await act(async()=>f.focuses.at(-1).props.onClick());assert.deepEqual(f.calls.at(-1),['metadata-retry']);
}));
test('rejected-save Review and exhausted-save Retry stay distinct; unavailable Sync uses its real reason',()=>mounted('WorkspaceStatusbar.jsx',async f=>{
 await f.render('settings.status.review',{retryState:'permanent'});assert.equal(f.focuses.at(-1).props['data-settings-control'],'settings.status.review');assert.deepEqual(f.calls,[]);await act(async()=>f.focuses.at(-1).props.onClick());assert.deepEqual(f.calls,[['review']]);
 await f.render('settings.status.retry');assert.equal(f.focuses.at(-1).props['data-settings-prerequisite'],'settings.status.retry');await f.render('settings.status.sync',{canToggleSync:false});assert.equal(f.focuses.at(-1).props['data-settings-unavailable'],'settings.status.sync');assert.equal(f.calls.length,1);
},{panel:'workspace-status'}));
test('status entry is focus only and live store/draft authority never calls a pending edit saved',()=>mounted('WorkspaceStatusbar.jsx',async f=>{
 await f.render('settings.status');assert.equal(f.focuses[0].props['data-settings-destination'],'settings.status');assert.deepEqual(f.calls,[]);assert.equal(actionStatusText(f.store.getSnapshot(),{identity:f.props.statusIdentity,online:true,draftPending:true}),'Syncing changes…');
 await act(async()=>f.store.setPending(0));assert.equal(actionStatusText(f.store.getSnapshot(),{identity:f.props.statusIdentity,online:true,draftPending:true}),'Sync pending · unsynced local DNA');assert.deepEqual(f.calls,[]);
},{panel:'workspace-status'}));
