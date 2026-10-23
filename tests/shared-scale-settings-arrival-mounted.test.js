import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useRef,useLayoutEffect} from 'react';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {useEvidenceScaleSettingsCatalog} from '../src/use-evidence-scale-settings-catalog.js';
import {prepareEvidenceSharedScaleSettings,currentEvidenceScaleTarget} from '../shared/evidence-scale-settings.js';

// Real catalog/component/context/disclosures; native focus/ref output is a
// controlled host, NOT browser actionability, geometry, or provider evidence.
function nativeHost(document){
 const nodes=new Set(),focused=[];
 function Host({tag,ref:forwarded,...props}){
  const ref=useRef(null);if(!ref.current)ref.current={isConnected:false,open:false,focus(){focused.push(this);document.activeElement=this;}};const node=ref.current;node.tag=tag;node.props=props;node.disabled=!!props.disabled;if(props.open!==undefined)node.open=props.open;
  useLayoutEffect(()=>{nodes.add(node);node.isConnected=true;return()=>{nodes.delete(node);node.isConnected=false;};},[]);
  useLayoutEffect(()=>{if(typeof forwarded==='function'){const cleanup=forwarded(node);return typeof cleanup==='function'?cleanup:()=>forwarded(null);}if(forwarded){forwarded.current=node;return()=>{if(forwarded.current===node)forwarded.current=null;};}},[forwarded]);
  return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));
 }
 return {focused,get nodes(){return [...nodes];},create:(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children),snapshot:()=>({children:[...nodes].map(node=>({type:node.tag,props:node.props}))})};
}
const tracks=['one','two','three','four'].map((id,index)=>({id,label:'SIMULATED equal signal',type:'bigWig',source:'UCSC',assembly:'hg38',sourceVersion:'SIMULATED-1',sourceTrack:id,hubUrl:`https://${id}.example.invalid/hub.txt`,units:index<2?'SIMULATED alpha':'SIMULATED beta',features:[],scaleLock:[-2,4]}));
async function mounted(layout,run){
 const prior=globalThis.document,listeners=new Map(),document={activeElement:{},addEventListener:(type,fn)=>listeners.set(type,fn),removeEventListener:(type,fn)=>{if(listeners.get(type)===fn)listeners.delete(type);}};globalThis.document=document;
 const host=nativeHost(document),owner={},calls=[];let catalog,held,allowed=true;
 const props={layout,tracks,collectionOpen:false,request:null,onRetry(){assert.fail('No retrieval');},onSharedScale:(chosen,scale)=>{calls.push([chosen.map(track=>track.id),scale]);return held?.promise;}};
 try{await mountedChrome('EvidenceStatus',props,async f=>{
  const row=(control,units='SIMULATED alpha',id='two')=>prepareEvidenceSharedScaleSettings(catalog).find(row=>row.control===control&&row.group.units===units&&(control!=='select'||row.track.id===id));
  const field=(control,units,id)=>host.nodes.find(node=>node.props['data-settings-control']===row(control,units,id)?.id);
  const request=(control,units,id)=>{const target=row(control,units,id),claim=catalog;return {id:target.id,token:{},isCurrent:()=>!!currentEvidenceScaleTarget(target.id,claim)};};
  await run({...f,host,document,listeners,calls,field,request,row,get catalog(){return catalog;},hold:()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return held={promise,resolve,reject};},retire:()=>{allowed=false;}});
 },{hostFactory:()=>host,useProps:p=>{catalog=useEvidenceScaleSettingsCatalog({owner,workspaceId:'SIMULATED-shared-arrival',tracks:p.tracks,readOnly:false,readCurrent:()=>({workspaceId:'SIMULATED-shared-arrival',tracks:p.tracks,readOnly:false}),isCurrent:()=>allowed}).catalog;return {...p,scaleSettingsCatalog:catalog};},settingsProviderProps:p=>({owner,panel:'collection',open:p.collectionOpen,request:p.request})});}
 finally{if(prior===undefined)delete globalThis.document;else globalThis.document=prior;}
}
for(const layout of ['studio','immersive'])test(`${layout}: shared arrival reveals exact original field without selection or raw-draft changes`,()=>mounted(layout,async f=>{
 const minimum=f.field('minimum'),maximum=f.field('maximum'),one=f.field('select','SIMULATED alpha','one'),two=f.field('select');assert.ok(minimum);assert.equal(one.props.checked,false);assert.equal(two.props.checked,false);
 await act(async()=>{one.props.onChange({target:{checked:true}});two.props.onChange({target:{checked:true}});});await act(async()=>{minimum.props.onChange({target:{value:'-3.25'}});maximum.props.onChange({target:{value:'7.50'}});});
 await f.render({request:f.request('maximum')});assert.equal(f.host.focused.length,0,'closed Collection cannot consume');await f.render({collectionOpen:true});assert.equal(f.host.focused.at(-1),maximum);assert.equal(minimum.props.value,'-3.25');assert.equal(maximum.props.value,'7.50');assert.equal(one.props.checked,true);assert.equal(two.props.checked,true);assert.deepEqual(f.calls,[]);assert.equal(f.host.nodes.filter(node=>node.tag==='details'&&node.open).length,2,'outer + shared only');
 const count=f.host.focused.length;await f.render({});assert.equal(f.host.focused.length,count);await f.render({request:f.request('select')});assert.equal(f.host.focused.at(-1),two);assert.equal(two.props.checked,true,'arrival never toggles checkbox');assert.deepEqual(f.calls,[]);
 // Original nonzero draft in unrelated group survives current source replacement.
 const beta=f.field('minimum','SIMULATED beta');await act(async()=>beta.props.onChange({target:{value:'-9.75'}}));await f.render({request:null,tracks:tracks.map(track=>track.id==='one'?{...track,sourceVersion:'SIMULATED-2'}:track)});assert.equal(f.field('minimum','SIMULATED beta'),beta);assert.equal(beta.props.value,'-9.75');assert.equal(f.field('select').props.checked,false,'replaced member resets only affected group');
}));
for(const layout of ['studio','immersive'])test(`${layout}: original pending shared save retains drafts and delays arrival until settlement`,()=>mounted(layout,async f=>{
 await f.render({collectionOpen:true,request:f.request('minimum')});const minimum=f.field('minimum'),maximum=f.field('maximum');await act(async()=>{f.field('select','SIMULATED alpha','one').props.onChange({target:{checked:true}});f.field('select').props.onChange({target:{checked:true}});});await act(async()=>{minimum.props.onChange({target:{value:'-3.25'}});maximum.props.onChange({target:{value:'7.50'}});});
 const held=f.hold();let save;await act(async()=>{save=f.field('lock').props.onClick();});assert.deepEqual(f.calls,[[['one','two'],[-3.25,7.5]]]);assert.equal(maximum.disabled,true);const count=f.host.focused.length;
 await f.render({request:f.request('maximum')});assert.equal(f.host.focused.length,count);assert.equal(maximum.props.value,'7.50');
 await f.render({tracks:[...tracks.slice(1),{...tracks[0],scaleLock:[-3.25,7.5]}]});assert.equal(f.field('maximum'),maximum,'first same-source ACK/reorder must not remount pending original group');assert.equal(maximum.props.value,'7.50');assert.equal(f.host.focused.length,count);assert.equal(f.field('select').props.checked,true);
 await act(async()=>{held.resolve();await save;});assert.equal(maximum.disabled,false);assert.equal(f.host.focused.length,count+1);assert.equal(f.host.focused.at(-1),maximum);assert.equal(maximum.props.value,'7.50');assert.deepEqual(f.calls,[[['one','two'],[-3.25,7.5]]]);
}));
test('original invalid shared range and failed save remain local; explicit retry alone invokes again',()=>mounted('studio',async f=>{
 await f.render({collectionOpen:true});await act(async()=>{f.field('select','SIMULATED alpha','one').props.onChange({target:{checked:true}});f.field('select').props.onChange({target:{checked:true}});});
 await act(async()=>f.field('minimum').props.onChange({target:{value:'2'}}));await act(async()=>f.field('lock').props.onClick());assert.deepEqual(f.calls,[]);assert.ok(f.host.nodes.some(node=>node.props.role==='alert'));
 await act(async()=>f.field('minimum').props.onChange({target:{value:'-3.25'}}));const held=f.hold();let save;await act(async()=>{save=f.field('lock').props.onClick();});await act(async()=>{held.reject(Error('SIMULATED save failure'));await save;});assert.equal(f.calls.length,1);assert.equal(f.field('minimum').props.value,'-3.25');assert.equal(f.field('select').props.checked,true);assert.equal(f.field('lock').disabled,false);
 const retry=f.hold();await act(async()=>{save=f.field('lock').props.onClick();});assert.equal(f.calls.length,2);await act(async()=>{retry.resolve();await save;});assert.deepEqual(f.calls[1],f.calls[0]);
}));
test('retired pending shared request cannot refocus and disabled action arrival never auto-selects sources',()=>mounted('immersive',async f=>{
 await f.render({collectionOpen:true,request:f.request('lock')});assert.notEqual(f.host.focused.at(-1),f.field('lock'));assert.equal(f.field('select').props.checked,false);assert.deepEqual(f.calls,[]);
 const count=f.host.focused.length;f.retire();await f.render({request:f.request('minimum')});assert.equal(f.host.focused.length,count);assert.deepEqual(f.calls,[]);
}));
