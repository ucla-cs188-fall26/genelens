import {test,expect} from '@playwright/test';
import {ownedReferenceLoadingFixture} from '../../e2e/helpers/owned-reference-loading-fixture.js';
import {expectWorkspaceSaved} from '../../e2e/helpers/workspace-save-status.js';

// Reads actual THREE buffers/current scalar gates. No renderer, camera, source,
// material, app state or publication injection; no timing certification.
async function startColors(canvas,bounds){return canvas.evaluate((node,bounds)=>{
 const own=(value,key)=>value&&typeof value==='object'?Object.getOwnPropertyDescriptor(value,key)?.value:undefined;
 const key=Object.getOwnPropertyNames(node).find(key=>key.startsWith('__reactFiber$'));let fiber=key?own(node,key):null,scene=null;
 for(let depth=0;fiber&&depth<80;depth++,fiber=own(fiber,'return'))for(let hook=own(fiber,'memoizedState'),i=0;hook&&i<256;i++,hook=own(hook,'next')){const current=own(own(hook,'memoizedState'),'current');if(own(current,'gl')?.domElement===node&&own(current,'scene')?.isScene)scene=own(current,'scene');}
 if(!scene)return {sceneFound:false};
 const rows=[],limit=240;let dropped=0,active=true,frame=null,baseline=null,baselineMap=bounds.baselineMap??null;
 const sample=()=>{const meshes=[];let visited=0,truncated=false;scene.traverse(object=>{if(++visited>4096){truncated=true;return;}if(!object.isInstancedMesh||object.userData?.diagnosticRole!=='sequence-half-bond')return;let visible=true;for(let parent=object;parent;parent=parent.parent)if(!parent.visible)visible=false;if(visible)meshes.push(object);});
  const row={at:performance.now(),meshes:meshes.length,truncated,count:0,ready:0,overlapCount:0,overlapColorsCorrect:true,colorsCorrect:false,uuid:null};
  if(meshes.length===1){const mesh=meshes[0];row.uuid=mesh.uuid;row.count=mesh.count;if(Number.isSafeInteger(mesh.count)&&mesh.count>0&&mesh.count<=360){for(let i=0;i<mesh.count;i++)if(mesh.userData.readSequenceSample?.(i)?.isCurrent===true)row.ready++;
   const colors=mesh.instanceColor?.array;if(colors&&colors.length>=mesh.count*3){if(!baseline)baseline=Array.from(colors.slice(0,6));if(!baselineMap){baselineMap={};for(let i=0;i<mesh.count;i++){const coordinate=mesh.userData.readSequenceSample?.(i)?.coordinate;if(Number.isFinite(coordinate))baselineMap[coordinate+':'+i%2]=Array.from(colors.slice(i*3,i*3+3));}}
   row.colorsCorrect=Array.from(colors.slice(0,mesh.count*3)).every(Number.isFinite);for(let i=0;i<mesh.count;i++){const coordinate=mesh.userData.readSequenceSample?.(i)?.coordinate,key=coordinate+':'+i%2,original=baselineMap[key];if(coordinate>=bounds.start&&coordinate<bounds.end&&original){row.overlapCount++;for(let j=0;j<3;j++)if(!Object.is(colors[i*3+j],original[j]))row.overlapColorsCorrect=false;}}
   row.colorVersion=mesh.instanceColor.version;}}
  }return row;
 };
 const first=sample();
 const tick=()=>{if(!active)return;if(rows.length===limit)dropped++;else rows.push(sample());frame=requestAnimationFrame(tick);};frame=requestAnimationFrame(tick);
 globalThis.__tinyZoomColors={stop(){active=false;cancelAnimationFrame(frame);const result={first,rows,dropped,limit,baseline,baselineMap,sceneFound:true,qualification:'Actual current half-bond instance colors and original readSequenceSample permission per RAF. Bounded functional continuity observation, not input latency or physical pixels.'};scene=null;globalThis.__tinyZoomColors=null;return result;}};
 return {sceneFound:true,first};
},bounds);}
const samples=canvas=>canvas.evaluate(node=>{const detail={point:[0,0,0],inspectSequenceSamples:true};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));return detail.snapshot?.sequenceSamples?.samples?.length??0;});
for(const layout of ['studio','immersive'])test(`${layout}: real reference extent crossing keeps observed overlap base colors while new coverage waits`,async({page},testInfo)=>{
 test.setTimeout(60000);const f=await ownedReferenceLoadingFixture(page,layout);let observation=null,holdOutside=false,readyBounds=null,releaseCoverage;const coverageGate=new Promise(resolve=>{releaseCoverage=resolve;});const providerRows=[];let held=0;
 await page.route('**/api/region?*',async route=>{const url=new URL(route.request().url()),start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end')),chrom=url.searchParams.get('chrom'),purpose=url.searchParams.get('purpose');const row={chrom,start,end,purpose,held:false,delivered:false};providerRows.push(row);if(holdOutside&&purpose==='visible-sequence'&&(start<readyBounds.start||end>readyBounds.end)){row.held=true;held++;await coverageGate;}await route.fulfill({json:{genome:'hg38',chrom,start,end,sequence:'C'.repeat(end-start),source:'UCSC',sourceVersion:'controlled-reference-v1',tracks:[],warnings:[],fetchedAt:'2026-11-01T00:00:00Z'}});row.delivered=true;});
 try{
  await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');const originalCanvas=await canvas.elementHandle();
  const search=page.getByRole('combobox',{name:'Search genome',exact:true});await search.fill('chr2:150001-150032');await search.press('Enter');const option=page.getByRole('listbox').getByRole('option');await expect(option).toHaveCount(1);await expect(option).toContainText('Local coordinate preview');await option.click();
  await expect.poll(async()=>(await f.read()).state.browseLocation?.chrom).toBe('chr2');await expect(page.locator('.scene')).toHaveAttribute('data-reference-source','owned');
  // Establish displayed state through actual native controls, never a separate
  // same-actor server VIEW that the retained local camera might not consume.
  await page.getByRole('button',{name:'Bases',exact:true}).click();await expectWorkspaceSaved(page,layout);
  await expect.poll(async()=>(await f.read()).state.view.span).toBe(72);await expect.poll(()=>samples(canvas)).toBeGreaterThan(0);
  const readyRows=providerRows.filter(row=>row.delivered&&row.chrom==='chr2');expect(readyRows.length).toBeGreaterThan(0);
  readyBounds={start:Math.min(...readyRows.map(row=>row.start)),end:Math.max(...readyRows.map(row=>row.end))};
  const baseline=await f.read(),requests=providerRows.length,visible=providerRows.filter(row=>row.purpose==='visible-sequence').length;
  const readyProof=await startColors(canvas,readyBounds);expect(readyProof.sceneFound).toBe(true);expect(readyProof.first.count).toBeGreaterThan(0);expect(readyProof.first.ready).toBe(readyProof.first.count);expect(readyProof.first.colorsCorrect).toBe(true);expect(readyProof.first.overlapColorsCorrect).toBe(true);const initialObservation=await page.evaluate(()=>globalThis.__tinyZoomColors.stop());
  holdOutside=true;let displayed=baseline,pans=0,lastReadyObservation=initialObservation;
  while(held===0&&pans<64){const probe=await startColors(canvas,readyBounds),candidate=await page.evaluate(()=>globalThis.__tinyZoomColors.stop());if(probe.first.count>0&&probe.first.ready===probe.first.count&&probe.first.colorsCorrect)lastReadyObservation=candidate;const before=displayed.state.view.center;await page.getByRole('button',{name:'Pan right',exact:true}).click();await expect.poll(async()=>(await f.read()).state.view.center).toBeGreaterThan(before);await expectWorkspaceSaved(page,layout);displayed=await f.read();pans++;}
  expect(pans).toBeLessThan(64);await expect.poll(()=>held).toBeGreaterThan(0);
  // Pending coverage is genuine now. Do not require the uncovered new window
  // ready or borrow old scientific action authority to satisfy this visual test.
  const installed=await startColors(canvas,{...readyBounds,baselineMap:lastReadyObservation.baselineMap});expect(installed.sceneFound).toBe(true);
  const box=await canvas.boundingBox();expect(box).toBeTruthy();const point={x:box.x+box.width/2,y:box.y+box.height/2};await page.mouse.move(point.x,point.y);expect(await canvas.evaluate((node,p)=>document.elementFromPoint(p.x,p.y)===node,point)).toBe(true);
  const spanBeforeWheel=displayed.state.view.span;await page.mouse.wheel(0,-40);await expect.poll(async()=>(await f.read()).state.view.span).toBeLessThan(spanBeforeWheel);
  await page.waitForFunction(()=>globalThis.__tinyZoomColors!==null);await page.evaluate(()=>new Promise(resolve=>{let n=0;const tick=()=>++n>=90?resolve():requestAnimationFrame(tick);requestAnimationFrame(tick);}));
  observation=await page.evaluate(()=>globalThis.__tinyZoomColors.stop());await testInfo.attach('held-reference-overlap-observation',{body:JSON.stringify({layout,observation,lastReadyObservation,readyBounds,providerRows,held}),contentType:'application/json'});
  expect(observation.rows.length).toBeGreaterThan(0);expect(observation.dropped).toBe(0);for(const row of observation.rows){expect(row.truncated).toBe(false);expect(row.meshes).toBe(1);expect(row.count).toBeGreaterThan(0);expect(row.overlapCount).toBeGreaterThan(0);expect(row.overlapColorsCorrect).toBe(true);}
  releaseCoverage();await expect.poll(()=>providerRows.filter(row=>row.held).every(row=>row.delivered)).toBe(true);await expect.poll(()=>samples(canvas)).toBeGreaterThan(0);await expectWorkspaceSaved(page,layout);expect(await canvas.evaluate((node,old)=>node===old,originalCanvas)).toBe(true);
  const final=await f.read();for(const field of ['genome','chrom','start','sequence','reference','sequenceRevision','annotations','tracks'])expect(final.state[field],field).toEqual(baseline.state[field]);expect(f.errors).toEqual([]);expect(f.unintended).toEqual([]);expect(f.nativeReads.some(Boolean)).toBe(true);
  await testInfo.attach('tiny-reference-zoom-current-colors',{body:JSON.stringify({layout,observation,requestsBefore:requests,requestsAfter:providerRows.length,visibleBefore:visible,visibleAfter:providerRows.filter(row=>row.purpose==='visible-sequence').length,spanBefore:baseline.state.view.span,spanAfter:final.state.view.span,errors:f.errors,scientificPosts:f.unintended,qualification:'Real original guest/import/browse/VIEW acknowledgment and trusted wheel; external UCSC C data is SIMULATED, not live biology. Actual resident extent crossing with held outside-provider response; overlap colors only while scientific currentness may retire. No stale authority or GPU timing claim.'}),contentType:'application/json'});
 }finally{releaseCoverage();if(!observation)observation=await page.evaluate(()=>globalThis.__tinyZoomColors?.stop()??null).catch(()=>null);await testInfo.attach('tiny-reference-zoom-color-observation-final',{body:JSON.stringify({layout,observation,requests:providerRows,errors:f.errors}),contentType:'application/json'});await testInfo.attach('tiny-reference-zoom-final',{body:await page.screenshot({}),contentType:'image/png'});}
});
