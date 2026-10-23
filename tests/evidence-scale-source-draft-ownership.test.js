import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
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
