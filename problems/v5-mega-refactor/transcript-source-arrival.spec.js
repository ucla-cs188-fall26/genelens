import {test,expect} from '@playwright/test';
import {ownedReferenceLoadingFixture} from '../../e2e/helpers/owned-reference-loading-fixture.js';
import {fulfillEvidenceFixture} from '../../e2e/helpers/evidence-progress-fixture.js';
import {invokeWorkspaceCommand} from '../../e2e/helpers/workspace-command.js';

const a={id:'source-A',name:'SIMULATED original A',start:1020,end:1100,strand:'+',details:{name:'source-TX-A',genome:'hg38',chrom:'chr1',strand:'+',txStart:1020,txEnd:1100,exonStarts:'1020,1060,',exonEnds:'1040,1100,',cdsStart:1030,cdsEnd:1090}};
const b={id:'source-B',name:'SIMULATED added B',start:1010,end:1110,strand:'+',details:{name:'source-TX-B',genome:'hg38',chrom:'chr1',strand:'+',txStart:1010,txEnd:1110,exonStarts:'1010,1105,',exonEnds:'1015,1110,',cdsStart:1010,cdsEnd:1110}};
const v2={...a,name:'SIMULATED replacement v2',start:1030,end:1090,details:{...a.details,txStart:1030,txEnd:1090,exonStarts:'1030,1070,',exonEnds:'1050,1090,',cdsStart:1030,cdsEnd:1090}};
const expectedA=[[1020,1030],[1030,1040],[1060,1090],[1090,1100]].map(([start,end])=>({x:((start+end)/2-1060)/120*22,width:(end-start)/120*22}));

for(const layout of ['studio','immersive'])for(const replacement of ['same-v1','definite-v2'])test(`${layout}: ${replacement} decoded retry retains only qualified transcript visuals`,async({page},testInfo)=>{
 const f=await ownedReferenceLoadingFixture(page,layout);let requested=0,delivered=0,release;const held=new Promise(resolve=>release=resolve);
 await page.route('**/api/genome/hg38/tracks*',route=>route.fulfill({json:[{id:'ncbiRefSeqCurated',sourceTrack:'ncbiRefSeqCurated',assembly:'hg38',source:'UCSC',label:'SIMULATED source handover',compatibility:{state:'available',renderer:'gene'}}]}));
 await page.route('**/api/track?*',async route=>{const index=++requested;if(index>1)await held;
  const features=index===1?[a]:replacement==='same-v1'?[a,b]:[v2],version=index===1||replacement==='same-v1'?'controlled-v1':'controlled-v2';
  await fulfillEvidenceFixture(route,{id:'ncbiRefSeqCurated',sourceTrack:'ncbiRefSeqCurated',catalogId:'ncbiRefSeqCurated',kind:'genes',source:'UCSC',assembly:'hg38',chrom:'chr1',features,status:'ready',sourceVersion:version,versionStatus:'verified',completeness:{complete:true,returned:features.length},fetchedAt:'2026-11-01T00:00:00Z'});delivered++;
 });
 const receipt={layout,replacement,scope:'Real native workspace, native Retry and actual strict provider decoder. SIMULATED external annotation; no currentness/source mutation. CPU scene observations, not GPU frame timing.'};
 try{
  await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');const originalCanvas=await canvas.elementHandle();
  const originalCaption=page.locator('button.transcript-name-label').filter({hasText:a.name});await expect(originalCaption).toBeVisible();await expect(page.locator('main.main')).toHaveAttribute('data-transcript-preparation','ready');await expect.poll(()=>delivered).toBeGreaterThan(0);
  const baseline=await f.read();
  await invokeWorkspaceCommand(page,'Open workspace controls');const collection=page.locator('[data-ordinary-surface="collection"]:visible');await expect(collection).toBeVisible();const summary=collection.locator('summary').filter({hasText:/^Evidence sources and coverage/});await summary.scrollIntoViewIfNeeded();if(await summary.evaluate(node=>!node.parentElement.open))await summary.click();
  const retry=collection.getByRole('button',{name:'Retry enabled evidence',exact:true});await expect(retry).toBeEnabled();
  await canvas.evaluate((node,expected)=>{
   const own=(v,k)=>v&&typeof v==='object'?Object.getOwnPropertyDescriptor(v,k)?.value:undefined;let fiber=own(node,Object.getOwnPropertyNames(node).find(k=>k.startsWith('__reactFiber$'))),scene;
   for(let depth=0;fiber&&depth<80;depth++,fiber=own(fiber,'return'))for(let hook=own(fiber,'memoizedState'),i=0;hook&&i<256;i++,hook=own(hook,'next')){const value=own(own(hook,'memoizedState'),'current');if(own(value,'gl')?.domElement===node&&own(value,'scene')?.isScene)scene=own(value,'scene');}
   const sample=()=>{const parts=[];scene?.traverse(object=>{let visible=true;for(let p=object;p;p=p.parent)if(!p.visible)visible=false;if(!visible||!object.isInstancedMesh||object.geometry?.type!=='BoxGeometry'||object.userData?.genomicTarget!=='evidence'||!['66dfb1','bdddd4'].includes(object.material?.color?.getHexString?.()))return;for(let i=0;i<object.count;i++){const offset=i*16;parts.push({x:object.instanceMatrix.array[offset+12],width:Math.abs(object.instanceMatrix.array[offset]),uuid:object.uuid});}});const caption=[...document.querySelectorAll('button.transcript-name-label')].find(node=>node.textContent==='SIMULATED original A'),r=caption?.getBoundingClientRect();return {time:performance.now(),sceneFound:!!scene,originalParts:expected.filter(e=>parts.some(p=>Math.abs(p.x-e.x)<1e-4&&Math.abs(p.width-e.width)<1e-4)).length,parts,captionVisible:!!r&&r.width>0&&r.height>0&&getComputedStyle(caption).visibility!=='hidden'&&getComputedStyle(caption).display!=='none',source:document.querySelector('main.main')?.dataset.transcriptSource,preparation:document.querySelector('main.main')?.dataset.transcriptPreparation};};
   window.__handoverSnapshot=sample;window.__handoverRows=[];window.__handoverStop=false;window.__handoverCapped=false;
  },expectedA);
  const initial=await page.evaluate(()=>window.__handoverSnapshot());expect(initial.sceneFound).toBe(true);expect(initial.originalParts).toBe(4);expect(initial.captionVisible).toBe(true);
  await page.evaluate(()=>{const frame=()=>{window.__handoverRows.push(window.__handoverSnapshot());if(window.__handoverRows.length>=1800){window.__handoverCapped=true;return;}if(!window.__handoverStop)requestAnimationFrame(frame);};requestAnimationFrame(frame);});
  await retry.click();await expect.poll(()=>requested).toBeGreaterThan(1);expect(delivered).toBe(1);await expect(originalCaption).toBeVisible();release();await expect.poll(()=>delivered).toBeGreaterThan(1);
  const nextCaption=page.locator('button.transcript-name-label').filter({hasText:replacement==='same-v1'?b.name:v2.name});await expect(nextCaption).toBeVisible();await expect(page.locator('main.main')).toHaveAttribute('data-transcript-preparation','ready');
  await page.evaluate(()=>new Promise(resolve=>{let remaining=12;const done=()=>{if(--remaining)requestAnimationFrame(done);else resolve();};requestAnimationFrame(done);}));
  const observations=await page.evaluate(()=>{window.__handoverStop=true;return {rows:window.__handoverRows,capped:window.__handoverCapped};});receipt.observations=observations;expect(observations.capped).toBe(false);expect(observations.rows.length).toBeGreaterThan(12);expect(observations.rows.every(row=>row.sceneFound)).toBe(true);
  if(replacement==='same-v1'){expect(observations.rows.every(row=>row.originalParts===4&&row.captionVisible)).toBe(true);await expect(originalCaption).toBeVisible();}
  else{await expect(originalCaption).toHaveCount(0);const final=await page.evaluate(()=>window.__handoverSnapshot());expect(final.originalParts).toBe(0);expect(final.captionVisible).toBe(false);}
  expect(await canvas.evaluate((node,original)=>node===original&&node.isConnected,originalCanvas)).toBe(true);const final=await f.read();for(const key of ['sequence','reference','sequenceRevision','annotations','tracks','analyses','researchRuns'])expect(final.state[key]).toEqual(baseline.state[key]);expect(final.events.slice(baseline.events.length).every(event=>event.type==='view')).toBe(true);expect(f.errors).toEqual([]);expect(f.unintended).toEqual([]);expect(f.nativeReads.every(Boolean)).toBe(true);
  await page.screenshot({path:testInfo.outputPath(`transcript-${replacement}-${layout}.png`)});await originalCanvas.dispose();
 }finally{release();await testInfo.attach('decoded-source-handover',{body:JSON.stringify({...receipt,requested,delivered,errors:f.errors,unintended:f.unintended}),contentType:'application/json'});}
});
