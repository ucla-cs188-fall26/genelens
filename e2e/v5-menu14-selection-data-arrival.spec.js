import {test,expect} from '@playwright/test';
import {ownedReferenceLoadingFixture} from './helpers/owned-reference-loading-fixture.js';
import {fulfillEvidenceFixture} from './helpers/evidence-progress-fixture.js';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import {dragVisibleSequenceRange,refreshVisibleSequenceContact,inspectSequencePoint} from './helpers/visible-sequence-contact.js';

// Native original workspace/server/gesture. Only the external provider response
// is controlled SIMULATED data, delivered through original HTTP/strict decoder.
// No live UCSC biology, DOM/React state injection or new source registrar.
for(const layout of ['studio','immersive'])test(`${layout}: held original DNA range survives genuine optional-track HTTP publication`,async({page},testInfo)=>{
 const f=await ownedReferenceLoadingFixture(page,layout);let releaseGenes,requested=0,delivered=0,buttonHeld=false,arrivalWhileHeld=false,postsOverflow=false;
 const gate=new Promise(resolve=>releaseGenes=resolve),posts=[],receipt={layout,scope:'Controlled SIMULATED provider HTTP -> original production decoder/publication while actual range pointer is held.'};
 // Real supported VIEW setup:72bases uses original readable flat half-bonds
 // (semanticDetail labels), avoiding a twisted120base fixture whose initial
 // endpoint does not satisfy the unchanged independent capture-plane guard.
 const initial=await f.read(),viewed=await page.request.post(`/api/workspaces/${f.work.id}/events`,{data:{id:crypto.randomUUID(),revision:initial.revision,type:'view',payload:{...initial.state.view,span:72}}});expect(viewed.ok(),await viewed.text()).toBe(true);receipt.fixtureViewSpan=72;
 await page.addInitScript(()=>{localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));const state=globalThis.__menu14PointerObservation={id:null,downs:0,ups:0,cancels:0,lastButtons:0};for(const type of ['pointerdown','pointerup','pointercancel'])document.addEventListener(type,event=>{if(event.target?.tagName!=='CANVAS')return;state.id=event.pointerId;state.lastButtons=event.buttons;if(type==='pointerdown')state.downs++;else if(type==='pointerup')state.ups++;else state.cancels++;},true);});
 // Override only the original provider catalog, leaving real native workspace,
 // source headers/auth/events and original sequence fixture route untouched.
 await page.route('**/api/genome/hg38/tracks*',route=>route.fulfill({json:[{id:'ncbiRefSeqCurated',sourceTrack:'ncbiRefSeqCurated',assembly:'hg38',source:'UCSC',label:'SIMULATED MENU14 transcript source',compatibility:{state:'available',renderer:'gene'}}]}));
 await page.route('**/api/track?*',async route=>{
  requested++;await gate;
  const data={id:'ncbiRefSeqCurated',sourceTrack:'ncbiRefSeqCurated',catalogId:'ncbiRefSeqCurated',kind:'genes',source:'UCSC',assembly:'hg38',chrom:'chr1',features:[{id:'menu14-arrival-gene',name:'MENU14 arriving gene',start:1020,end:1100,strand:'+',details:{name:'menu14-arrival-transcript',genome:'hg38',chrom:'chr1',strand:'+',txStart:1020,txEnd:1100,exonStarts:'1020,1060,',exonEnds:'1040,1100,',cdsStart:1020,cdsEnd:1100}}],status:'ready',sourceVersion:'controlled-reference-v1',versionStatus:'verified',completeness:{complete:true,returned:1},fetchedAt:'2026-10-31T00:00:00Z'};
  await fulfillEvidenceFixture(route,data);delivered++;
 });
 page.on('request',request=>{if(request.method()!=='POST'||new URL(request.url()).pathname!==`/api/workspaces/${f.work.id}/events`)return;const body=request.postDataJSON();if(posts.length<32)posts.push({type:body.type});else postsOverflow=true;});
 const selectionCount=async()=>(await f.read()).events.filter(event=>event.type==='selection').length;
 try{
  await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect.poll(()=>requested).toBeGreaterThan(0);expect(delivered).toBe(0);
  await invokeWorkspaceCommand(page,'Select DNA in 3D');await invokeWorkspaceCommand(page,'Open workspace controls');const collection=page.locator('[data-ordinary-surface="collection"]:visible');await expect(collection).toBeVisible();const evidenceSummary=collection.locator('summary').filter({hasText:/^Evidence sources and coverage/});await evidenceSummary.scrollIntoViewIfNeeded();if(await evidenceSummary.evaluate(node=>!node.parentElement.open))await evidenceSummary.click();const sourceStatus=collection.locator('summary').filter({hasText:/SIMULATED MENU14 transcript source|ncbiRefSeqCurated/}).last();await expect(sourceStatus).toBeVisible();await sourceStatus.scrollIntoViewIfNeeded();await expect(sourceStatus).not.toContainText(/\bready\b|\bcomplete\b/);const baseline=await f.read(),count=await selectionCount(),originalCanvas=await canvas.elementHandle(),pose=await inspectSequencePoint(canvas,[0,0,0]);
  const arrived=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/track'&&response.ok());
  const drag=await dragVisibleSequenceRange(page,f.read,{whileHeld:async held=>{
   buttonHeld=true;expect(await selectionCount()).toBe(count);expect(delivered).toBe(0);
   const pointerBefore=await canvas.evaluate(node=>{const p=globalThis.__menu14PointerObservation;return {...p,captured:p.id!==null&&node.hasPointerCapture(p.id)};});expect(pointerBefore.downs).toBeGreaterThan(0);expect(pointerBefore.ups).toBe(0);expect(pointerBefore.cancels).toBe(0);expect(pointerBefore.captured).toBe(true);
   releaseGenes();const response=await arrived;await response.finished();await expect.poll(()=>delivered).toBeGreaterThan(0);
   // The original visible evidence row must publish ready/completed status
   // BEFORE mouse-up. No disclosure/control is touched during pointer capture.
   await expect(sourceStatus).toBeVisible();await expect(sourceStatus).toContainText(/\bready\b|\bcomplete\b/);
   const pointerAfter=await canvas.evaluate(node=>{const p=globalThis.__menu14PointerObservation;return {...p,captured:p.id!==null&&node.hasPointerCapture(p.id)};});expect(pointerAfter.id).toBe(pointerBefore.id);expect(pointerAfter.ups).toBe(0);expect(pointerAfter.cancels).toBe(0);expect(pointerAfter.captured).toBe(true);expect(await selectionCount()).toBe(count);
   const current=await f.read();for(const key of ['sequence','reference','sequenceRevision','annotations','tracks'])expect(current.state[key]).toEqual(baseline.state[key]);expect(current.state.view).toEqual(baseline.state.view);const afterPose=await inspectSequencePoint(canvas,[0,0,0]);for(const key of ['position','quaternion','target'])expect(afterPose[key]).toEqual(pose[key]);
   const refreshed=await refreshVisibleSequenceContact(page,current.state,held.first);receipt.originalDNAProbe={beforeInstance:held.first.expectedInstanceId,afterInstance:refreshed.expectedInstanceId};receipt.pointerBefore=pointerBefore;receipt.pointerAfter=pointerAfter;receipt.sourceStatusBeforeRelease=await sourceStatus.textContent();arrivalWhileHeld=true;
  }});buttonHeld=false;
  await expect.poll(async()=>{const s=(await f.read()).state.selection;return [s.start,s.end];}).toEqual(drag.expectedRange);await expect.poll(selectionCount).toBe(count+1);expect(arrivalWhileHeld).toBe(true);
  const final=await f.read();for(const key of ['sequence','reference','sequenceRevision','annotations','tracks'])expect(final.state[key]).toEqual(baseline.state[key]);expect(final.events.filter(event=>['edit','annotation','batch','analysis'].includes(event.type))).toHaveLength(0);expect(postsOverflow).toBe(false);expect(posts.filter(row=>row.type==='selection')).toHaveLength(1);expect(posts.every(row=>['selection','view'].includes(row.type))).toBe(true);expect(await canvas.evaluate((node,prior)=>node===prior&&node.isConnected,originalCanvas)).toBe(true);expect(f.errors).toEqual([]);expect(f.unintended).toEqual([]);expect(f.nativeReads.length).toBeGreaterThan(0);expect(f.nativeReads.every(Boolean)).toBe(true);
  receipt.expectedRange=drag.expectedRange;receipt.selection=final.state.selection;await testInfo.attach('menu14-selection-arrival-final',{body:await page.screenshot({path:testInfo.outputPath('menu14-selection-arrival.png')}),contentType:'image/png'});await originalCanvas.dispose();
 }finally{releaseGenes();if(buttonHeld)await page.mouse.up();await testInfo.attach('menu14-selection-arrival-receipt',{body:JSON.stringify({...receipt,requested,delivered,arrivalWhileHeld,posts,postsOverflow,errors:f.errors,unintendedCount:f.unintended.length}),contentType:'application/json'});}
});
