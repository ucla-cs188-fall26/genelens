import {test,expect} from '@playwright/test';
import {ownedReferenceLoadingFixture} from '../../e2e/helpers/owned-reference-loading-fixture.js';
import {fulfillEvidenceFixture} from '../../e2e/helpers/evidence-progress-fixture.js';

// Real native workspace/read/ACK and provider decoder. Custom-load strips track DTOs,
// so use the supported reference provider path rather than inventing a track grant. External annotation is
// explicitly SIMULATED; this is rendering/availability evidence, not live biology.
for(const layout of ['studio','immersive'])test(`${layout}: ready transcript name click preserves exact visible inspection`,async({page},testInfo)=>{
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
 const caption=page.locator('button.transcript-name-label').filter({hasText:'SIMULATED exon reference'});
 await expect(caption).toHaveCount(1);
 await expect(caption).toHaveAccessibleName('SIMULATED exon reference');
 await expect(caption).toBeVisible();
 await expect(page.locator('[data-transcript-part-label]')).toHaveCount(0);
 const originalCanvas=await canvas.elementHandle();
 await page.evaluate(()=>{window.__BIOLENS_TRANSCRIPT_CLICK_OBSERVER__=true;window.__actualCaptionGuard=[];window.__captionPropagation=[];for(const capture of [true,false])document.addEventListener('click',event=>window.__captionPropagation.push({capture,target:event.target?.tagName,className:event.target?.className,defaultPrevented:event.defaultPrevented,cancelBubble:event.cancelBubble}),capture);document.addEventListener('biolens-transcript-click-observed',event=>window.__actualCaptionGuard.push({time:performance.now(),...event.detail}));});
 await caption.evaluate(node=>{window.__captionEvents=[];
 const currentGate=()=>{const key=Object.getOwnPropertyNames(node).find(key=>key.startsWith('__reactFiber$'));let fiber=key&&node[key];for(let depth=0;fiber&&depth<30;depth++,fiber=fiber.return){const props=fiber.memoizedProps;if(props?.label?.kind==='Transcript'&&props?.gate){const read=gate=>{try{return gate?.isCurrent?.()??null;}catch{return 'throws';}};return {actionCurrent:read(props.gate),visualCurrent:read(props.visualGate),modelId:props.gene?.id,modelName:props.gene?.name,selectCallback:typeof props.onSelect==='function'?Function.prototype.toString.call(props.onSelect).slice(0,220):typeof props.onSelect};}}return {found:false};};
 for(const type of ['pointerdown','pointerup','click'])node.addEventListener(type,event=>window.__captionEvents.push({type,trusted:event.isTrusted,target:event.target?.tagName,className:node.className,observerEnabled:window.__BIOLENS_TRANSCRIPT_CLICK_OBSERVER__,reactOnClick:(()=>{const key=Object.getOwnPropertyNames(node).find(key=>key.startsWith('__reactProps$'));const callback=key&&node[key]?.onClick;return typeof callback==='function'?Function.prototype.toString.call(callback).slice(0,700):typeof callback;})(),button:event.button,buttons:event.buttons,ctrlKey:event.ctrlKey,metaKey:event.metaKey,time:performance.now(),disabled:node.disabled,ariaDisabled:node.getAttribute('aria-disabled'),gate:currentGate()}),{capture:true});});
 await page.evaluate(()=>{window.__captionRecordMutations=[];const observe=()=>window.__captionRecordMutations.push({time:performance.now(),cards:document.querySelectorAll('.scene-record-card').length,selectedInspector:document.querySelector('aside.inspector h2')?.textContent,source:document.querySelector('main.main')?.dataset.transcriptSource,preparation:document.querySelector('main.main')?.dataset.transcriptPreparation});window.__captionRecordObserver=new MutationObserver(observe);window.__captionRecordObserver.observe(document.querySelector('.app'),{childList:true,subtree:true});observe();});
 try{
 await caption.click();
 await testInfo.attach('caption-click-immediate',{body:JSON.stringify(await page.evaluate(()=>({events:window.__captionEvents,cards:document.querySelectorAll('.scene-record-card').length,inspector:document.querySelector('aside.inspector')?.textContent?.slice(0,800)}))),contentType:'application/json'});
 await expect(page.locator('.scene-record-card')).toBeVisible();
 await expect(page.locator('.scene-record-card')).toContainText('SIMULATED exon reference');
 }finally{
 const diagnostic=await page.evaluate(()=>{window.__captionRecordObserver?.disconnect();window.__BIOLENS_TRANSCRIPT_CLICK_OBSERVER__=false;return {actualGuard:window.__actualCaptionGuard,propagation:window.__captionPropagation,events:window.__captionEvents,mutations:window.__captionRecordMutations,activeElement:{tag:document.activeElement?.tagName,text:document.activeElement?.textContent?.slice(0,100)}};});
 await testInfo.attach('ready-caption-inspection-chain',{body:JSON.stringify(diagnostic),contentType:'application/json'});
 }

 expect(await canvas.evaluate((node,original)=>node===original&&node.isConnected,originalCanvas)).toBe(true);
 expect((await inspect()).boxes.filter(b=>b.visible&&['66dfb1','bdddd4'].includes(b.color)).reduce((n,b)=>n+b.count,0)).toBe(4);
 await testInfo.attach('caption-click-events',{body:JSON.stringify(await page.evaluate(()=>window.__captionEvents)),contentType:'application/json'});
 await page.screenshot({path:testInfo.outputPath('transcript-name-only.png')});
 await testInfo.attach('transcript-name-only-rendering',{body:JSON.stringify({layout,delivered,mesh:await inspect(),errors:f.errors,nativeReads:f.nativeReads,scope:'Actual current reference track decoder and owned transcript rendering; four CDS/UTR boxes from two declared exons. Intron remains the connecting gene-span line; not a claim of live UCSC availability.'}),contentType:'application/json'});
 expect(f.errors).toEqual([]);expect(f.unintended).toEqual([]);expect(f.nativeReads.length).toBeGreaterThan(0);expect(f.nativeReads.every(Boolean)).toBe(true);
});

