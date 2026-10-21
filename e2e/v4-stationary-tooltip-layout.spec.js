import {test,expect} from '@playwright/test';
import {inspectSequencePoint,sequenceScreenPoint} from './helpers/visible-sequence-contact.js';

// Functional layout continuity, not a latency measurement. Only the initial
// hover moves the pointer; all subsequent chrome changes use native keyboard
// activation. Geometry inspection is read-only and never injects a hover/pick.
for(const layout of ['Studio','Immersive'])test(`${layout}: stationary tooltip follows keyboard dock and inspector geometry`,async({page},testInfo)=>{
 const errors=[],writes=[];page.on('pageerror',error=>errors.push(error.message));
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBe(true);const {user}=await auth.json();
 const created=await page.request.post('/api/workspaces',{data:{name:`Stationary tooltip ${layout}`}});expect(created.ok()).toBe(true);let work=await created.json();
 const record={id:'stationary-record',name:'Stationary source record',start:65,end:73,value:1,description:'Synthetic layout fixture, not biological evidence.'};
 for(const [type,payload] of [['load',{genome:'custom',chrom:'tooltip-layout',start:0,sequence:'ACGT'.repeat(30),source:'SIMULATED',tracks:[{id:'stationary-track',label:'Stationary fixture',kind:'signal',type:'bigWig',source:'Synthetic fixture',scaleLock:[0,1],features:[record]}]}],['view',{center:60,span:36,sceneLevel:'sequence',dockOpen:false,dockHeight:20,camera:null,reducedMotion:true}]]){
  const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBe(true);work=(await response.json()).workspace;
 }
 const original=structuredClone(work.state),read=async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok()).toBe(true);return response.json();};
 // Dock height belongs to the actor's local layout arrangement. At the default
 // 28%, opening it covered this fixture's hover point and did not retain a
 // visible hover target; the minimum normal value keeps that point on canvas.
 await page.addInitScript(({id,userId,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:false,dockHeight:20},immersive:{dockOpen:false,dockHeight:20}}}));},{id:work.id,userId:user.id,layout});
 page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname.startsWith('/api/'))writes.push({path:new URL(request.url()).pathname,body:request.postDataJSON()});});
 await page.goto('/');const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');
 await expect(page.locator('.app')).toHaveAttribute('data-layout',layout.toLowerCase());
 const dock=page.getByRole('button',{name:'Toggle sequence dock',exact:true}).first(),properties=page.getByRole('button',{name:'Toggle properties',exact:true}).first();
 await expect(dock).toHaveAttribute('aria-pressed','false');await expect(properties).toHaveAttribute('aria-pressed','false');
 await expect(page.getByLabel('Conventional browser height',{exact:true})).toHaveValue('20');
 // Fixed source-coordinate X and bounded known signal-lane Y candidates. A
 // nearer unrelated genomic target is not accepted as the intended hover.
 let contact;
 for(const y of [-2.7,-2.8,-2.9,-3,-3.1]){
  const point=[(68.5-60)/36*22,y,0],snapshot=await inspectSequencePoint(canvas,point),geometry=snapshot.geometry;
  expect(geometry.truncated).toBe(false);expect(geometry.hits).toHaveLength(geometry.total);
  const hit=geometry.hits.find(item=>item.genomicTarget);
  if(hit?.genomicTarget==='evidence'&&hit.trackId==='stationary-track'&&hit.recordId===record.id){contact={point,snapshot,screen:await sequenceScreenPoint(canvas,snapshot)};break;}
 }
 expect(contact,'Actual visible fixture evidence must receive the native hover').toBeTruthy();
 await page.mouse.move(contact.screen.x,contact.screen.y);
 const tooltip=page.getByRole('tooltip');await expect(tooltip).toBeVisible();await expect(tooltip).toContainText(record.name);
 const text=await tooltip.innerText(),pose=({position,quaternion,target})=>({position,quaternion,target}),camera=pose(await inspectSequencePoint(canvas,contact.point));
 await page.evaluate(()=>{window.__stationaryTooltip={node:document.querySelector('.molecule-tooltip'),moves:0,resizes:0};document.addEventListener('pointermove',window.__stationaryMove=()=>window.__stationaryTooltip.moves++,true);window.addEventListener('resize',window.__stationaryResize=()=>window.__stationaryTooltip.resizes++);});
 const geometry=()=>tooltip.evaluate(node=>{
  const scene=document.querySelector('.scene'),rect=scene.getBoundingClientRect(),root=scene.closest('[data-scene-popup-root]')||document,dock=root.querySelector('.studio-bottom-dock')?.getBoundingClientRect(),inspector=root.querySelector('.inspector')?.getBoundingClientRect();
  const left=Math.min(60,rect.width/5),top=40,right=inspector?.width&&inspector.left>rect.left&&inspector.left<rect.right&&inspector.bottom>rect.top?inspector.left-rect.left-8:rect.width-12,bottom=dock?.width&&dock.height&&dock.top<rect.bottom&&dock.bottom>rect.top?Math.max(80,dock.top-rect.top-8):rect.height-40;
  const box=node.getBoundingClientRect();return {right,bottom,maxWidth:Math.max(80,Math.min(280,right-left)),maxHeight:Math.max(40,bottom-top),actualWidth:parseFloat(node.style.maxWidth),actualHeight:parseFloat(node.style.maxHeight),box:{left:box.left-rect.left,top:box.top-rect.top,right:box.right-rect.left,bottom:box.bottom-rect.top},same:node===window.__stationaryTooltip.node,moves:window.__stationaryTooltip.moves,resizes:window.__stationaryTooltip.resizes};
 });
 const assertPlaced=async()=>{
  await expect.poll(async()=>{const g=await geometry();return Math.abs(g.actualWidth-g.maxWidth)<.1&&Math.abs(g.actualHeight-g.maxHeight)<.1;}).toBe(true);
  const g=await geometry();expect(g.same).toBe(true);expect(g.moves).toBe(0);expect(g.resizes).toBe(0);expect(g.box.right).toBeLessThanOrEqual(g.right+1);expect(g.box.bottom).toBeLessThanOrEqual(g.bottom+1);await expect(tooltip).toHaveText(text,{useInnerText:true});return g;
 };
 try{
  const before=await assertPlaced();
  await dock.focus();await page.keyboard.press('Enter');await expect(dock).toHaveAttribute('aria-pressed','true');await expect(page.locator('.studio-bottom-dock')).toBeVisible();
  await expect(page.getByLabel('Conventional browser height',{exact:true})).toHaveValue('20');
  const dockBox=await page.locator('.studio-bottom-dock').boundingBox(),sceneBox=await page.locator('.scene').boundingBox();
  expect(dockBox.y).toBeGreaterThan(contact.screen.y);expect(contact.screen.x).toBeGreaterThan(sceneBox.x);expect(contact.screen.x).toBeLessThan(sceneBox.x+sceneBox.width);expect(contact.screen.y).toBeGreaterThan(sceneBox.y);expect(contact.screen.y).toBeLessThan(sceneBox.y+sceneBox.height);
  await expect.poll(async()=>(await geometry()).bottom).not.toBe(before.bottom);const opened=await assertPlaced();expect(opened.maxHeight).not.toBe(before.maxHeight);
  await properties.focus();await page.keyboard.press('Enter');await expect(properties).toHaveAttribute('aria-pressed','true');await expect(page.locator('.inspector')).toBeVisible();
  await assertPlaced();const inspectorBefore=await page.locator('.inspector').boundingBox(),beforeResize=await geometry();
  expect(inspectorBefore.x).toBeGreaterThan(contact.screen.x);
  const resize=page.getByRole('button',{name:'Resize properties',exact:true});await resize.focus();await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(async()=>(await page.locator('.inspector').boundingBox()).width).toBeGreaterThan(inspectorBefore.width);
  await expect.poll(async()=>(await geometry()).right).not.toBe(beforeResize.right);const resized=await assertPlaced();
  expect((await page.locator('.inspector').boundingBox()).x).toBeGreaterThan(contact.screen.x);
  expect(pose(await inspectSequencePoint(canvas,contact.point))).toEqual(camera);
  const saved=await read();expect(saved.id).toBe(work.id);expect(saved.state.genome).toBe(original.genome);expect(saved.state.chrom).toBe(original.chrom);expect(saved.state.start).toBe(original.start);expect(saved.state.sequence).toBe(original.sequence);expect(saved.state.tracks).toEqual(original.tracks);expect(saved.state.annotations).toEqual(original.annotations);expect(saved.state.view.center).toBe(original.view.center);expect(saved.state.view.span).toBe(original.view.span);
  for(const write of writes){expect(write.path).toBe(`/api/workspaces/${work.id}/events`);expect(write.body.type).toBe('view');for(const key of ['center','span','camera'])if(Object.hasOwn(write.body.payload,key))expect(write.body.payload[key]).toEqual(original.view[key]);}
  await expect(page.locator('.scene-user[role="status"]')).toHaveCount(0);await expect(page.locator('.inspector')).not.toHaveClass(/has-selection/);await expect(page.locator('.inspector .chip')).toHaveText('EXPLORE');expect(errors).toEqual([]);
  await testInfo.attach('stationary-tooltip-geometry',{body:JSON.stringify({layout,recordId:record.id,contact,before,opened,resized,writes},null,2),contentType:'application/json'});
 }finally{
  await page.evaluate(()=>{document.removeEventListener('pointermove',window.__stationaryMove,true);window.removeEventListener('resize',window.__stationaryResize);delete window.__stationaryMove;delete window.__stationaryResize;delete window.__stationaryTooltip;});
 }
});
