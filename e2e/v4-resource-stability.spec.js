import {test,expect} from '@playwright/test';
test('bounded repeated layout and panel workload reports renderer resources and heap trend',async({page,browser})=>{
  test.setTimeout(180000);
  const authentication=await page.request.post('/api/auth/guest',{data:{}});expect(authentication.ok()).toBeTruthy();const {user}=await authentication.json();
  const created=await page.request.post('/api/workspaces',{data:{name:'Bounded synthetic renderer resource observation'}});expect(created.ok()).toBeTruthy();let workspace=await created.json();
  const features=Array.from({length:36},(_,index)=>({id:`synthetic-${index}`,name:`Synthetic interval ${index}`,start:index*3,end:index*3+2,chrom:'resource-sequence',genome:'custom',strand:'+'}));
  for(const [type,payload] of [['load',{genome:'custom',chrom:'resource-sequence',start:0,sequence:'ACGT'.repeat(30),source:'SIMULATED resource fixture',tracks:[{id:'synthetic-records',kind:'custom',label:'Synthetic intervals (not biological evidence)',features}]}],['view',{center:60,span:72,sceneLevel:'sequence',dockOpen:true,dockHeight:28,camera:null}]]){
    const response=await page.request.post(`/api/workspaces/${workspace.id}/events`,{data:{id:crypto.randomUUID(),revision:workspace.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();workspace=(await response.json()).workspace;
  }
  await page.addInitScript(({userId,workspaceId})=>{localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:'studio',arrangements:{studio:{dockOpen:true,dockHeight:28},immersive:{dockOpen:true,dockHeight:28}}}));},{userId:user.id,workspaceId:workspace.id});
  await page.addInitScript(()=>{localStorage.setItem('biolens:hints-dismissed','1');const Original=window.WebSocket;window.resourceObservation={socketCreations:0};window.WebSocket=class extends Original{constructor(...args){super(...args);window.resourceObservation.socketCreations++;}};});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));await page.goto('/');
  const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');const retained=await canvas.elementHandle();
  const sample=()=>canvas.evaluate(node=>{const detail={point:[0,0,0]};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));return {time:performance.now(),resources:detail.snapshot?.resources,heap:performance.memory?{used:performance.memory.usedJSHeapSize,total:performance.memory.totalJSHeapSize}:null,socketCreations:window.resourceObservation.socketCreations,canvasCount:document.querySelectorAll('.scene canvas').length};});
  const samples=[],cardCounts=[];
  for(let cycle=0;cycle<24;cycle++){
    const name=cycle%2?'Studio':'Immersive';await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name,exact:true}).click();await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',name.toLowerCase());
    // Open and close one shared panel via existing UI; no scientific submission.
    await page.locator('.studio-menu > summary').filter({hasText:/^Tools$/}).click();await page.getByRole('button',{name:'Automatic local context',exact:true}).click();
    await page.getByRole('region',{name:'Automatic local analysis'}).waitFor({state:'visible'});
    await page.keyboard.press('Escape');
    await expect(page.getByRole('region',{name:'Automatic context controls',exact:true})).toBeHidden();
    // User camera interaction exercises controls without resetting the view.
    const bounds=await canvas.boundingBox();await page.mouse.move(bounds.x+bounds.width*.5,bounds.y+bounds.height*.4);await page.mouse.down({button:'right'});await page.mouse.move(bounds.x+bounds.width*.5+3,bounds.y+bounds.height*.4+2);await page.mouse.up({button:'right'});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    samples.push(await sample());cardCounts.push(await page.locator('.scene-record-card').count());
    expect(await retained.evaluate(node=>node===document.querySelector('.scene canvas'))).toBe(true);
  }
  const warmed=samples.slice(4),trend=field=>{const values=warmed.map(sample=>sample.resources?.[field]).filter(Number.isFinite);return {first:values[0]??null,last:values.at(-1)??null,min:values.length?Math.min(...values):null,max:values.length?Math.max(...values):null,delta:values.length?values.at(-1)-values[0]:null};};
  console.log('AUT43_RESOURCE_OBSERVATION '+JSON.stringify({browser:browser.version(),cycles:24,warmupCycles:4,scope:'Bounded layout/panel/camera smoke observation; no forced GC, no all-feature or long-session leak certification',resourceTrends:Object.fromEntries(['geometries','textures','programs'].map(field=>[field,trend(field)])),samples,cardCounts,cardPlacementCycles:0,limitations:'Cards are counted but not created/pinned in this workload. Heap contains unrelated JS and GC sawtooth. WebSocket counts include reconnects, not confirmed duplicate live subscriptions.'}));
  expect(samples).toHaveLength(24);expect(samples.every(sample=>sample.resources&&sample.canvasCount===1)).toBe(true);expect(errors).toEqual([]);
});
