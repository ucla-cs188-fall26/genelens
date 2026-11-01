import {test,expect} from '@playwright/test';
import {ownedReferenceLoadingFixture} from './helpers/owned-reference-loading-fixture.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';

// Reads actual THREE buffers/current scalar gates. No renderer, camera, source,
// material, app state or publication injection; no timing certification.
async function startColors(canvas){return canvas.evaluate(node=>{
 const own=(value,key)=>value&&typeof value==='object'?Object.getOwnPropertyDescriptor(value,key)?.value:undefined;
 const key=Object.getOwnPropertyNames(node).find(key=>key.startsWith('__reactFiber$'));let fiber=key?own(node,key):null,scene=null;
 for(let depth=0;fiber&&depth<80;depth++,fiber=own(fiber,'return'))for(let hook=own(fiber,'memoizedState'),i=0;hook&&i<256;i++,hook=own(hook,'next')){const current=own(own(hook,'memoizedState'),'current');if(own(current,'gl')?.domElement===node&&own(current,'scene')?.isScene)scene=own(current,'scene');}
 if(!scene)return {sceneFound:false};
 const rows=[],limit=240;let dropped=0,active=true,frame=null,baseline=null;
 const sample=()=>{const meshes=[];let visited=0,truncated=false;scene.traverse(object=>{if(++visited>4096){truncated=true;return;}if(!object.isInstancedMesh||object.userData?.diagnosticRole!=='sequence-half-bond')return;let visible=true;for(let parent=object;parent;parent=parent.parent)if(!parent.visible)visible=false;if(visible)meshes.push(object);});
  const row={at:performance.now(),meshes:meshes.length,truncated,count:0,ready:0,colorsCorrect:false,uuid:null};
  if(meshes.length===1){const mesh=meshes[0];row.uuid=mesh.uuid;row.count=mesh.count;if(Number.isSafeInteger(mesh.count)&&mesh.count>0&&mesh.count<=360){for(let i=0;i<mesh.count;i++)if(mesh.userData.readSequenceSample?.(i)?.isCurrent===true)row.ready++;
   const colors=mesh.instanceColor?.array;if(colors&&colors.length>=mesh.count*3){if(!baseline)baseline=Array.from(colors.slice(0,6));row.colorsCorrect=baseline.length===6&&Array.from({length:mesh.count*3},(_,i)=>Object.is(colors[i],baseline[i%6])).every(Boolean);row.colorVersion=mesh.instanceColor.version;}}
  }return row;
 };
 const first=sample();
 const tick=()=>{if(!active)return;if(rows.length===limit)dropped++;else rows.push(sample());frame=requestAnimationFrame(tick);};frame=requestAnimationFrame(tick);
 globalThis.__tinyZoomColors={stop(){active=false;cancelAnimationFrame(frame);const result={first,rows,dropped,limit,baseline,sceneFound:true,qualification:'Actual current half-bond instance colors and original readSequenceSample permission per RAF. Bounded functional continuity observation, not input latency or physical pixels.'};scene=null;globalThis.__tinyZoomColors=null;return result;}};
 return {sceneFound:true,first};
});}
const samples=canvas=>canvas.evaluate(node=>{const detail={point:[0,0,0],inspectSequenceSamples:true};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));return detail.snapshot?.sequenceSamples?.samples?.length??0;});
for(const layout of ['studio','immersive'])test(`${layout}: a tiny contained reference zoom preserves current base colors every frame`,async({page},testInfo)=>{
 test.setTimeout(60000);const f=await ownedReferenceLoadingFixture(page,layout);let observation=null;
 try{
  await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');const originalCanvas=await canvas.elementHandle();
  const search=page.getByRole('combobox',{name:'Search genome',exact:true});await search.fill('chr2:100001-200000');await search.press('Enter');const option=page.getByRole('listbox').getByRole('option');await expect(option).toHaveCount(1);await expect(option).toContainText('Local coordinate preview');await option.click();
  await expect.poll(async()=>(await f.read()).state.browseLocation?.chrom).toBe('chr2');await expect(page.locator('.scene')).toHaveAttribute('data-reference-source','owned');
  // Genuine public VIEW acknowledgment establishes the precise32bp precondition.
  await expectWorkspaceSaved(page,layout);
  const current=await f.read(),ack=await page.request.post(`/api/workspaces/${f.work.id}/events`,{data:{id:crypto.randomUUID(),revision:current.revision,type:'view',payload:{...current.state.view,center:150000,span:32,sceneLevel:'sequence',geneView:false,camera:null,reducedMotion:true}}});expect(ack.ok(),await ack.text()).toBe(true);
  await expect.poll(async()=>(await f.read()).state.view.span).toBe(32);await expect.poll(()=>samples(canvas)).toBeGreaterThan(0);await expectWorkspaceSaved(page,layout);
  const baseline=await f.read(),requests=f.requests.length,visible=f.requests.filter(row=>row.purpose==='visible-sequence').length;
  const installed=await startColors(canvas);expect(installed.sceneFound).toBe(true);expect(installed.first.count).toBeGreaterThan(0);expect(installed.first.ready).toBe(installed.first.count);expect(installed.first.colorsCorrect).toBe(true);
  const box=await canvas.boundingBox();expect(box).toBeTruthy();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);expect(await canvas.evaluate((node,p)=>document.elementFromPoint(p.x,p.y)===node,{x:box.x+box.width/2,y:box.y+box.height/2})).toBe(true);
  // Original mouse wheel formula exp(delta*.0018): real trusted wheel32 ->30.
  await page.mouse.wheel(0,Math.log(30/32)/.0018);
  await expect.poll(async()=>(await f.read()).state.view.span).toBeCloseTo(30,4);await expectWorkspaceSaved(page,layout);
  observation=await page.evaluate(()=>globalThis.__tinyZoomColors.stop());expect(observation.rows.length).toBeGreaterThan(0);expect(observation.dropped).toBe(0);
  for(const row of observation.rows){expect(row.truncated).toBe(false);expect(row.meshes).toBe(1);expect(row.count).toBeGreaterThan(0);expect(row.ready).toBe(row.count);expect(row.colorsCorrect).toBe(true);expect(row.uuid).toBe(observation.first.uuid);}
  expect(f.requests.filter(row=>row.purpose==='visible-sequence')).toHaveLength(visible);expect(f.requests).toHaveLength(requests);expect(await canvas.evaluate((node,old)=>node===old,originalCanvas)).toBe(true);
  const final=await f.read();for(const field of ['genome','chrom','start','sequence','reference','sequenceRevision','annotations','tracks'])expect(final.state[field],field).toEqual(baseline.state[field]);expect(f.errors).toEqual([]);expect(f.unintended).toEqual([]);expect(f.nativeReads.some(Boolean)).toBe(true);
  await testInfo.attach('tiny-reference-zoom-current-colors',{body:JSON.stringify({layout,observation,requestsBefore:requests,requestsAfter:f.requests.length,visibleBefore:visible,visibleAfter:f.requests.filter(row=>row.purpose==='visible-sequence').length,spanBefore:baseline.state.view.span,spanAfter:final.state.view.span,errors:f.errors,scientificPosts:f.unintended,qualification:'Real original guest/import/browse/VIEW acknowledgment and trusted wheel; external UCSC C data is SIMULATED, not live biology. Same bounded spatial tile only; bucket transitions and general timing remain separate.'}),contentType:'application/json'});
 }finally{if(!observation)observation=await page.evaluate(()=>globalThis.__tinyZoomColors?.stop()??null).catch(()=>null);await testInfo.attach('tiny-reference-zoom-color-observation-final',{body:JSON.stringify({layout,observation,requests:f.requests,errors:f.errors}),contentType:'application/json'});await testInfo.attach('tiny-reference-zoom-final',{body:await page.screenshot({}),contentType:'image/png'});}
});
