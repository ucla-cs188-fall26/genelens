import {test,expect} from '@playwright/test';

// Real-worker lifecycle regression: exact subscriber returns at matching settled
// phases, with identified geometry and actual tooltip preconditions. Not a heap
// or performance certification.
for(const layout of ['Studio','Immersive'])test(`${layout}: automatic scene subscriptions return to matching lifecycle baselines`,async({page},testInfo)=>{
 test.setTimeout(120000);const samples=[];let complete=false;
 const {user}=await(await page.request.post('/api/auth/guest',{data:{}})).json();let work=await(await page.request.post('/api/workspaces',{data:{name:'Scene publication diagnostic'}})).json();
 const sequence=('A'.repeat(20)+'AGG').repeat(5);
 for(const [type,payload]of [['load',{genome:'custom',chrom:'publication-probe',start:0,sequence,source:'SIMULATED',tracks:[0,1].map(i=>({id:`measured-${i}`,label:`Measured fixture ${i}`,kind:'custom',features:[{id:`m${i}`,start:0,end:4,name:`Measured ${i}`}]}))}],['view',{center:sequence.length/2,span:sequence.length,sceneLevel:'sequence',dockOpen:true,reducedMotion:true,rotation:0,camera:null}]]){
  const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok()).toBeTruthy();work=(await response.json()).workspace;
 }
 await page.addInitScript(({owner,userId,layout})=>{
  window.__BIOLENS_RESOURCE_DIAGNOSTIC__={enabled:true};
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:owner}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:true,collection:'restriction-v1',guides:true,primers:false,orfs:false}));
  const Original=Worker,control=window.scenePublicationWorker={latest:null};
  window.Worker=class extends Original{constructor(...args){super(...args);this.targeted=String(args[0]).includes('automatic-analysis.worker');this.inputs=new Map();this.addEventListener('message',event=>{const input=this.inputs.get(event.data.id);this.inputs.delete(event.data.id);if(!this.targeted||input?.owner!==owner)return;control.latest={range:input.range,guides:event.data.result?.guides?.candidates.slice(0,16)||[]};});}postMessage(task,...rest){if(this.targeted)this.inputs.set(task.id,{owner:task.input?.owner,range:task.input?.range});return super.postMessage(task,...rest);}};
 },{owner:work.id,userId:user.id,layout});
 let preflight=null;
 const count=async label=>{const snapshot=await page.evaluate(owner=>{const detail={requestId:'scene-lifecycle',expectedOwner:owner};window.dispatchEvent(new CustomEvent('biolens:resource-snapshot',{detail}));return detail.snapshot;},work.id);expect(snapshot.status).toBe('ready');expect(snapshot.owner).toBe(work.id);expect(Number.isSafeInteger(snapshot.automaticScene.subscribers)).toBe(true);if(label)samples.push({label,snapshot});return snapshot.automaticScene.subscribers;};
 try{
  await page.goto('/');await expect(page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true})).toHaveAttribute('aria-pressed','true');
  const canvas=page.locator('.scene canvas'),editor=page.locator('.studio-bottom-dock').getByRole('textbox',{name:'Edit DNA bases directly',exact:true});await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect(editor).toHaveValue(sequence);
  await page.locator('.studio-menu > summary').filter({hasText:/^Tools$/}).click();await page.getByRole('button',{name:'Automatic local context',exact:true}).click();const panel=page.getByRole('region',{name:'Automatic local analysis'});
  await editor.focus();await editor.press('Control+a');await expect.poll(()=>editor.evaluate(node=>[node.selectionStart,node.selectionEnd])).toEqual([0,sequence.length]);await expect(panel.getByText(new RegExp(`^Selection: ${sequence.length} positions`))).toBeVisible();await expect(panel.getByRole('status').first()).toContainText('ready');

  const layoutGroup=page.getByRole('group',{name:'Workspace layout'});
  // projectViewportEvidence filters only overlays/kind, not empty features;
  // selectViewportEvidence retains each track. Thus the zero-hit motif layer
  // occupies slot three after the two measured lanes, collapsing guides.
  const expand=page.getByRole('combobox',{name:'Expand summarized evidence layer',exact:true});
  const guides=panel.getByLabel('Local guide candidates',{exact:true}),motifs=panel.getByLabel('Automatic motifs',{exact:true});
  const clearHover=async()=>{const box=await layoutGroup.boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await expect(page.getByRole('tooltip')).toHaveCount(0);};
  const baselines=new Map();
  for(let cycle=0;cycle<4;cycle++){
   const active=cycle%2===0?layout:(layout==='Studio'?'Immersive':'Studio');
   await layoutGroup.getByRole('button',{name:active,exact:true}).click();
   await expect(layoutGroup.getByRole('button',{name:active,exact:true})).toHaveAttribute('aria-pressed','true');
   // Four expanded lanes extend behind the open editor. Expose them through the
   // normal UI; preserve the unobstructed actual-canvas picking precondition.
   await test.step(`${cycle}-${active}: close sequence dock through its keyboard control`,async()=>{
    const closeDock=page.getByRole('button',{name:'Close sequence dock',exact:true});
    if(await closeDock.isVisible()){
     await closeDock.focus({timeout:10000});await closeDock.press('Enter',{timeout:10000});
     await expect(closeDock).toBeHidden({timeout:10000});
    }
   });
   await guides.check();await motifs.check();await expect(panel.getByRole('status').first()).toContainText('ready');
   await clearHover();await expect(expand).toBeVisible();
   const reset=page.getByRole('button',{name:'Reset to three expanded layers',exact:true});if(await reset.isVisible())await reset.click();
   await expect(expand.locator('option[value="automatic-guides"]')).toHaveCount(1);
   if(baselines.has(active))await expect.poll(()=>count()).toBe(baselines.get(active));
   else {await expect.poll(()=>count()).toBeGreaterThan(0);baselines.set(active,await count());}
   const baseline=await count(`${cycle}-${active}-collapsed`);
   await expand.selectOption('automatic-guides');
   await expect(reset).toBeVisible();
   await expect(page.getByRole('group',{name:'3D evidence layer browser',exact:true}).getByRole('status')).toContainText('3 of');
   await expect.poll(()=>count()).toBe(baseline);
   const expanded=await count(`${cycle}-${active}-expanded`);
  preflight=await canvas.evaluate((node,length)=>{
   const candidates=window.scenePublicationWorker.latest?.guides||[],attempts=[];
   for(const candidate of candidates.slice(0,8))for(const y of [-3,-3.8,-4.6,-5.4]){
    const point=[(((candidate.start+candidate.end)/2-length/2)/length)*22,y,0],detail={point,inspectGeometry:true};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));const snapshot=detail.snapshot;attempts.push({point,geometry:snapshot?.geometry});
    const rect=node.getBoundingClientRect(),projected=snapshot?.projected;if(!projected||snapshot.geometry?.truncated)continue;
    const screen={x:rect.x+(projected[0]+1)*rect.width/2,y:rect.y+(1-projected[1])*rect.height/2};
    const target=document.elementFromPoint(screen.x,screen.y);
    Object.assign(attempts.at(-1),{screen,canvasHit:target===node,occluder:target===node?null:{tag:target?.tagName||null,className:String(target?.className||'').slice(0,160),ariaLabel:target?.getAttribute('aria-label')?.slice(0,160)||null}});
    if(target===node&&snapshot.geometry.hits.some(hit=>hit.trackId==='automatic-guides'&&hit.recordId===candidate.id))return {point,candidate:{id:candidate.id,start:candidate.start,end:candidate.end},screen,geometry:snapshot.geometry,attempts};
   }return {point:null,attempts};
  },sequence.length);
  expect(preflight.point,'A real identified old guide must be raycastable on unobstructed canvas before observing').toBeTruthy();

   await page.mouse.move(preflight.screen.x,preflight.screen.y);
   await expect(page.getByRole('tooltip')).toBeVisible();await expect(page.getByRole('tooltip')).toContainText('Local guide candidates');
   await expect.poll(()=>count()).toBe(expanded+1);await count(`${cycle}-${active}-tooltip`);
   await clearHover();await expect.poll(()=>count()).toBe(expanded);
   await reset.click();await expect.poll(()=>count()).toBe(baseline);await count(`${cycle}-${active}-collapsed-return`);
   await guides.uncheck();await motifs.uncheck();
   await expect(page.locator('.scene span').filter({hasText:/Local guide candidates.*(records|summaries)/})).toHaveCount(0);
   await expect(expand).toHaveCount(0);await expect(page.getByRole('tooltip')).toHaveCount(0);
   // Both computed layers are absent and the hovered consumer is unmounted.
   // Measured fixture lanes remain mounted but never subscribe to this publisher.
   await expect.poll(()=>count()).toBe(0);await count(`${cycle}-${active}-automatic-unmounted`);
  }
  const saved=await(await page.request.get(`/api/workspaces/${work.id}`)).json();
  expect(saved.state.sequence).toBe(sequence);expect(saved.events.filter(e=>e.type==='edit')).toHaveLength(0);complete=true;
 }finally{
  await testInfo.attach('automatic-scene-lifecycle',{contentType:'application/json',body:JSON.stringify({layout,complete,samples,preflight,scope:'Real worker computations and server workspace; demand-only listener counts with positive computed/hover preflight and matching phase returns. Not heap, all-day leak, or performance certification.'})});
 }
});

