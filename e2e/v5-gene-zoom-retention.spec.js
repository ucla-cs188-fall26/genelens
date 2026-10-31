import {test,expect} from '@playwright/test';
import {ownedReferenceLoadingFixture} from './helpers/owned-reference-loading-fixture.js';
import {fulfillEvidenceFixture} from './helpers/evidence-progress-fixture.js';
import {chooseNavigationInput} from './helpers/navigation-input-profile.js';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';
import {sendChromosomeOverviewJSON} from '../server/workspace-json-publication.js';
import {serializedWorkspaceResponse} from '../tests/helpers/serialized-workspace-response.js';

for(const layout of ['studio','immersive'])test(`${layout}: real wheel zoom reuses loaded same-source chromosome genes across narrow and wide views`,async({page},testInfo)=>{
 const f=await ownedReferenceLoadingFixture(page,layout),original=await f.read();
 const viewed=await page.request.post(`/api/workspaces/${f.work.id}/events`,{data:{id:crypto.randomUUID(),revision:original.revision,type:'view',payload:{...original.state.view,center:1000000,span:2000000,sceneLevel:'chromosome',dockOpen:false,camera:null}}});expect(viewed.ok(),await viewed.text()).toBe(true);
 const gene={id:'SIMULATED-retained-gene',name:'SIMULATED retained gene',start:950000,end:1050000,strand:'+',details:{name:'SIMULATED-retained-transcript',genome:'hg38',chrom:'chr1',strand:'+',txStart:950000,txEnd:1050000,exonStarts:'950000,1030000,',exonEnds:'970000,1050000,',cdsStart:950000,cdsEnd:1050000}};
 const overviewReads=[],trackReads=[],posts=[],zoomSamples=[];let overflow=false,otherRequested=0,releaseOther;const otherGate=new Promise(resolve=>releaseOther=resolve);
 const keep=(rows,value,limit)=>{if(rows.length<limit)rows.push(value);else overflow=true;};
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{actor:f.user.id,id:f.work.id,layout});
 await page.route('**/api/genome/hg38/tracks*',route=>route.fulfill({json:[{id:'ncbiRefSeqCurated',sourceTrack:'ncbiRefSeqCurated',kind:'genes',type:'genePred',assembly:'hg38',source:'UCSC',label:'SIMULATED complete gene source',compatibility:{state:'available',renderer:'gene'}}]}));
 await page.route('**/api/genome/hg38/chromosome-overview*',async route=>{
  const chrom=new URL(route.request().url()).searchParams.get('chrom');keep(overviewReads,{chrom},16);if(chrom==='chr2'){otherRequested++;await otherGate;}
  const response=serializedWorkspaceResponse({});sendChromosomeOverviewJSON(response,{genome:'hg38',chrom,size:2000000,track:{id:'ncbiRefSeqCurated',label:'SIMULATED retained full-chromosome genes'},genes:chrom==='chr1'?[gene]:[],bins:[],geneCount:chrom==='chr1'?1:0,truncated:false,sourceVersion:'SIMULATED-v1',versionStatus:'consistent',warnings:[]});
  await route.fulfill({headers:Object.fromEntries(response.headers),body:response.wireBody});
 });
 await page.route('**/api/track?*',async route=>{
  const q=new URL(route.request().url()).searchParams,start=Number(q.get('start')),end=Number(q.get('end')),chrom=q.get('chrom');keep(trackReads,{chrom,start,end},128);if(chrom==='chr2'){otherRequested++;await otherGate;}
  await fulfillEvidenceFixture(route,{id:'ncbiRefSeqCurated',sourceTrack:'ncbiRefSeqCurated',kind:'genes',type:'genePred',assembly:'hg38',source:'UCSC',sourceVersion:'SIMULATED-v1',features:chrom==='chr1'&&gene.start<end&&gene.end>start?[gene]:[]});
 });
 page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname===`/api/workspaces/${f.work.id}/events`)keep(posts,request.postDataJSON(),32);});
 let originalCanvas;
 try{
  await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');originalCanvas=await canvas.elementHandle();
  const label=page.locator('.scene').getByRole('button',{name:gene.name,exact:true});await expect(label).toBeVisible();expect(overviewReads).toHaveLength(1);await chooseNavigationInput(page,'mouse');await expectWorkspaceSaved(page,layout);
  async function inspectLoadedSource(){
   await invokeWorkspaceCommand(page,'Open workspace controls');const collection=page.locator('[data-ordinary-surface=\"collection\"]:visible');await expect(collection).toBeVisible();const evidence=collection.locator('summary').filter({hasText:/^Evidence sources and coverage/});if(await evidence.evaluate(node=>!node.parentElement.open))await evidence.click();const summary=collection.locator('summary').filter({hasText:/SIMULATED complete gene source|ncbiRefSeqCurated/}).last();await expect(summary).toContainText(/\bready\b|\bcomplete\b/);if(await summary.evaluate(node=>!node.parentElement.open))await summary.click();const disclosure=summary.locator('..').locator('summary').filter({hasText:/^Original source record inspector/});if(await disclosure.evaluate(node=>!node.parentElement.open))await disclosure.click();const rows=JSON.parse(await disclosure.locator('..').locator('pre').innerText());expect(rows).toHaveLength(1);expect(rows[0].id).toBe(gene.id);expect(rows[0].anchor).toMatchObject({assembly:'hg38',contig:'chr1',start0:gene.start,end0:gene.end,coordinateDomain:'reference'});await collection.getByRole('button',{name:'Close workspace controls',exact:true}).click();return rows;
  }
  // Wide chromosome mode deliberately presents overview tracks instead of the
  // raw source inspector. Enter the original narrow view before inspecting it.
  await wheelUntil(-1200,span=>span<100000);
  const loadedBefore=await inspectLoadedSource(),beforeTracks=trackReads.length;
  const before=await f.read();await testInfo.attach('loaded-gene-before-wheel',{body:await page.screenshot({path:testInfo.outputPath('loaded-gene-before-wheel.png')}),contentType:'image/png'});
  async function wheelUntil(delta,predicate){
   for(let step=0;step<12;step++){
    const work=await f.read(),span=work.state.view.span;if(predicate(span))return;
    const box=await canvas.boundingBox();expect(box).toBeTruthy();const point={x:box.x+box.width*.5,y:box.y+box.height*.65};expect(await canvas.evaluate((node,p)=>node.ownerDocument.elementFromPoint(p.x,p.y)===node,point)).toBe(true);
    await page.mouse.move(point.x,point.y);await page.mouse.wheel(0,delta);await expect.poll(async()=>(await f.read()).state.view.span).not.toBe(span);const current=await f.read();expect(current.state.genome).toBe('hg38');expect(current.state.chrom).toBe('chr1');expect(current.state.view.center).toBeGreaterThan(gene.start);expect(current.state.view.center).toBeLessThan(gene.end);zoomSamples.push(current.state.view);
   }
   expect(predicate((await f.read()).state.view.span)).toBe(true);
  }
  await wheelUntil(-1200,span=>span<40000);const loadedNarrow=await inspectLoadedSource();expect(overviewReads).toHaveLength(1);expect(trackReads.slice(beforeTracks).filter(read=>read.chrom==='chr1'&&read.start<gene.end&&read.end>gene.start)).toHaveLength(0);await wheelUntil(1200,span=>span>100000);await expectWorkspaceSaved(page,layout);
  // Return through the original visible preset only after both real wheel
  // crossings, so the same full-chromosome gene label can be inspected again.
  await page.locator('.view-footer:visible').getByRole('button',{name:'Chromosome',exact:true}).click();await expect(label).toBeVisible();await expectWorkspaceSaved(page,layout);
  const final=await f.read();await testInfo.attach('loaded-gene-after-wheel',{body:await page.screenshot({path:testInfo.outputPath('loaded-gene-after-wheel.png')}),contentType:'image/png'});await testInfo.attach('gene-zoom-retention-receipt',{body:JSON.stringify({layout,scope:'Actual native workspace/server and wheel commands; external gene/reference responses explicitly SIMULATED, original overview census and progressive decoder.',overviewReads,trackReads,zoomSamples,posts,loadedBefore,loadedNarrow,errors:f.errors,unintended:f.unintended,overflow}),contentType:'application/json'});
  expect(overviewReads).toEqual([{chrom:'chr1'}]);expect(zoomSamples.some(view=>view.span<100000)).toBe(true);expect(zoomSamples.some(view=>view.span>100000)).toBe(true);for(const key of ['sequence','reference','sequenceRevision','annotations','tracks','analyses','researchRuns'])expect(final.state[key]).toEqual(before.state[key]);expect(posts.every(event=>event.type==='view')).toBe(true);
  const search=page.getByRole('combobox',{name:'Search genome',exact:true});await search.fill('chr2:1-2000000');await search.press('Enter');const coordinateOption=page.getByRole('listbox').getByRole('option');await expect(coordinateOption).toHaveCount(1);await coordinateOption.click();await expect.poll(()=>otherRequested).toBeGreaterThan(0);await expect(page.locator('[data-current-location]')).toHaveAttribute('title',/chr2:1/);await expect(label).toHaveCount(0);releaseOther();await expectWorkspaceSaved(page,layout);await expect(label).toHaveCount(0);const other=await f.read();expect(other.state.browseLocation.chrom).toBe('chr2');for(const key of ['sequence','reference','sequenceRevision','annotations','tracks','analyses','researchRuns'])expect(other.state[key]).toEqual(before.state[key]);expect(posts.filter(event=>event.type==='browse')).toHaveLength(1);expect(posts.every(event=>['view','browse'].includes(event.type))).toBe(true);await testInfo.attach('different-chromosome-does-not-reuse-gene',{body:await page.screenshot({path:testInfo.outputPath('different-chromosome-does-not-reuse-gene.png')}),contentType:'image/png'});
  await testInfo.attach('different-chromosome-retention-receipt',{body:JSON.stringify({layout,otherRequested,overviewReads,trackReads,currentBrowse:other.state.browseLocation,oldGeneLabels:await label.count(),posts,errors:f.errors,unintended:f.unintended,overflow}),contentType:'application/json'});
  expect(await canvas.evaluate((node,prior)=>node===prior&&node.isConnected,originalCanvas)).toBe(true);expect(f.nativeReads.length).toBeGreaterThan(0);expect(f.nativeReads.every(Boolean)).toBe(true);expect(f.errors).toEqual([]);expect(f.unintended).toEqual([]);expect(overflow).toBe(false);
 }finally{releaseOther();await originalCanvas?.dispose();}
});
