import {test,expect} from '@playwright/test';
import {ownedReferenceLoadingFixture} from '../../e2e/helpers/owned-reference-loading-fixture.js';
import {fulfillEvidenceFixture} from '../../e2e/helpers/evidence-progress-fixture.js';

// Real native workspace/read/ACK and provider decoder. Custom-load strips track DTOs,
// so use the supported reference provider path rather than inventing a track grant. External annotation is
// explicitly SIMULATED; this is rendering/availability evidence, not live biology.
for(const layout of ['studio','immersive'])test(`${layout}: transcript name alone labels retained inspectable exon geometry`,async({page},testInfo)=>{
 const f=await ownedReferenceLoadingFixture(page,layout);let delivered=0;
 await page.route('**/api/genome/hg38/tracks*',route=>route.fulfill({json:[{id:'ncbiRefSeqCurated',sourceTrack:'ncbiRefSeqCurated',assembly:'hg38',source:'UCSC',label:'SIMULATED exon reference',compatibility:{state:'available',renderer:'gene'}}]}));
 await page.route('**/api/track?*',async route=>{
  await fulfillEvidenceFixture(route,{id:'ncbiRefSeqCurated',sourceTrack:'ncbiRefSeqCurated',catalogId:'ncbiRefSeqCurated',kind:'genes',source:'UCSC',assembly:'hg38',chrom:'chr1',features:[{id:'reference-exon-probe',name:'SIMULATED exon reference',start:1020,end:1100,strand:'+',details:{name:'SIMULATED-TX',genome:'hg38',chrom:'chr1',strand:'+',txStart:1020,txEnd:1100,exonStarts:'1020,1060,',exonEnds:'1040,1100,',cdsStart:1030,cdsEnd:1090}}],status:'ready',sourceVersion:'controlled-reference-v1',versionStatus:'verified',completeness:{complete:true,returned:1},fetchedAt:'2026-10-31T00:00:00Z'});delivered++;
 });
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);
 const main=page.locator('main.main'),canvas=page.locator('.scene canvas').first();
 await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect.poll(()=>delivered).toBeGreaterThan(0);
 await expect(main).toHaveAttribute('data-transcript-source','owned');
 await expect(main).toHaveAttribute('data-transcript-preparation','ready');
 const inspect=()=>canvas.evaluate(node=>{
  const own=(v,k)=>v&&typeof v==='object'?Object.getOwnPropertyDescriptor(v,k)?.value:undefined;
  let fiber=own(node,Object.getOwnPropertyNames(node).find(k=>k.startsWith('__reactFiber$'))),scene;
  for(let depth=0;fiber&&depth<80;depth++,fiber=own(fiber,'return'))for(let hook=own(fiber,'memoizedState'),i=0;hook&&i<256;i++,hook=own(hook,'next')){const current=own(own(hook,'memoizedState'),'current');if(own(current,'gl')?.domElement===node&&own(current,'scene')?.isScene)scene=own(current,'scene');}
  const boxes=[];scene?.traverse(object=>{if(!object.isInstancedMesh||object.geometry?.type!=='BoxGeometry'||object.userData?.genomicTarget!=='evidence')return;let visible=true;for(let p=object;p;p=p.parent)if(!p.visible)visible=false;boxes.push({visible,count:object.count,color:object.material?.color?.getHexString?.()});});
  return {sceneFound:!!scene,boxes};
 });
 await expect.poll(async()=>{const s=await inspect();return s.boxes.filter(b=>b.visible&&['66dfb1','bdddd4'].includes(b.color)).reduce((n,b)=>n+b.count,0);}).toBe(4);
 const caption=page.getByRole('button',{name:'SIMULATED exon reference',exact:true});
 await expect(caption).toBeVisible();
 await expect(page.locator('[data-transcript-part-label]')).toHaveCount(0);
 const originalCanvas=await canvas.elementHandle();
 // Read-only frame observation of actual Three objects during native cached zoom.
 // This does not claim a provider request is pending or measure GPU presentation.
 const spanBefore=await page.locator('.zoom-level').first().textContent();
 await page.evaluate(()=>{window.__transcriptFrames=[];window.__transcriptFramesDone=false;
  const canvas=document.querySelector('.scene canvas'),own=(v,k)=>v&&typeof v==='object'?Object.getOwnPropertyDescriptor(v,k)?.value:undefined;
  let fiber=own(canvas,Object.getOwnPropertyNames(canvas).find(k=>k.startsWith('__reactFiber$'))),scene;
  for(let d=0;fiber&&d<80;d++,fiber=own(fiber,'return'))for(let h=own(fiber,'memoizedState'),n=0;h&&n<256;n++,h=own(h,'next')){const value=own(own(h,'memoizedState'),'current');if(own(value,'gl')?.domElement===canvas&&own(value,'scene')?.isScene)scene=own(value,'scene');}
  const frame=()=>{let boxes=0,lines=0,allBoxes=0;const boxAncestors=[];scene?.traverse(object=>{if(object.isInstancedMesh&&object.geometry?.type==='BoxGeometry'&&object.userData?.genomicTarget==='evidence'&&['66dfb1','bdddd4'].includes(object.material?.color?.getHexString?.())){allBoxes+=object.count;const parents=[];for(let p=object;p;p=p.parent)parents.push({type:p.type,visible:p.visible,uuid:p.uuid});boxAncestors.push(parents);}let visible=true;for(let p=object;p;p=p.parent)if(!p.visible)visible=false;if(!visible)return;
   if(object.isInstancedMesh&&object.geometry?.type==='BoxGeometry'&&object.userData?.genomicTarget==='evidence'&&['66dfb1','bdddd4'].includes(object.material?.color?.getHexString?.()))boxes+=object.count;
   if((object.isLine||object.isLine2||object.isLineSegments2)&&object.material?.color?.getHexString?.()==='66dfb1')lines++;
  });const captions=[...document.querySelectorAll('.transcript-name-label')].filter(node=>{const r=node.getBoundingClientRect();return node.textContent==='SIMULATED exon reference'&&r.width>0&&r.height>0&&getComputedStyle(node).display!=='none'&&getComputedStyle(node).visibility!=='hidden';});window.__transcriptFrames.push({time:performance.now(),sceneFound:!!scene,boxes,allBoxes,boxAncestors,source:document.querySelector('main.main')?.dataset.transcriptSource,preparation:document.querySelector('main.main')?.dataset.transcriptPreparation,lines,captionCount:captions.length,captionDisabled:captions.map(node=>node.disabled)});if(window.__transcriptFrames.length<90)requestAnimationFrame(frame);else window.__transcriptFramesDone=true;};requestAnimationFrame(frame);
 });
 const bounds=await canvas.boundingBox();expect(bounds).toBeTruthy();const wheelPoint={x:bounds.x+bounds.width*.8,y:bounds.y+bounds.height*.35};await page.mouse.move(wheelPoint.x,wheelPoint.y);
 const wheelTarget=await canvas.evaluate((node,point)=>{const hit=document.elementFromPoint(point.x,point.y);return {canvasHit:hit===node,tag:hit?.tagName,className:hit?.className,point,canvasRect:node.getBoundingClientRect().toJSON()};},wheelPoint);
 await testInfo.attach('native-wheel-target',{body:JSON.stringify(wheelTarget),contentType:'application/json'});expect(wheelTarget.canvasHit).toBe(true);
 for(let i=0;i<5;i++){await page.mouse.wheel(0,-12);await page.waitForTimeout(40);}
 await expect.poll(()=>page.evaluate(()=>window.__transcriptFramesDone)).toBe(true);
 await expect.poll(()=>page.locator('.zoom-level').first().textContent()).not.toBe(spanBefore);
 const frames=await page.evaluate(()=>window.__transcriptFrames);
 await testInfo.attach('same-source-native-zoom-frames',{body:JSON.stringify({layout,frames,scope:'Actual CPU scene object visibility/count on 90 RAFs during native same-source zoom; no held-provider/GPU timing claim.'}),contentType:'application/json'});
 expect(frames.every(frame=>frame.sceneFound&&frame.boxes===4&&frame.captionCount===1)).toBe(true);
 // Ordinary DNA mode may render span connectors as a mesh-backed line object.
 // Keep span availability separate from the exact four structural box oracle.
 expect(frames.every(frame=>frame.lines>0)).toBe(true);
 await caption.evaluate(node=>{window.__captionEvents=[];for(const type of ['pointerdown','pointerup','click'])node.addEventListener(type,event=>window.__captionEvents.push({type,trusted:event.isTrusted,target:event.target?.tagName,disabled:node.disabled,ariaDisabled:node.getAttribute('aria-disabled')}),{capture:true});});
 await caption.click();
 await testInfo.attach('caption-click-immediate',{body:JSON.stringify(await page.evaluate(()=>({events:window.__captionEvents,cards:document.querySelectorAll('.scene-record-card').length,inspector:document.querySelector('aside.inspector')?.textContent?.slice(0,800)}))),contentType:'application/json'});
 await expect(page.locator('.scene-record-card')).toBeVisible();
 await expect(page.locator('.scene-record-card')).toContainText('SIMULATED exon reference');
 expect(await canvas.evaluate((node,original)=>node===original&&node.isConnected,originalCanvas)).toBe(true);
 expect((await inspect()).boxes.filter(b=>b.visible&&['66dfb1','bdddd4'].includes(b.color)).reduce((n,b)=>n+b.count,0)).toBe(4);
 await testInfo.attach('caption-click-events',{body:JSON.stringify(await page.evaluate(()=>window.__captionEvents)),contentType:'application/json'});
 await page.screenshot({path:testInfo.outputPath('transcript-name-only.png')});
 await testInfo.attach('transcript-name-only-rendering',{body:JSON.stringify({layout,delivered,mesh:await inspect(),errors:f.errors,nativeReads:f.nativeReads,scope:'Actual current reference track decoder and owned transcript rendering; four CDS/UTR boxes from two declared exons. Intron remains the connecting gene-span line; not a claim of live UCSC availability.'}),contentType:'application/json'});
 expect(f.errors).toEqual([]);expect(f.unintended).toEqual([]);expect(f.nativeReads.length).toBeGreaterThan(0);expect(f.nativeReads.every(Boolean)).toBe(true);
});

