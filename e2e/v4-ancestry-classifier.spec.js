import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';
import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {verifyVcfSourceDataset} from '../shared/vcf-source-dataset.js';
import {parseVcfImport} from '../shared/vcf-import.js';
import reference from './helpers/public-reference-HG00096.json' with {type:'json'};

// Failure-safe bounded observations only: no VCF/genotype/request bodies,
// browser instrumentation, changed assertions, delays or extra scientific work.
const classifierObservations=new WeakMap();
function observeClassifier(page){
 if(classifierObservations.has(page))return;
 const record={phase:'setup',steps:[],pageErrors:[],consoleErrors:[],requests:[],responses:[],requestFailures:[],dropped:{}};classifierObservations.set(page,record);
 const append=(key,value,limit=64)=>{if(record[key].length<limit)record[key].push(value);else record.dropped[key]=(record.dropped[key]||0)+1;};
 const path=url=>{try{return new URL(url).pathname.slice(0,240);}catch{return '(unavailable path)';}};
 page.on('pageerror',error=>append('pageErrors',{phase:record.phase,message:String(error.message).slice(0,4000),stack:String(error.stack||'').slice(0,8000)},16));
 page.on('console',message=>{if(message.type()==='error')append('consoleErrors',{phase:record.phase,text:message.text().slice(0,5000)},16);});
 page.on('crash',()=>append('pageErrors',{phase:record.phase,message:'Browser page crash'},16));
 page.on('request',request=>{const url=path(request.url());if(url.startsWith('/api/')){const value={phase:record.phase,method:request.method(),path:url};record.lastRequest=value;append('requests',value,96);}});
 page.on('response',response=>{const url=path(response.url());if(url.startsWith('/api/')||response.status()>=400){const value={phase:record.phase,status:response.status(),path:url};record.lastResponse=value;append('responses',value,96);}});
 page.on('requestfailed',request=>append('requestFailures',{phase:record.phase,path:path(request.url()),error:String(request.failure()?.errorText||'').slice(0,1000)},16));
}
function classifierStep(page,phase){const record=classifierObservations.get(page);if(!record)return;record.phase=phase;if(record.steps.length<48)record.steps.push(phase);else record.dropped.steps=(record.dropped.steps||0)+1;}
// Failure-only read-only Fiber diagnostic. Data descriptors only; no authority,
// source/currentness/session methods are invoked and no sequence/genotypes copied.
async function classifierFailureOwner(page){return page.evaluate(()=>{
 const value=(object,key)=>{if(!object||typeof object!=='object')return undefined;const field=Object.getOwnPropertyDescriptor(object,key);return field&&Object.hasOwn(field,'value')?field.value:undefined;};
 const safe=v=>typeof v==='string'?v.slice(0,128):Number.isSafeInteger(v)?v:null;
 const app=document.querySelector('.app');if(!app)return {available:false,reason:'app-unavailable'};
 const key=Object.getOwnPropertyNames(app).find(key=>key.startsWith('__reactFiber$'));let fiber=key?value(app,key):null;
 for(let count=0;fiber&&count<40;count++,fiber=value(fiber,'return')){
  let hook=value(fiber,'memoizedState'),hooks=[];for(let n=0;hook&&n<1024;n++,hook=value(hook,'next'))hooks.push(value(hook,'memoizedState'));
  const refs=hooks.map((item,index)=>({index,current:value(item,'current')}));
  const work=refs.find(item=>typeof value(item.current,'id')==='string'&&Array.isArray(value(item.current,'events'))&&value(item.current,'state'));
  if(!work)continue;
  const claim=refs.find(item=>typeof value(item.current,'label')==='string'&&value(item.current,'session')&&typeof value(item.current,'generation')==='number');
  const statuses=refs.filter(item=>Object.hasOwn(item.current||{},'workspaceId')&&Object.hasOwn(item.current||{},'userId')).slice(0,8).map(item=>({hook:item.index,actor:safe(value(item.current,'userId')),workspace:safe(value(item.current,'workspaceId'))}));
  // Original contiguous App declaration: workRef followed by fourteen useRefs
  // through loadGeneration; refuse a nonnumeric/changed declaration shape.
  const generation=value(hooks[work.index+14],'current'),events=value(work.current,'events'),last=events.at(-1);
  return {available:true,work:{id:safe(value(work.current,'id')),revision:safe(value(work.current,'revision')),eventCount:events.length,lastEvent:{id:safe(value(last,'id')),type:safe(value(last,'type')),revision:safe(value(last,'revision')),actor:safe(value(last,'userId'))}},loadGeneration:Number.isSafeInteger(generation)?generation:null,loadGenerationProvenance:'original-contiguous-App-workRef-plus14; unavailable-if-shape-changed',claim:claim?{actor:safe(value(claim.current,'actor')),workspace:safe(value(claim.current,'workspaceId')),generation:safe(value(claim.current,'generation')),sessionOwner:safe(value(value(claim.current,'session'),'owner'))}:null,statuses,modalTokenComparison:'unavailable-private-closure; no methods invoked'};
 }
 return {available:false,reason:'original-App-hook-shape-unavailable'};
 }).catch(()=>({available:false,reason:'document-or-context-unavailable'}));}

test.afterEach(async({page},testInfo)=>{const record=classifierObservations.get(page);if(record&&testInfo.status!==testInfo.expectedStatus)record.failureOwner=await classifierFailureOwner(page);if(record)await testInfo.attach('bounded-public-classifier-progress',{body:JSON.stringify({status:testInfo.status,expectedStatus:testInfo.expectedStatus,...record}),contentType:'application/json'});});

const sites=(await fs.readFile(new URL('../problems/v4/ancestry-reference/runtime-bundle/GRCH37.sites',import.meta.url),'utf8')).trim().split(/\r?\n/).map(line=>{const [chrom,pos,ref,alt]=line.split(':');return {chrom,pos:Number(pos),ref,alt};});
if(sites.length!==reference.markerCount||reference.dosages.length!==sites.length)throw Error('Public reference fixture and marker panel differ.');
function vcf({variantOnly=false,addExcluded=false,wrongBuildSubset=false}={}){
 const rows=sites.flatMap((site,index)=>{const dosage=reference.dosages[index];if(wrongBuildSubset&&index>=10||variantOnly&&dosage===0)return [];return [[site.chrom,site.pos,`public-marker-${index}`,site.ref,site.alt,100,'PASS','.','GT',['0/0','0/1','1/1'][dosage]].join('\t')];});
 // Explicit QC-test derivative: duplicate an actual public call but mark the
 // duplicate non-PASS. This is not asserted to be an upstream quality failure.
 if(addExcluded){const site=sites[0];rows.push([site.chrom,site.pos,'public-call-explicit-QC-duplicate',site.ref,site.alt,100,'LowQual','.','GT',['0/0','0/1','1/1'][reference.dosages[0]]].join('\t'));}
 return '##fileformat=VCFv4.3\n##reference=GRCh37\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\t'+reference.sample+'\n'+rows.join('\n');
}
async function setup(page,layout,assembly='hg19'){
 observeClassifier(page);classifierStep(page,'setup: before real auth/workspace/reference load');
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();
 let work=await(await page.request.post('/api/workspaces',{data:{name:`${layout} public-reference classifier integration`}})).json();
 // Working reference DNA is real provider-rehydrated DNA, not the public sample.
 // The sample's public genotypes enter only through the VCF import below.
 const loaded=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:assembly,chrom:'chr1',start:1000,sequence:'N'.repeat(100),source:'UCSC',tracks:[]}}});expect(loaded.ok(),await loaded.text()).toBeTruthy();work=(await loaded.json()).workspace;
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+user,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(user)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:user,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},{user:user.id,id:work.id,layout});
 const scientific=[],errors=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname.startsWith('/api/optimize/'))scientific.push({path:new URL(request.url()).pathname,input:request.postDataJSON(),bytes:request.postDataBuffer().length});});
 classifierStep(page,'setup: before app navigation');await page.goto('/');classifierStep(page,'setup: app response received');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');classifierStep(page,'setup: actual scene ready');
 return {work,scientific,errors,read:async()=>(await(await page.request.get(`/api/workspaces/${work.id}`)).json())};
}
async function importVCF(page,workspaceId,variantOnly=false,addExcluded=false,wrongBuildSubset=false){
 classifierStep(page,'import: before shared import command');
 await invokeWorkspaceCommand(page,'Import sequence, tracks or project');
 const dialog=page.getByRole('dialog',{name:'Import into BioLens',exact:true});await dialog.getByLabel('Import format').selectOption('vcf');await dialog.getByLabel('Choose import file').setInputFiles({name:wrongBuildSubset?'public-HG00096-ten-GRCh37-calls-intentionally-misdeclared-hg38.vcf':'public-HG00096-GRCh37.vcf',mimeType:'text/plain',buffer:Buffer.from(vcf({variantOnly,addExcluded,wrongBuildSubset}))});
 classifierStep(page,'import: before explicit preview');await expect(dialog.getByRole('button',{name:'Preview import',exact:true})).toBeEnabled();await dialog.getByRole('button',{name:'Preview import',exact:true}).click();
 await expect(dialog.getByRole('button',{name:/^Attach [0-9]+ evidence records?$/})).toBeEnabled();classifierStep(page,'import: preview ready, before explicit attach');const response=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api/workspaces/${workspaceId}/import-tracks`);await dialog.getByRole('button',{name:/^Attach [0-9]+ evidence records?$/}).click();const imported=await response;classifierStep(page,'import: attach response received');if(!imported.ok())expect(imported.ok(),await imported.text()).toBeTruthy();expect(imported.ok()).toBeTruthy();await expect(dialog).toBeHidden();classifierStep(page,'import: dialog hidden after successful attach');
}
async function tool(page){
 classifierStep(page,'tool: before shared command/search focus');
 await invokeWorkspaceCommand(page,'Genetic ancestry classifier');classifierStep(page,'tool: shared command completed');const panel=page.locator('section.optimization').filter({has:page.locator('#solver-input')});
 await expect(panel.getByRole('status').filter({hasText:/23770 declared GRCh37 markers/})).toBeVisible();classifierStep(page,'tool: declared classifier metadata visible');return panel;
}
async function exportResult(page){const button=page.getByRole('button',{name:'Export solution',exact:true});await expect(button).toBeVisible();const [download]=await Promise.all([page.waitForEvent('download'),button.click()]);return JSON.parse(await fs.readFile(await download.path(),'utf8'));}

for(const layout of ['studio','immersive']){
 test(`${layout}: actual public all-sites sample prepares compact input, runs local classifier and retains nonspatial ledger/replay`,async({page})=>{
  const f=await setup(page,layout);await importVCF(page,f.work.id,false,true);let panel=await tool(page);await panel.getByRole('combobox',{name:'Classifier genotype sample',exact:true}).selectOption(reference.sample);
  await expect(panel.getByRole('status',{name:'Classifier genotype preparation',exact:true})).toContainText('23770 allele-aligned markers; 100.0% complete genotype calls.');expect(f.scientific).toEqual([]);
  await panel.getByRole('button',{name:'Use recognized classifier genotypes',exact:true}).click();await expect(panel.getByRole('status',{name:'Classifier run readiness',exact:true})).toContainText('Exact declared model input prepared');
  const raw=await panel.locator('#solver-input').inputValue(),input=JSON.parse(raw);expect(Buffer.byteLength(raw)).toBeLessThan(65536);expect(input.encoding).toBe('ordered-dosages');expect(input.sample).toBe(reference.sample);expect(input.dosages).toEqual(reference.dosages);expect(input.provenance.recordCount).toBe(23770);expect(input.provenance.sourceRecordsSha256).toMatch(/^[a-f0-9]{64}$/);
  const imported=await f.read(),records=[];
  for(const track of imported.state.tracks){
   if(track.vcfDataset){const text=await verifyVcfSourceDataset(track.vcfDataset);expect(text).toBe(vcf({addExcluded:true}));const decoded=parseVcfImport(text,{...track.vcfDataset.options,vcfStorage:'expanded',vcfVariantsOnly:true});records.push(...decoded.variants);}
   else records.push(...track.features.flatMap(feature=>feature.details?.variantRecords||[]));
  }
  const excludedRecords=records.filter(record=>record.filter==='LowQual');expect(records).toHaveLength(23771);expect(excludedRecords).toHaveLength(1);
  const exclusions=[{id:excludedRecords[0].id,reason:'Requires PASS and no known reference mismatch.'}],exclusionsSha256=createHash('sha256').update(JSON.stringify(exclusions)).digest('hex');
  expect(input.provenance).toMatchObject({sampleRecordCount:23771,excludedRecordCount:1,exclusionsSha256,exclusionSummary:[{reason:exclusions[0].reason,count:1}],exclusionSummaryTruncated:false,exclusionPreview:exclusions,exclusionPreviewTruncated:false});
  const {preparation:_preparation,interpretation:_interpretation,...qualityReview}=input.provenance;
  const pending=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname==='/api/optimize/ancestry-classifier');await panel.getByRole('button',{name:'Run optimization',exact:true}).click();const response=await pending;expect(response.ok(),await response.text()).toBeTruthy();const actual=await response.json();expect(actual.classification).toBe(reference.superPopulation);expect(actual.classifierConfidence).toBeCloseTo(.9957118549752025,10);expect(actual.qc.matchedMarkers).toBe(23770);
  expect(actual.qualityReview).toEqual(qualityReview);
  const result=panel.getByRole('region',{name:'Genetic ancestry classifier result',exact:true});await expect(result).toContainText('Reference group: EUR');await expect(result).toContainText('not an ancestry percentage');
  const exported=await exportResult(page);expect(exported.input).toEqual(input);expect(exported.manifest.inputs).toEqual(input);expect(exported.manifest.scope).toBe('scenario');expect(exported.manifest.source).toBeNull();expect(exported.manifest.outputType).toBe('table');expect(f.scientific).toHaveLength(1);expect(f.scientific[0].bytes).toBeLessThan(65536);
  expect(exported.result.qualityReview).toEqual(qualityReview);
  await expect.poll(async()=>(await f.read()).events.filter(e=>e.type==='analysis'&&e.payload.manifest?.id===exported.manifest.id).length).toBe(1);const ledger=await(await page.request.get(`/api/workspaces/${f.work.id}/computation-runs/${exported.manifest.id}`)).json();expect(ledger.input.input).toEqual(input);expect(ledger.output.classification).toBe('EUR');expect(ledger.output.qualityReview).toEqual(qualityReview);
  await page.reload();panel=await tool(page);const historySummary=panel.locator('summary').filter({hasText:/^Durable computation history/});await expect(historySummary).toHaveCount(1);const history=historySummary.locator('..');await expect(history).toHaveJSProperty('tagName','DETAILS');await historySummary.click();await history.getByRole('button',{name:'Inspect recorded output',exact:true}).click();const recovered=await exportResult(page);expect(recovered.manifest.id).toBe(exported.manifest.id);expect(recovered.manifest.source).toBeNull();expect(recovered.input).toEqual(input);expect(recovered.result.qualityReview).toEqual(qualityReview);
  // Make the completed analysis genuinely historical through an explicit visible
  // display-only action; the predecessor then still contains the original run.
  await invokeWorkspaceCommand(page,'Reverse-complement display');await expectWorkspaceSaved(page,layout);await invokeWorkspaceCommand(page,'History & replay');const slider=page.getByRole('slider',{name:'History revision',exact:true}).first();await slider.focus();await slider.press('ArrowLeft');await expect(page.getByRole('region',{name:'Historical playback',exact:true})).toBeVisible();await invokeWorkspaceCommand(page,'Genetic ancestry classifier');await expect(page.getByRole('region',{name:'Genetic ancestry classifier result',exact:true})).toContainText('Reference group: EUR');await expect(page.getByRole('button',{name:'Run optimization',exact:true})).toBeDisabled();
  const final=await f.read();expect(final.state.sequence).toBe(f.work.state.sequence);expect(final.state.annotations).toEqual(f.work.state.annotations);expect(final.events.filter(e=>['edit','annotation','research'].includes(e.type))).toEqual([]);expect(f.scientific).toHaveLength(1);expect(f.errors).toEqual([]);
 });
 test(`${layout}: wrong build and variant-only public calls remain UNKNOWN and submit no classifier job`,async({page})=>{
  // Wrong-build negative deliberately labels ten genuine GRCh37 public calls
  // as hg38. Their coordinates fit both catalogs; this is NOT a real hg38 sample
  // or liftover. Variant-only retains all actual nonzero public calls.
  expect(reference.dosages.filter(v=>v!==0).length/23770).toBeLessThan(.9);
  for(const {assembly,variantOnly,reason} of [{assembly:'hg38',variantOnly:false,reason:'incompatible assembly'},{assembly:'hg19',variantOnly:true,reason:'Insufficient compatible genotype marker coverage'}]){
   const f=await setup(page,layout,assembly);await importVCF(page,f.work.id,variantOnly,false,assembly==='hg38');const panel=await tool(page);await panel.getByRole('combobox',{name:'Classifier genotype sample',exact:true}).selectOption(reference.sample);await expect(panel.getByRole('status',{name:'Classifier genotype preparation',exact:true})).toContainText(reason);await expect(panel.getByRole('button',{name:'Use recognized classifier genotypes',exact:true})).toBeDisabled();await expect(panel.getByRole('button',{name:'Run optimization',exact:true})).toBeDisabled();expect(f.scientific).toEqual([]);expect((await f.read()).state.analyses).toEqual([]);expect(f.errors).toEqual([]);
  }
 });
 test(`${layout}: a newer manual classifier draft supersedes pending real genotype packing`,async({page})=>{
  const f=await setup(page,layout);await importVCF(page,f.work.id);const panel=await tool(page);
  // Compact imports pack and hash inside the real worker before the explicit
  // Use button. Hold only delivery of its actual response, never fabricate it.
  await page.evaluate(()=>{
   const Original=window.Worker,descriptor=Object.getOwnPropertyDescriptor(Original.prototype,'onmessage');
   const gate=window.classifierPackingGate={pending:false,settled:false,armed:true,held:null,request:null,release(){this.armed=false;const held=this.held;this.held=null;if(held){held();this.settled=true;}}};
   window.Worker=class extends Original{constructor(...args){super(...args);const worker=this;let request=null;const post=worker.postMessage.bind(worker);worker.postMessage=(data,...rest)=>{request=data;return post(data,...rest);};Object.defineProperty(worker,'onmessage',{configurable:true,get(){return descriptor.get.call(worker);},set(handler){descriptor.set.call(worker,event=>{if(gate.armed&&request?.operation==='genotypes'&&request.input?.metadata&&event.data.id===request.id){gate.pending=true;gate.request={id:request.id,sample:request.input.sample,sourceHashes:request.input.tracks.filter(t=>t.vcfDataset).map(t=>t.vcfDataset.sourceSha256)};gate.held=()=>handler.call(worker,event);}else handler.call(worker,event);});}});}};
  });
  const sample=panel.getByRole('combobox',{name:'Classifier genotype sample',exact:true}),raw='  {"note":"newer exact owner draft"}\n';
  try{
   await sample.selectOption(reference.sample);await expect.poll(()=>page.evaluate(()=>window.classifierPackingGate.pending)).toBe(true);
   const request=await page.evaluate(()=>window.classifierPackingGate.request);expect(request.sample).toBe(reference.sample);expect(request.id).toBeTruthy();expect(request.sourceHashes).toHaveLength(1);expect(request.sourceHashes[0]).toMatch(/^[a-f0-9]{64}$/);
   await panel.locator('#solver-input').fill(raw);await page.evaluate(()=>window.classifierPackingGate.release());await expect.poll(()=>page.evaluate(()=>window.classifierPackingGate.settled)).toBe(true);await expect(panel.getByRole('button',{name:'Use recognized classifier genotypes',exact:true})).toBeEnabled();await expect(panel.locator('#solver-input')).toHaveValue(raw);await expect(panel.getByRole('button',{name:'Run optimization',exact:true})).toBeDisabled();
   // A second real preparation is superseded by a newer sample choice as well.
   await sample.selectOption('');await page.evaluate(()=>Object.assign(window.classifierPackingGate,{armed:true,pending:false,settled:false,held:null}));await sample.selectOption(reference.sample);await expect.poll(()=>page.evaluate(()=>window.classifierPackingGate.pending)).toBe(true);await sample.selectOption('');await page.evaluate(()=>window.classifierPackingGate.release());await expect.poll(()=>page.evaluate(()=>window.classifierPackingGate.settled)).toBe(true);await expect(sample).toHaveValue('');await expect(panel.getByRole('button',{name:'Use recognized classifier genotypes',exact:true})).toBeDisabled();await expect(panel.locator('#solver-input')).toHaveValue(raw);expect(f.scientific).toEqual([]);expect((await f.read()).state.analyses).toEqual([]);expect(f.errors).toEqual([]);
  }finally{await page.evaluate(()=>window.classifierPackingGate.release());}
 });
}
