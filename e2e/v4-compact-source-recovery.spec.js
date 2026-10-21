import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';
import {createVcfSourceDataset} from '../shared/vcf-source-dataset.js';
import {createImportContext,projectImportedTracks} from '../shared/import-source-context.js';
import {materializeVcfRegion} from '../shared/vcf-materialization.js';

for(const layout of ['Studio','Immersive'])test(`${layout}: targeted compact source recovery preserves ready-empty sibling and original DNA`,async({page},testInfo)=>{
 const user={guest:false,id:'compact-recovery-user',name:'Compact recovery tester'};
 const range={genome:'hg38',chrom:'chr1',start:1450,end:1570};
 const source=async(id,position)=>{
  const text=`##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS\n1\t${position}\tvariant-${id}\tA\tG\t50\tPASS\t.\tGT\t0/1\n`;
  const options={assembly:'hg38',name:'Compact source '+id,contigs:{chr1:100000}};
  const dataset=createVcfSourceDataset(text,options,{samples:['S'],recordCount:1,variantCount:1,contigs:['chr1']});
  const context=await createImportContext({workspaceId:'compact-recovery-work',revision:0,format:'vcf',text,...options});
  dataset.context=context;dataset.sourceSha256=context.textHash;
  return {id:'compact-recovery-'+id,label:'Compact source '+id,kind:'custom',type:'vcf',assembly:'hg38',source:'User VCF import',sourceVersion:context.textHash,features:[],status:'ready',vcfDataset:dataset,vcfDatasetIdentity:context.textHash,importDataset:{id:'dataset-'+id,context,recordCount:1,contigs:['chr1']}};
 };
 const tracks=[await source('A',1501),await source('B',5001)];
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{...range,sequence:'A'.repeat(120),source:'SIMULATED',tracks}});
 state.trackIntents=tracks.map(({features,vcfDataset,...track})=>track);
 state.view={...state.view,center:1510,span:120,sceneLevel:'sequence',dockOpen:true};
 const work={id:'compact-recovery-work',owner:user.id,state,initial:structuredClone(state),events:[],revision:0,members:[user]};
 const original=structuredClone({sequence:state.sequence,tracks:state.tracks,intents:state.trackIntents,overlays:state.overlays}),errors=[],http=[];
 const materializedA=await materializeVcfRegion(tracks[0],range),materializedB=await materializeVcfRegion(tracks[1],range);
 expect(materializedA.features.length).toBeGreaterThan(0);expect(materializedB.features).toEqual([]);
 const expectedA=projectImportedTracks([materializedA],state)[0];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(({userId,layout,sourceA})=>{
  localStorage.setItem('biolens:hints-dismissed','1');
  localStorage.setItem('biolens:layout:'+userId,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));
  const original=Worker.prototype.postMessage;
  let held=null;const listeners=new Set();
  const proof={requests:[],overflow:false,injected:false,heldCount:0,releasedCount:0,heldRequest:null,
   releaseHeld(){if(!held)return false;const {worker,data}=held;held=null;proof.releasedCount++;worker.dispatchEvent(new MessageEvent('message',{data}));return true;},
   restore(){proof.releaseHeld();for(const {worker,listener} of listeners)worker.removeEventListener('message',listener,true);listeners.clear();Worker.prototype.postMessage=original;}};
  window.__compactRecoveryProof=proof;
  Worker.prototype.postMessage=function(data,...rest){
   if(data?.operation==='vcf-region'){
    const request={sourceId:data.track?.id,id:data.id,range:{...data.range},injected:false};
    if(proof.requests.length<32)proof.requests.push(request);else proof.overflow=true;
    if(data.track?.id===sourceA&&!proof.injected){
     proof.injected=true;request.injected=true;
     // Controlled protocol failure only. No successful output is fabricated;
     // every later postMessage goes to the real immutable-source worker.
     queueMicrotask(()=>this.dispatchEvent(new MessageEvent('message',{data:{id:data.id,error:'Controlled first compact A failure'}})));
     return;
    }
    if(data.track?.id===sourceA&&proof.requests.filter(item=>item.sourceId===sourceA).length===2){
     const worker=this,entry={worker,listener:null};
     entry.listener=event=>{
      if(event.data?.id!==data.id||!event.data.result)return;
      worker.removeEventListener('message',entry.listener,true);listeners.delete(entry);
      // Scheduling control only: hold the IDENTICAL actual worker result until
      // native keyboard disclosure closing finishes. No result/ID is replaced.
      event.stopImmediatePropagation();held={worker,data:event.data};proof.heldCount++;proof.heldRequest={id:data.id,sourceId:data.track.id,range:{...data.range}};
     };
     listeners.add(entry);worker.addEventListener('message',entry.listener,true);
    }
   }
   return original.call(this,data,...rest);
  };
 },{userId:user.id,layout,sourceA:tracks[0].id});
 await page.route('**/api/**',async route=>{
  const url=new URL(route.request().url()),path=url.pathname;http.push({path,method:route.request().method()});let data=work;
  if(path==='/api/auth/me')data={user};else if(path==='/api/organisms')data=[];else if(path==='/api/workspaces')data=[work];
  else if(path.endsWith('/chromosomes'))data=[{name:'chr1',size:100000}];
  else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};
  else if(path==='/api/region'){
   const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));
   data={genome:'hg38',chrom:'chr1',start,end,sequence:'A'.repeat(Math.min(100000,end-start)),tracks:[]};
  }else if(path.endsWith('/events')){
   const body=route.request().postDataJSON(),event={...body,revision:++work.revision,userId:user.id,time:Date.now()};work.events.push(event);work.state=applyAction(work.state,event);data={workspace:work,event};
  }else if(path.endsWith('/models')||path.includes('/alphafold/')||path.endsWith('/tracks'))data=[];
  else if(path==='/api/track')data={status:'failed',features:[],error:'Compact fixture must not fetch remote evidence'};
  await route.fulfill({json:data});
 });
 let proof;
 try{
  await page.goto('/');
  if(!await page.getByText(/^Evidence sources and coverage/).isVisible())await page.getByRole('button',{name:'Workspace controls',exact:true}).first().click();
  const coverage=page.locator('details').filter({has:page.locator(':scope > summary').filter({hasText:/^Evidence sources and coverage/})}).first();await coverage.locator(':scope > summary').click();
  const sourceRow=id=>coverage.locator('details').filter({has:page.locator(':scope > summary').filter({hasText:new RegExp('^Compact source '+id+' ·')})}).first();
  await expect(sourceRow('A').locator(':scope > summary')).toHaveText('Compact source A · failed');
  await expect(sourceRow('B').locator(':scope > summary')).toHaveText('Compact source B · ready');
  await sourceRow('A').locator(':scope > summary').click();await sourceRow('B').locator(':scope > summary').click();
  await expect(sourceRow('A').getByRole('status')).toContainText('Controlled first compact A failure');
  const metadata=id=>sourceRow(id).locator('details').filter({has:page.locator(':scope > summary').filter({hasText:'Source metadata and completeness'})}).first();
  await metadata('A').locator(':scope > summary').click();await metadata('B').locator(':scope > summary').click();
  const readMetadata=async id=>JSON.parse(await metadata(id).locator('pre').innerText());
  const keyboardToggle=async(details,open,key)=>{
   await expect(details).toHaveJSProperty('open',!open);
   await details.locator(':scope > summary').focus();await details.locator(':scope > summary').press(key);
   await expect(details).toHaveJSProperty('open',open);
  };
  const beforeB=await readMetadata('B');
  await expect(sourceRow('B').getByRole('status')).toContainText('Local VCF query returned no records for hg38 chr1:[1450,1570) (reference coordinates).');
  await expect(sourceRow('B').getByRole('status')).toContainText('Current display coverage and genome-wide absence are not established.');
  expect(beforeB.localQuery.returnedRecords).toBe(0);expect(beforeB.localQuery.sourceSha256).toBe(tracks[1].vcfDataset.sourceSha256);
  expect(beforeB.status).toBe('ready');expect(beforeB.materializedRange).toEqual(range);expect(beforeB.sourceRecordCount).toBe(1);expect(beforeB.vcfDataset.recordCount).toBe(1);expect(beforeB.vcfDataset.context).toEqual(tracks[1].vcfDataset.context);
  await keyboardToggle(metadata('B'),false,'Space');await expect(metadata('B').locator('pre')).toHaveCount(0);
  await expect(sourceRow('B')).toHaveJSProperty('open',true);await expect(coverage).toHaveJSProperty('open',true);
  await keyboardToggle(metadata('B'),true,'Enter');expect(await readMetadata('B')).toEqual(beforeB);
  await expect(sourceRow('B').getByText(/^Original source record inspector/)).toHaveCount(0);
  proof=await page.evaluate(()=>({requests:window.__compactRecoveryProof.requests,overflow:window.__compactRecoveryProof.overflow,injected:window.__compactRecoveryProof.injected}));
  expect(proof.overflow).toBe(false);expect(proof.injected).toBe(true);
  expect(proof.requests.filter(request=>request.sourceId===tracks[0].id)).toHaveLength(1);expect(proof.requests.filter(request=>request.sourceId===tracks[1].id)).toHaveLength(1);
  for(const request of proof.requests)expect(request.range).toEqual(range);
  const beforeIdentity={workspaceId:work.id,actor:user.id,genome:work.state.genome,chrom:work.state.chrom,start:work.state.start,center:work.state.view.center,span:work.state.view.span};
  expect(beforeIdentity).toEqual({workspaceId:'compact-recovery-work',actor:'compact-recovery-user',genome:'hg38',chrom:'chr1',start:1450,center:1510,span:120});
  await sourceRow('A').getByRole('button',{name:'Retry this source',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.__compactRecoveryProof.heldCount)).toBe(1);
  const held=await page.evaluate(()=>window.__compactRecoveryProof.heldRequest);expect(held.sourceId).toBe(tracks[0].id);expect(held.range).toEqual(range);
  await keyboardToggle(metadata('A'),false,'Enter');await expect(metadata('A').locator('pre')).toHaveCount(0);
  await expect(sourceRow('A')).toHaveJSProperty('open',true);await expect(coverage).toHaveJSProperty('open',true);
  await keyboardToggle(sourceRow('A'),false,'Space');await expect(coverage).toHaveJSProperty('open',true);
  await keyboardToggle(coverage,false,'Enter');await expect(coverage.locator('pre')).toHaveCount(0);
  expect(await page.evaluate(()=>window.__compactRecoveryProof.releaseHeld())).toBe(true);
  await expect(sourceRow('A').locator(':scope > summary')).toHaveText('Compact source A · ready');
  await expect(coverage).toHaveJSProperty('open',false);await expect(sourceRow('A')).toHaveJSProperty('open',false);await expect(coverage.locator('pre')).toHaveCount(0);
  await keyboardToggle(coverage,true,'Space');await expect(sourceRow('A')).toHaveJSProperty('open',false);
  await expect(sourceRow('B')).toHaveJSProperty('open',true);await expect(metadata('B')).toHaveJSProperty('open',true);expect(await readMetadata('B')).toEqual(beforeB);
  await keyboardToggle(sourceRow('A'),true,'Enter');await expect(metadata('A')).toHaveJSProperty('open',false);await keyboardToggle(metadata('A'),true,'Space');
  await expect(sourceRow('A').getByRole('button',{name:'Retry this source',exact:true})).toHaveCount(0);
  const records=sourceRow('A').locator('details').filter({has:page.locator(':scope > summary').filter({hasText:/^Original source record inspector/})}).first();await records.locator(':scope > summary').click();
  expect(JSON.parse(await records.locator('pre').innerText())).toEqual(expectedA.features.slice(0,100).map(feature=>({id:feature.id,anchor:feature.anchor,measurement:feature.measurement,original:feature.details})).map(value=>JSON.parse(JSON.stringify(value))));
  const afterA=await readMetadata('A');expect(afterA.status).toBe('ready');expect(afterA.materializedRange).toEqual(range);expect(afterA.vcfDataset).toEqual(tracks[0].vcfDataset);
  expect(await readMetadata('B')).toEqual(beforeB);
  await expect(sourceRow('B').getByRole('status')).toContainText('Local VCF query returned no records for hg38 chr1:[1450,1570) (reference coordinates).');
  await expect(sourceRow('B').getByRole('status')).toContainText('Current display coverage and genome-wide absence are not established.');
  proof=await page.evaluate(()=>({requests:window.__compactRecoveryProof.requests,overflow:window.__compactRecoveryProof.overflow,injected:window.__compactRecoveryProof.injected}));
  expect(proof.requests.filter(request=>request.sourceId===tracks[0].id)).toHaveLength(2);expect(proof.requests.filter(request=>request.sourceId===tracks[1].id)).toHaveLength(1);expect(proof.requests.filter(request=>request.injected)).toHaveLength(1);expect(proof.overflow).toBe(false);
  const delivery=await page.evaluate(()=>({held:window.__compactRecoveryProof.heldCount,released:window.__compactRecoveryProof.releasedCount,request:window.__compactRecoveryProof.heldRequest}));expect(delivery).toEqual({held:1,released:1,request:{id:proof.requests.find(request=>request.sourceId===tracks[0].id&&!request.injected).id,sourceId:tracks[0].id,range}});
  for(const request of proof.requests)expect(request.range).toEqual(range);
  expect({workspaceId:work.id,actor:user.id,genome:work.state.genome,chrom:work.state.chrom,start:work.state.start,center:work.state.view.center,span:work.state.view.span}).toEqual(beforeIdentity);
  expect(work.state.sequence).toBe(original.sequence);expect(work.state.tracks).toEqual(original.tracks);expect(work.state.trackIntents).toEqual(original.intents);expect(work.state.overlays).toEqual(original.overlays);
  expect(work.events.filter(event=>['edit','track','removeTrack','overlay','load'].includes(event.type))).toEqual([]);expect(http.filter(request=>request.path==='/api/track')).toEqual([]);expect(errors).toEqual([]);
 }finally{
  proof=await page.evaluate(()=>{const p=window.__compactRecoveryProof;return p?{requests:p.requests,overflow:p.overflow,injected:p.injected,heldCount:p.heldCount,releasedCount:p.releasedCount,heldRequest:p.heldRequest}:null;}).catch(()=>proof);
  await page.evaluate(()=>window.__compactRecoveryProof?.restore()).catch(()=>{});
  await testInfo.attach('compact-source-recovery',{contentType:'application/json',body:JSON.stringify({layout,range,proof,http,errors,events:work.events})});
 }
});
