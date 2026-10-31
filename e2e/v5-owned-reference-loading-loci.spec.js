import {test,expect} from '@playwright/test';
import {ownedReferenceLoadingFixture} from './helpers/owned-reference-loading-fixture.js';
import {withSceneControl} from './helpers/scene-controls.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';

function installReferenceWorkerObservation(){
 const Original=window.Worker,rows=[];window.__ownedReferenceWorkerRows=rows;
 window.Worker=class extends Original{constructor(...args){super(...args);const post=this.postMessage.bind(this);this.postMessage=(data,...rest)=>{
  const state=data?.input?.state;
  if(state?.chrom==='chr2'&&typeof state.sequence==='string'&&rows.length<512)rows.push({chrom:state.chrom,start:state.start,length:state.sequence.length,kind:data.type??'legacy'});
  return post(data,...rest);
 };}};
}
const samples=canvas=>canvas.evaluate(node=>{const detail={point:[0,0,0],inspectSequenceSamples:true};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));return detail.snapshot?.sequenceSamples;});
async function localBrowse(page,f,start,end){
 const input=page.getByRole('combobox',{name:'Search genome',exact:true});await input.fill(`chr2:${start+1}-${end}`);await input.press('Enter');
 const option=page.getByRole('listbox').getByRole('option');await expect(option).toHaveCount(1);await expect(option).toContainText('Local coordinate preview');await option.click();
 await expect.poll(async()=>{const location=(await f.read()).state.browseLocation;return [location?.chrom,location?.start,location?.end];}).toEqual(['chr2',start,end]);
}
function intact(final,baseline){
 for(const key of ['genome','chrom','start','sequence','reference','sequenceRevision','source','tracks','annotations'])expect(final.state[key],key).toEqual(baseline.state[key]);
 expect(final.events.filter(event=>['load','edit','annotation','analysis'].includes(event.type))).toEqual(baseline.events.filter(event=>['load','edit','annotation','analysis'].includes(event.type)));
}
for(const layout of ['studio','immersive'])test(`${layout}: owned reference traverses ten uncached loci and reuses contained100kb with real Dock and Worker consumers`,async({page},testInfo)=>{
 await page.addInitScript(installReferenceWorkerObservation);const f=await ownedReferenceLoadingFixture(page,layout),loci=[];
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');const originalCanvas=await canvas.elementHandle();
 const preview=page.getByRole('textbox',{name:'Visible reference DNA',exact:true});
 try{
  await localBrowse(page,f,100000,200000);await withSceneControl(page,'Sequence overview');
  await expect.poll(async()=>(await f.read()).state.view.span).toBe(100000);await expect(page.locator('.scene')).toHaveAttribute('data-reference-source','owned');await expect(preview).toHaveValue('C'.repeat(200));
  await expect(page.locator('.scene-live .spin')).toHaveCount(0);
  const visibleBefore=f.requests.filter(row=>row.purpose==='visible-sequence').length;
  await withSceneControl(page,'Bases');await expect.poll(async()=>(await f.read()).state.view.span).toBe(72);await expect.poll(async()=>(await samples(canvas))?.samples?.length??0).toBeGreaterThan(0);
  expect(f.requests.filter(row=>row.purpose==='visible-sequence')).toHaveLength(visibleBefore,'contained view must issue zero new visible-DNA GETs');
  await expect(preview).toHaveValue('C'.repeat(72));
  await expect.poll(()=>page.evaluate(()=>window.__ownedReferenceWorkerRows.some(row=>row.chrom==='chr2'&&row.length>=100000))).toBe(true);
  loci.push({start:100000,end:200000,visibleRequests:visibleBefore,containedVisibleRequests:0});
  // Real search/browse/view API commits, not injected P roots or governor edits.
  // Each next interval is disjoint from the preceding100kb and settled prefetch.
  for(let index=1;index<=10;index++){
   const start=100000+index*150000,end=start+100000,before=f.requests.filter(row=>row.purpose==='visible-sequence').length;
   await localBrowse(page,f,start,end);await withSceneControl(page,'Sequence overview');
   await expect.poll(async()=>(await f.read()).state.view.span).toBe(100000);await expect(page.locator('.scene')).toHaveAttribute('data-reference-source','owned');
   await expect(preview).toHaveValue('C'.repeat(200));await expect(page.locator('.scene-live .spin')).toHaveCount(0);
   await expect.poll(()=>f.requests.filter(row=>row.purpose==='visible-sequence').length).toBeGreaterThan(before);
   await expectWorkspaceSaved(page,layout);expect(await canvas.evaluate((node,old)=>node===old,originalCanvas)).toBe(true);intact(await f.read(),f.baseline);
   loci.push({start,end,visibleRequests:f.requests.filter(row=>row.purpose==='visible-sequence').length});
  }
  await withSceneControl(page,'Bases');await expect.poll(async()=>(await samples(canvas))?.samples?.length??0).toBeGreaterThan(0);await expect(preview).toHaveValue('C'.repeat(72));
  expect(f.requests.every(row=>row.tracks==='false'&&row.end>row.start&&row.end-row.start<=100000)).toBe(true);expect(f.nativeReads.some(Boolean)).toBe(true);expect(f.errors).toEqual([]);expect(f.unintended).toEqual([]);intact(await f.read(),f.baseline);
  await page.screenshot({path:testInfo.outputPath('owned-reference-ten-loci.png')});
 }finally{await testInfo.attach('owned-reference-loading-scope',{body:JSON.stringify({layout,loci,requests:f.requests,workerRows:await page.evaluate(()=>window.__ownedReferenceWorkerRows),errors:f.errors,unintended:f.unintended,scope:'Real original workspace HTTP and native App/Canvas; external UCSC-shaped C DNA is SIMULATED. Worker observation is read-only; no fake worker/protocol/source registration. Functional100kb containment and locus progress, not native timing/heap/GPU or server20-job fairness.'}),contentType:'application/json'});}
});
