import {test,expect} from '@playwright/test';
import {createAnchor} from '../shared/coordinate-model.js';
import * as THREE from 'three';

// A10: real pointer capture crosses ray-verified sequence, empty space, and a
// separate rendered evidence mesh. Diagnostic reads only; no injected hits,
// event interception or physical-touch claim. Expected bases are fixture-derived.
for(const layout of ['Studio','Immersive'])test(`${layout}: range owner survives empty space and other geometry with exact bases`,async({page})=>{
  const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBe(true);const {user}=await auth.json();
  const created=await page.request.post('/api/workspaces',{data:{name:`A10 ${layout}`}});expect(created.ok()).toBe(true);let work=await created.json();
  for(const [type,payload] of [['load',{genome:'custom',chrom:'cross-geometry',start:0,sequence:'ACGT'.repeat(30),source:'SIMULATED',tracks:[{id:'crossing-evidence',kind:'signal',type:'bigWig',source:'Synthetic fixture',scaleLock:[0,1],features:[{id:'other-geometry',name:'Separate evidence mesh',start:65,end:73,value:1}]}]}],['view',{center:60,span:36,sceneLevel:'sequence',dockOpen:false,camera:null,reducedMotion:true}]]){
    const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBe(true);work=(await response.json()).workspace;
  }
  await page.addInitScript(({id,userId,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{id:work.id,userId:user.id,layout});
  await page.goto('/');const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');await page.getByRole('button',{name:'Select DNA in 3D',exact:true}).first().click();
  const inspect=point=>canvas.evaluate((node,point)=>{const detail={point,inspectGeometry:true};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));return detail.snapshot;},point);
  const x=base=>(base-60)/36*22;
  let first;
  // Search only Y for the known base50.5; require actual sequence geometry and
  // independently check its intersection remains inside canonical base50.
  for(const y of [0,.4,-.4,.8,-.8,1.2,-1.2]){const shot=await inspect([x(50.5),y,0]),hit=shot.geometry.hits.find(hit=>hit.genomicTarget==='sequence');if(hit&&60+hit.point[0]/22*36>50&&60+hit.point[0]/22*36<51){first=shot;break;}}
  expect(first,'Known base50 must intersect rendered DNA').toBeTruthy();
  const emptyCandidates=[];
  for(const point of [[0,4.5,0],[-7,3.5,0],[-3,4.5,0],[3,3.5,0],[7,4.5,0]])emptyCandidates.push(await inspect(point));
  await test.info().attach('empty-space-ray-diagnostics',{body:JSON.stringify(emptyCandidates,null,2),contentType:'application/json'});
  // Original total===0 failed on the backdrop grid: THREE's one-world-unit
  // line tolerance covers visually blank cells. Require empty scientific space
  // with every raw hit identified as that explicit decorative grid, not arbitrary
  // non-sequence geometry. Original failed reports and all raw hits are retained.
  const empty=emptyCandidates.find(shot=>!shot.geometry.truncated&&shot.geometry.hits.every(hit=>hit.diagnosticRole==='decorative-grid'));
  expect(empty,'No unclassified or scientific geometry may cross the empty-space ray').toBeTruthy();
  expect(empty.geometry.hits).toHaveLength(empty.geometry.total);
  for(const hit of empty.geometry.hits)expect(hit.diagnosticRole).toBe('decorative-grid');
  // Also verify a genuinely blank ray INSIDE the former broad selection-plane
  // band. Far-away blank navigation alone would not catch phantom DNA picks.
  const nearBandCandidates=[];
  for(const y of [1.8,2])for(const x of [-8,-4,0,4,8])nearBandCandidates.push({...await inspect([x,y,0]),worldPoint:[x,y,0]});
  await test.info().attach('near-band-empty-ray-diagnostics',{body:JSON.stringify(nearBandCandidates,null,2),contentType:'application/json'});
  const nearBand=nearBandCandidates.find(shot=>!shot.geometry.truncated&&shot.geometry.hits.every(hit=>hit.diagnosticRole==='decorative-grid'));
  expect(nearBand,'Blank scientific space inside the old |x|<=11.05, |y|<=2.1 plane band must exist').toBeTruthy();
  expect(nearBand.geometry.hits).toHaveLength(nearBand.geometry.total);
  let last;for(const y of [-2.7,-2.8,-2.9]){const shot=await inspect([x(68.5),y,0]);if(shot.geometry.hits.some(hit=>hit.genomicTarget==='evidence'&&hit.trackId==='crossing-evidence'&&hit.recordId==='other-geometry')){last=shot;break;}}
  expect(last,'Known base68 X must cross the separate evidence geometry').toBeTruthy();expect(last.geometry.hits.some(hit=>hit.genomicTarget==='sequence')).toBe(false);expect(last.geometry.hits.some(hit=>hit.uuid===first.geometry.hits.find(item=>item.genomicTarget==='sequence').uuid)).toBe(false);
  const box=await canvas.boundingBox(),screen=shot=>({x:box.x+(shot.projected[0]+1)*box.width/2,y:box.y+(1-shot.projected[1])*box.height/2});
  for(const shot of [first,empty,last])expect(await canvas.evaluate((node,p)=>document.elementFromPoint(p.x,p.y)===node,screen(shot))).toBe(true);
  await page.mouse.move(screen(first).x,screen(first).y);await page.mouse.down();await page.mouse.move(screen(empty).x,screen(empty).y,{steps:12});await page.mouse.move(screen(last).x,screen(last).y,{steps:12});await page.mouse.up();
  const read=async()=>(await page.request.get(`/api/workspaces/${work.id}`)).json();await expect.poll(async()=>{const state=(await read()).state;return [state.selection?.start,state.selection?.end];}).toEqual([50,69]);
  const after=await read();expect(after.events.filter(event=>event.type==='selection')).toHaveLength(1);expect(after.state.selection).toMatchObject(createAnchor(work.state,{kind:'interval',start:50,end:69,strand:'+'}));expect(after.state.selection.focusOwner).toBe('scene');expect(after.state.sequence).toBe('ACGT'.repeat(30));expect(after.state.view.center).toBe(60);expect(after.state.view.span).toBe(36);const camera=await inspect([0,0,0]);expect(camera.quaternion).toEqual(first.quaternion);expect(camera.position).toEqual(first.position);
  // The next near-band blank-space drag navigates through actual OrbitControls
  // without changing selection or requiring an Orbit-tool switch. No injected
  // picks or camera setters: this is the original native pointer gesture.
  // Reinspect the SAME previously chosen world point after range publication;
  // use its current projection/bounds, never search for a replacement target.
  expect(Math.abs(nearBand.worldPoint[0])).toBeLessThanOrEqual(11.05);expect(Math.hypot(...nearBand.worldPoint.slice(1))).toBeLessThanOrEqual(2.1);
  const beforeBlank=await inspect(nearBand.worldPoint);expect(beforeBlank.geometry.truncated).toBe(false);expect(beforeBlank.geometry.hits).toHaveLength(beforeBlank.geometry.total);for(const hit of beforeBlank.geometry.hits)expect(hit.diagnosticRole).toBe('decorative-grid');
  await test.info().attach('near-band-before-native-down',{body:JSON.stringify(beforeBlank,null,2),contentType:'application/json'});
  const currentBox=await canvas.boundingBox(),blank={x:currentBox.x+(beforeBlank.projected[0]+1)*currentBox.width/2,y:currentBox.y+(1-beforeBlank.projected[1])*currentBox.height/2};
  expect(await canvas.evaluate((node,p)=>document.elementFromPoint(p.x,p.y)===node,blank)).toBe(true);await page.mouse.move(blank.x,blank.y);await page.mouse.down();await page.mouse.move(blank.x+65,blank.y+20,{steps:12});await page.mouse.up();
  await expect.poll(async()=>JSON.stringify((await inspect([0,0,0])).quaternion)).not.toBe(JSON.stringify(camera.quaternion));
  const navigated=await read();expect(navigated.state.selection).toEqual(after.state.selection);expect(navigated.state.sequence).toBe(after.state.sequence);expect(navigated.state.annotations).toEqual(after.state.annotations);expect(navigated.events.filter(event=>event.type==='selection')).toHaveLength(1);
  await expect(page.getByRole('button',{name:'Select DNA in 3D',exact:true}).first()).toHaveAttribute('aria-pressed','true');
  const navigatedCamera=await inspect([0,0,0]);await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout==='Studio'?'Immersive':'Studio',exact:true}).click();
  const restoredCamera=await inspect([0,0,0]);expect(restoredCamera.quaternion).toEqual(navigatedCamera.quaternion);expect(restoredCamera.position).toEqual(navigatedCamera.position);
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();
  // Deliberate persisted navigation resets the camera, not a diagnostic setter.
  // At this scale only the actual coarse Line2 backbone owns sequence contact.
  work=await read();const coarseView=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'view',payload:{center:60,span:4000,sceneLevel:'sequence',geneView:false,camera:null,dockOpen:false,reducedMotion:true}}});expect(coarseView.ok(),await coarseView.text()).toBe(true);
  await page.reload();await expect(canvas).toHaveAttribute('data-interaction-ready','true');await page.getByRole('button',{name:'Select DNA in 3D',exact:true}).first().click();
  await expect(page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true})).toHaveAttribute('aria-pressed','true');await expect(page.locator('.lod-switch button.active')).toHaveText('Sequence overview');
  const coarseBefore=await read(),coarseBox=await canvas.boundingBox();expect(coarseBefore.state.view.span).toBe(4000);
  // Fixed prospective points above retained boundary chrome (y <= 2), not a
  // search that relocates a failed ray. Keep the existing [50,69] selection.
  const coarseStart=await inspect([(50.5-60)/4000*22,.025,0]),coarseEnd=await inspect([(80.5-60)/4000*22,3.5,0]),coarseBlank=await inspect([(90.5-60)/4000*22,3.5,0]);
  for(const shot of [coarseStart,coarseEnd,coarseBlank]){expect(shot.geometry.truncated).toBe(false);expect(shot.geometry.hits).toHaveLength(shot.geometry.total);expect(shot.geometry.hits.some(hit=>hit.genomicTarget==='sequence'&&Number.isInteger(hit.instanceId))).toBe(false);}
  const lineHit=coarseStart.geometry.hits.find(hit=>hit.genomicTarget);expect(lineHit?.genomicTarget).toBe('sequence');expect(lineHit?.type).toBe('Line2');expect(Math.floor(60+lineHit.point[0]/22*4000)).toBe(50);
  for(const shot of [coarseBlank,coarseEnd])for(const hit of shot.geometry.hits)expect(hit.diagnosticRole).toBe('decorative-grid');
  const coarseScreen=shot=>({x:coarseBox.x+(shot.projected[0]+1)*coarseBox.width/2,y:coarseBox.y+(1-shot.projected[1])*coarseBox.height/2});
  for(const shot of [coarseStart,coarseEnd,coarseBlank])expect(await canvas.evaluate((node,p)=>document.elementFromPoint(p.x,p.y)===node,coarseScreen(shot))).toBe(true);
  const blankPoint=coarseScreen(coarseBlank);await page.mouse.click(blankPoint.x,blankPoint.y);
  const afterCoarseBlank=await read(),blankCamera=await inspect([0,0,0]);expect(afterCoarseBlank.state.selection).toEqual(coarseBefore.state.selection);expect(afterCoarseBlank.state.annotations).toEqual(coarseBefore.state.annotations);expect(blankCamera.position).toEqual(coarseStart.position);expect(blankCamera.quaternion).toEqual(coarseStart.quaternion);
  // Revalidate the SAME declared world points immediately before capture. A
  // blank click must not move the view or make old projected coordinates stale.
  for(const [index,previous] of [coarseStart,coarseEnd,coarseBlank].entries()){
    const fresh=await inspect(previous.point);expect(fresh.position).toEqual(previous.position);expect(fresh.quaternion).toEqual(previous.quaternion);expect(fresh.projected).toEqual(previous.projected);expect(fresh.geometry.truncated).toBe(false);expect(fresh.geometry.hits).toHaveLength(fresh.geometry.total);expect(fresh.geometry.hits.some(hit=>hit.genomicTarget==='sequence'&&Number.isInteger(hit.instanceId))).toBe(false);
    if(index===0){const hit=fresh.geometry.hits.find(hit=>hit.genomicTarget);expect(hit?.genomicTarget).toBe('sequence');expect(hit?.type).toBe('Line2');expect(hit?.uuid).toBe(lineHit.uuid);expect(hit?.point).toEqual(lineHit.point);expect(Math.floor(60+hit.point[0]/22*4000)).toBe(50);}else for(const hit of fresh.geometry.hits)expect(hit.diagnosticRole).toBe('decorative-grid');
  }
  expect(await canvas.boundingBox()).toEqual(coarseBox);
  const worldMatrix=new THREE.Matrix4().fromArray(coarseStart.matrixWorldInverse).invert(),inverseProjection=new THREE.Matrix4().fromArray(coarseStart.projectionMatrix).invert(),origin=new THREE.Vector3(...coarseStart.position),normal=new THREE.Vector3(0,0,-1).applyQuaternion(new THREE.Quaternion(...coarseStart.quaternion));normal.x=0;normal.normalize();const dragPlane=new THREE.Plane().setFromNormalAndCoplanarPoint(normal,new THREE.Vector3(...lineHit.point));
  const expectedEnd=new THREE.Ray(origin,new THREE.Vector3(...coarseEnd.point).sub(origin).normalize()).intersectPlane(dragPlane,new THREE.Vector3());expect(expectedEnd).toBeTruthy();expect(60+expectedEnd.x/22*4000).toBeGreaterThan(80.1);expect(60+expectedEnd.x/22*4000).toBeLessThan(80.9);
  // Observe trusted delivered coordinates only. Independently unproject those
  // coordinates against the captured camera/drag plane; never derive the oracle
  // from the resulting saved selection (several bases occupy one pixel here).
  // Real DOM ordering regression (synthetic custom event only): a late target
  // capture observer is suppressed by the owner's stopImmediatePropagation,
  // while window capture sees the event first. This never drives the scene.
  expect(await page.evaluate(()=>{const type='biolens-test-observer-order',events=[],target=document.createElement('div'),observe=()=>events.push('window');target.hidden=true;document.body.appendChild(target);window.addEventListener(type,observe,true);target.addEventListener(type,event=>{events.push('owner');event.stopImmediatePropagation();},true);target.addEventListener(type,()=>events.push('late-target'),true);try{target.dispatchEvent(new Event(type,{bubbles:true}));return events;}finally{window.removeEventListener(type,observe,true);target.remove();}})).toEqual(['window','owner']);
  // Observe before canvas ownership listeners consume the native event. Earlier
  // window listeners only use stopPropagation (not stopImmediatePropagation);
  // delegated navigation bookkeeping does not consume this captured DNA drag.
  await canvas.evaluate(node=>{node.__coarseNative=[];node.__coarseObserve=event=>{if(event.isTrusted&&event.pointerType==='mouse'&&event.composedPath().includes(node))node.__coarseNative.push({type:event.type,x:event.clientX,y:event.clientY});};for(const type of ['pointerdown','pointermove','pointerup'])window.addEventListener(type,node.__coarseObserve,{capture:true,passive:true});});
  const startPoint=coarseScreen(coarseStart),endPoint=coarseScreen(coarseEnd);
  try{await page.mouse.move(startPoint.x,startPoint.y);await page.mouse.down();await page.mouse.move(endPoint.x,endPoint.y,{steps:12});await page.mouse.up();}finally{await canvas.evaluate(node=>{for(const type of ['pointerdown','pointermove','pointerup'])window.removeEventListener(type,node.__coarseObserve,true);delete node.__coarseObserve;});}
  const delivered=await canvas.evaluate(node=>{const events=node.__coarseNative;delete node.__coarseNative;return events;}),down=delivered.find(event=>event.type==='pointerdown'),up=delivered.findLast(event=>event.type==='pointerup');expect(down).toBeTruthy();expect(up).toBeTruthy();
  const deliveredBase=event=>{const point=new THREE.Vector3((event.x-coarseBox.x)/coarseBox.width*2-1,1-(event.y-coarseBox.y)/coarseBox.height*2,.5).applyMatrix4(inverseProjection).applyMatrix4(worldMatrix),ray=new THREE.Ray(origin,point.sub(origin).normalize()),intersection=ray.intersectPlane(dragPlane,new THREE.Vector3());expect(intersection).toBeTruthy();return 60+intersection.x/22*4000;};
  expect(deliveredBase(down)).toBeGreaterThan(50.1);expect(deliveredBase(down)).toBeLessThan(50.9);expect(deliveredBase(up)).toBeGreaterThan(80.1);expect(deliveredBase(up)).toBeLessThan(80.9);
  await expect.poll(async()=>{const selection=(await read()).state.selection;return [selection?.start,selection?.end];}).toEqual([50,81]);
  const coarseAfter=await read();expect(coarseAfter.state.selection).toMatchObject(createAnchor(coarseBefore.state,{kind:'interval',start:50,end:81,strand:'+'}));expect(coarseAfter.state.selection.focusOwner).toBe('scene');expect(coarseAfter.events.filter(event=>event.type==='selection')).toHaveLength(coarseBefore.events.filter(event=>event.type==='selection').length+1);expect(coarseAfter.state.sequence).toBe(coarseBefore.state.sequence);expect(coarseAfter.state.genome).toBe('custom');expect(coarseAfter.state.chrom).toBe('cross-geometry');expect(coarseAfter.state.annotations).toEqual(coarseBefore.state.annotations);expect(coarseAfter.state.view.center).toBe(60);expect(coarseAfter.state.view.span).toBe(4000);const coarseCamera=await inspect([0,0,0]);expect(coarseCamera.position).toEqual(coarseStart.position);expect(coarseCamera.quaternion).toEqual(coarseStart.quaternion);
});
