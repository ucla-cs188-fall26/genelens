import {test,expect} from '@playwright/test';
import * as THREE from 'three';
import {findVisibleSequenceContact,refreshVisibleSequenceContact} from './helpers/visible-sequence-contact.js';
// Mouse input is Playwright trusted input. Failure/cancellation notifications
// are explicitly synthetic; this is not OS-touch or hardware-GPU-loss coverage.
for(const layout of ['Studio','Immersive'])for(const tool of ['selection','pin','freehand'])for(const ending of ['release','pointercancel','lostcapture','blur','rendererloss']){
test(`${layout} ${tool}: ${ending} with latest queued layout`,async({page})=>{
  const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();
  const created=await page.request.post('/api/workspaces',{data:{name:`Gesture ${layout} ${tool} ${ending}`}});expect(created.ok()).toBeTruthy();let workspace=await created.json();
  for(const [type,payload] of [['load',{genome:'custom',chrom:'gesture-matrix',start:0,sequence:'ACGT'.repeat(30),source:'SIMULATED',tracks:[]}],['view',{center:60,span:36,sceneLevel:'sequence',camera:null,dockOpen:false}]]){
    const response=await page.request.post(`/api/workspaces/${workspace.id}/events`,{data:{id:crypto.randomUUID(),revision:workspace.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();workspace=(await response.json()).workspace;
  }
  await page.addInitScript(({userId,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{userId:user.id,id:workspace.id,layout});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));await page.goto('/');const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');
  const read=async()=>await (await page.request.get(`/api/workspaces/${workspace.id}`)).json();
  if(tool==='pin')await page.getByRole('button',{name:'Pin between bases',exact:true}).first().click();
  if(tool==='freehand')await page.getByRole('button',{name:'Free-form annotation',exact:true}).first().click();
  if(tool==='selection')await page.getByRole('button',{name:'Orbit molecule',exact:true}).first().click();
  await canvas.evaluate(node=>window.addEventListener('pointerdown',event=>{node.dataset.matrixPointer=String(event.pointerId);},{capture:true,once:true}));
  const box=await canvas.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
  let start={x:x-65,y:y+(tool==='freehand'?-80:0)},end={x:x+65,y:y+(tool==='freehand'?-110:0)},expectedRange;
  if(tool==='selection'){
    const state=(await read()).state,first=await findVisibleSequenceContact(page,state,state.view.center-state.view.span*.15),last=await findVisibleSequenceContact(page,state,state.view.center+state.view.span*.15),a=await refreshVisibleSequenceContact(page,state,first),b=await refreshVisibleSequenceContact(page,state,last);
    const hit=a.snapshot.geometry.hits.find(hit=>hit.genomicTarget),normal=new THREE.Vector3(0,0,-1).applyQuaternion(new THREE.Quaternion(...a.snapshot.quaternion));normal.x=0;normal.normalize();const plane=new THREE.Plane().setFromNormalAndCoplanarPoint(normal,new THREE.Vector3(...hit.point)),origin=new THREE.Vector3(...b.snapshot.position),endpoint=new THREE.Ray(origin,new THREE.Vector3(...b.worldPoint).sub(origin).normalize()).intersectPlane(plane,new THREE.Vector3());
    expect(endpoint).toBeTruthy();expect(Math.floor(state.view.center+endpoint.x/22*state.view.span-state.start)).toBe(last.expectedOffset);
    start=a.point;end=b.point;expectedRange=[Math.min(first.expectedOffset,last.expectedOffset),Math.max(first.expectedOffset,last.expectedOffset)+1];
  }
  await page.mouse.move(start.x,start.y);await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:10});
  if(tool==='selection')await expect(page.locator('.scene-user[role="status"]')).toHaveText(`Region: gesture-matrix:${expectedRange[0]+1}\u2013${expectedRange[1]} \u00b7 Wheel zoom \u00b7 Hold right button to pan`);
  const before=await read(),latest=layout==='Studio'?'Immersive':'Studio';
  // Three programmatic requests do not release the active trusted mouse.
  for(const requested of [latest,layout,latest])await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:requested,exact:true}).evaluate(node=>node.click());
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout.toLowerCase());await expect(page.getByText(/Finish the active gesture or composition/)).toBeVisible();
  if(ending==='pointercancel')await canvas.evaluate(node=>node.dispatchEvent(new PointerEvent('pointercancel',{bubbles:true,pointerId:Number(node.dataset.matrixPointer),buttons:0})));
  if(ending==='lostcapture'){await canvas.evaluate(node=>{const id=Number(node.dataset.matrixPointer);if(node.hasPointerCapture(id))node.releasePointerCapture(id);});await page.mouse.move(tool==='selection'?end.x:x+66,end.y);}
  if(ending==='blur')await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  if(ending==='rendererloss')await canvas.dispatchEvent('webglcontextlost',{cancelable:true});
  if(ending==='lostcapture'){
    await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout.toLowerCase());
    expect((await read()).state.annotations.length).toBe(before.state.annotations.length);
  }
  await page.mouse.up();await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',latest.toLowerCase());await expect(page.getByText(/Finish the active gesture or composition/)).toHaveCount(0);
  const successful=['release','lostcapture'].includes(ending),eventType=tool==='selection'?'selection':'annotation';
  const count=work=>work.events.filter(event=>event.revision>before.revision&&event.type===eventType).length;
  if(successful)await expect.poll(async()=>count(await read())).toBe(1);
  await expect(page.locator('.save-state')).toContainText('all changes saved');const after=await read();
  expect(count(after)).toBe(successful?1:0);expect(after.state.sequence).toBe('ACGT'.repeat(30));expect(after.events.filter(event=>event.type==='edit')).toEqual([]);
  expect(after.state.annotations.length-before.state.annotations.length).toBe(successful&&tool!=='selection'?1:0);
  if(successful&&tool==='freehand'){const annotation=after.state.annotations.at(-1);expect(annotation.kind).toBe('locus-sketch');expect(annotation.points.length).toBeGreaterThan(1);}
  if(successful&&tool==='pin')expect(after.state.annotations.at(-1).anchor.kind).toBe('boundary');
  if(successful&&tool==='selection'){expect(after.state.selection.end-after.state.selection.start).toBeGreaterThan(1);expect([after.state.selection.start,after.state.selection.end]).toEqual(expectedRange);}
  expect(errors).toEqual([]);
});}
