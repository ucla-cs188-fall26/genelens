import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect,useRef} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {prepareEvidenceScaleSettings,currentEvidenceScaleTarget} from '../shared/evidence-scale-settings.js';

// Real controls/context/disclosure hooks; native DOM refs/focus/event delivery
// are controlled boundaries. This does NOT establish browser CSS/scroll geometry.
function nativeHost(document){
 const nodes=new Set(),focused=[];
 function Host({tag,ref:forwarded,...props}){
  const ref=useRef(null);if(!ref.current)ref.current={isConnected:false,open:false,focus(){focused.push(this);document.activeElement=this;}};const node=ref.current;node.props=props;node.tag=tag;node.disabled=!!props.disabled;if(props.open!==undefined)node.open=props.open;
  useLayoutEffect(()=>{nodes.add(node);node.isConnected=true;return()=>{nodes.delete(node);node.isConnected=false;};},[]);
  useLayoutEffect(()=>{if(typeof forwarded==='function'){const cleanup=forwarded(node);return typeof cleanup==='function'?cleanup:()=>forwarded(null);}if(forwarded){forwarded.current=node;return()=>{if(forwarded.current===node)forwarded.current=null;};}},[forwarded]);
  return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));
 }
 return {focused,get nodes(){return [...nodes];},create:(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children),snapshot:()=>({children:[...nodes].map(node=>({type:node.tag,props:node.props}))})};
}
const tracks=['one','two'].map(id=>({id:'SIMULATED-'+id,label:'SIMULATED same signal',source:'UCSC',assembly:'hg38',catalogId:'SIMULATED-provider',hubUrl:`https://${id}.example.invalid/hub.txt`,sourceVersion:'SIMULATED-v1',type:'bigWig',features:[],status:'complete',scaleLock:[-2,4]}));
async function mounted(layout,run){
 const prior=globalThis.document,listeners=new Map(),document={activeElement:{},addEventListener:(type,fn)=>listeners.set(type,fn),removeEventListener:(type,fn)=>{if(listeners.get(type)===fn)listeners.delete(type);}};globalThis.document=document;
 const host=nativeHost(document),owner={},calls=[];let live=true,held=null;
 const catalog={workspaceId:'SIMULATED-arrival',tracks,readOnly:false,isCurrent:()=>live};catalog.rows=prepareEvidenceScaleSettings(catalog);
 const request=control=>({id:catalog.rows.find(row=>row.track.id===tracks[1].id&&row.control===control).id,token:{},isCurrent:()=>!!currentEvidenceScaleTarget(catalog.rows.find(row=>row.track.id===tracks[1].id&&row.control===control).id,catalog)});
 const props={layout,tracks,scaleSettingsCatalog:catalog,collectionOpen:false,request:null,onRetry(){assert.fail('Arrival cannot fetch');},onCancel(){assert.fail('Arrival cannot cancel');},onScale:(track,scale)=>{calls.push([track.id,scale]);return held?.promise;}};
 try{await mountedChrome('EvidenceStatus',props,async f=>{
  const field=control=>host.nodes.find(node=>node.props['data-settings-control']===catalog.rows.find(row=>row.track.id===tracks[1].id&&row.control===control).id);
  const hold=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});held={promise,resolve};return held;};
  await run({...f,host,document,listeners,catalog,calls,field,request,hold,retire:()=>{live=false;}});
 },{hostFactory:()=>host,settingsProviderProps:p=>({owner,panel:'collection',open:p.collectionOpen,request:p.request})});}
 finally{if(prior===undefined)delete globalThis.document;else globalThis.document=prior;}
}

for(const layout of ['studio','immersive'])test(`${layout}: reveal same source fields once and retain numeric drafts on arrival/retirement`,()=>mounted(layout,async f=>{
 const minimum=f.field('minimum'),maximum=f.field('maximum');assert.ok(minimum);assert.ok(maximum);assert.equal(f.host.focused.length,0);
 await act(async()=>{minimum.props.onChange({target:{value:'-3.25'}});maximum.props.onChange({target:{value:'7.50'}});});
 const request=f.request('minimum');await f.render({request});assert.equal(f.host.focused.length,0,'closed Collection cannot consume request');
 await f.render({collectionOpen:true});assert.equal(f.host.focused.length,1);assert.equal(f.host.focused[0],minimum);assert.equal(minimum.props.value,'-3.25');assert.equal(maximum.props.value,'7.50');assert.deepEqual(f.calls,[]);assert.equal(f.host.nodes.filter(node=>node.tag==='details'&&node.open).length,2,'only outer and target source disclosures open');
 await f.render({});assert.equal(f.host.focused.length,1);assert.equal(f.field('minimum'),minimum,'same original numeric input survives arrival');
 const openDetails=f.host.nodes.filter(node=>node.tag==='details'&&node.open);const source=openDetails[1];source.open=false;await act(async()=>source.props.onToggle({target:source,currentTarget:source}));assert.equal(source.open,false);await f.render({});assert.equal(source.open,false,'consumed request does not reopen user-closed source');
 await f.render({request:f.request('maximum')});assert.equal(f.host.focused.at(-1),maximum);assert.equal(maximum.props.value,'7.50');assert.deepEqual(f.calls,[]);
 const count=f.host.focused.length;f.retire();await f.render({request:f.request('minimum')});assert.equal(f.host.focused.length,count);assert.deepEqual(f.calls,[]);
}));

for(const layout of ['studio','immersive'])test(`${layout}: held original save delays exact arrival without consuming or changing drafts`,()=>mounted(layout,async f=>{
 await f.render({collectionOpen:true,request:f.request('minimum')});const minimum=f.field('minimum'),maximum=f.field('maximum');
 await act(async()=>{minimum.props.onChange({target:{value:'-3.25'}});maximum.props.onChange({target:{value:'7.50'}});});const held=f.hold();let save;
 await act(async()=>{save=f.field('lock').props.onClick();});assert.equal(minimum.disabled,true);assert.deepEqual(f.calls,[[tracks[1].id,[-3.25,7.5]]]);const count=f.host.focused.length;
 await f.render({request:f.request('maximum')});assert.equal(f.host.focused.length,count,'pending field/heading cannot consume arrival');assert.equal(minimum.props.value,'-3.25');assert.equal(maximum.props.value,'7.50');
 await act(async()=>{held.resolve();await save;});assert.equal(maximum.disabled,false);assert.equal(f.host.focused.length,count+1);assert.equal(f.host.focused.at(-1),maximum);assert.equal(maximum.props.value,'7.50');assert.deepEqual(f.calls,[[tracks[1].id,[-3.25,7.5]]]);
}));

test('trusted user interruption while save pending prevents later refocus; invalid Lock retains original validation',()=>mounted('immersive',async f=>{
 await f.render({collectionOpen:true,request:f.request('minimum')});const held=f.hold();let save;await act(async()=>{save=f.field('lock').props.onClick();});const count=f.host.focused.length;
 await f.render({request:f.request('maximum')});f.listeners.get('keydown')?.({isTrusted:true,type:'keydown',target:f.document.activeElement});await act(async()=>{held.resolve();await save;});assert.equal(f.host.focused.length,count);
 const minimum=f.field('minimum');await act(async()=>minimum.props.onChange({target:{value:'2'}}));assert.equal(f.field('lock').disabled,true);await f.render({request:f.request('lock')});assert.notEqual(f.host.focused.at(-1),f.field('lock'));assert.match(chromeText({props:f.host.focused.at(-1).props}),/finite increasing scale containing zero/);assert.equal(f.calls.length,1);
}));
