import {test,expect} from '@playwright/test';
import {createAnchor} from '../shared/coordinate-model.js';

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
});
