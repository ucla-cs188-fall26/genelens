import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {useEvidenceScaleSettingsCatalog} from '../src/use-evidence-scale-settings-catalog.js';
const source={id:'SIMULATED-same-id',label:'SIMULATED signal',type:'bigWig',source:'UCSC',assembly:'hg38',catalogId:'SIMULATED-provider',sourceVersion:'SIMULATED-v1',hubUrl:'https://signal.example.invalid/'+'x'.repeat(1400)+'/original',features:[],scaleLock:[-2,4]};
test('a replacement current evidence source with identical first1024 URL characters must not inherit prior numeric drafts',async()=>{
 let current=true;const catalog={workspaceId:'SIMULATED',tracks:[source],readOnly:false,isCurrent:()=>current},calls=[];
 await mountedChrome('EvidenceStatus',{tracks:[source],scaleSettingsCatalog:catalog,onRetry(){},onScale:(...args)=>calls.push(args)},async({all,render})=>{
  const minimum=all.find(row=>row.type==='input'&&row.props['aria-label']===source.id+' scale minimum');assert.ok(minimum);await act(async()=>minimum.props.onChange({target:{value:'-3.25'}}));
  const replacement={...source,hubUrl:source.hubUrl+'/different-tail'};assert.equal(replacement.hubUrl.slice(0,1024),source.hubUrl.slice(0,1024));current=false;
  const nextCatalog={workspaceId:'SIMULATED',tracks:[replacement],readOnly:false,isCurrent:()=>true},next=await render({tracks:[replacement],scaleSettingsCatalog:nextCatalog});
  assert.equal(next.find(row=>row.type==='input'&&row.props['aria-label']===source.id+' scale minimum').props.value,-2,'new source must initialize its own original declared scale, not inherit another source draft');assert.deepEqual(calls,[]);
 });
});

async function mountedActualCatalog(run){
 const tracks=[source,{...source,id:'SIMULATED-other',hubUrl:source.hubUrl+'/other'}],owner={},calls=[];
 await mountedChrome('EvidenceStatus',{owner,workspaceId:'SIMULATED',tracks,readOnly:false,onRetry(){},onScale:(...args)=>calls.push(args)},f=>run({...f,tracks,calls}),{useProps:p=>({...p,scaleSettingsCatalog:useEvidenceScaleSettingsCatalog({owner:p.owner,workspaceId:p.workspaceId,tracks:p.tracks,readOnly:p.readOnly,readCurrent:()=>p,isCurrent:()=>true}).catalog})});
}
test('actual hook keeps unrelated numeric draft when only another source membership changes',()=>mountedActualCatalog(async f=>{
 const inputs=f.all.filter(row=>row.type==='input'&&row.props['aria-label']?.endsWith(' scale minimum'));assert.equal(inputs.length,2);await act(async()=>{inputs[0].props.onChange({target:{value:'-3.25'}});inputs[1].props.onChange({target:{value:'-8.50'}});});
 const next=await f.render({tracks:[f.tracks[0],{...f.tracks[1],hubUrl:f.tracks[1].hubUrl+'/new-tail'}]});
 assert.equal(next.find(row=>row.type==='input'&&row.props['aria-label']===f.tracks[0].id+' scale minimum').props.value,'-3.25','unrelated source remains in its original presentation lifetime');assert.equal(next.find(row=>row.type==='input'&&row.props['aria-label']===f.tracks[1].id+' scale minimum').props.value,-2,'only replaced source initializes fresh');assert.deepEqual(f.calls,[]);
}));
test('actual hook preserves both source drafts on feature-only refresh, but new presentation owner resets them',()=>mountedActualCatalog(async f=>{
 const inputs=f.all.filter(row=>row.type==='input'&&row.props['aria-label']?.endsWith(' scale minimum'));await act(async()=>{inputs[0].props.onChange({target:{value:'-3.25'}});inputs[1].props.onChange({target:{value:'-8.50'}});});
 const refreshed=f.tracks.map(track=>({...track,features:[{id:'SIMULATED-new',start:1,end:2,value:0}]})),next=await f.render({tracks:refreshed});assert.equal(next.find(row=>row.type==='input'&&row.props['aria-label']===f.tracks[0].id+' scale minimum').props.value,'-3.25');assert.equal(next.find(row=>row.type==='input'&&row.props['aria-label']===f.tracks[1].id+' scale minimum').props.value,'-8.50');
 const owned=await f.render({owner:{}});assert.ok(owned.filter(row=>row.type==='input'&&row.props['aria-label']?.endsWith(' scale minimum')).every(row=>row.props.value===-2));assert.deepEqual(f.calls,[]);
}));
