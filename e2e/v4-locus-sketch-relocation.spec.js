import {test,expect} from '@playwright/test';

// A11 extends the existing orbit/reload sketch case with deliberate genomic
// relocation out of, and back into, the viewport in both presentation layouts.
for(const layout of ['studio','immersive'])test(`${layout}: freehand genomic attachment survives orbit, locus relocation and reopening`,async({page})=>{
  const {user}=await (await page.request.post('/api/auth/guest',{data:{}})).json();
  let work=await (await page.request.post('/api/workspaces',{data:{name:`A11 locus sketch ${layout}`}})).json();
  const sequence='ACGT'.repeat(120);
  for(const [type,payload] of [['load',{genome:'custom',chrom:'locus-sketch',start:0,sequence,source:'SIMULATED',tracks:[]}],['view',{center:180,span:72,sceneLevel:'sequence',dockOpen:false,camera:null}]]){
    const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;
  }
  const read=async()=>(await page.request.get(`/api/workspaces/${work.id}`)).json();
  await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');const resume=`biolens:resume:${user}`;if(!localStorage.getItem(resume))localStorage.setItem(resume,JSON.stringify({workspaceId:id}));const key=`biolens:layout:${user}`;if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,id:work.id,layout});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));await page.goto('/');
  const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  const camera=()=>canvas.evaluate(node=>{const detail={point:[0,0,0]};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));return detail.snapshot;});
  await page.getByRole('button',{name:'Free-form annotation',exact:true}).first().click();
  const bounds=await canvas.boundingBox(),x=bounds.x+bounds.width/2,y=bounds.y+bounds.height/2;
  await page.mouse.move(x-90,y-80);await page.mouse.down();await page.mouse.move(x+60,y-115,{steps:14});await page.mouse.up();
  await expect.poll(async()=>(await read()).state.annotations.filter(item=>item.kind==='locus-sketch').length).toBe(1);
  const sketch=structuredClone((await read()).state.annotations.find(item=>item.kind==='locus-sketch'));
  expect(sketch.points.length).toBeGreaterThan(2);expect(sketch.plane.quaternion).toHaveLength(4);expect(sketch.anchor.revision).toBeTruthy();
  const label=page.getByRole('button',{name:'Locus sketch',exact:true});await expect(label).toBeVisible();
  await page.getByRole('button',{name:'Orbit molecule',exact:true}).first().click();const beforeOrbit=await camera();
  await page.mouse.move(x+240,y+190);await page.mouse.down();await page.mouse.move(x+300,y+155,{steps:10});await page.mouse.up();
  await expect.poll(async()=>JSON.stringify((await camera()).quaternion)).not.toBe(JSON.stringify(beforeOrbit.quaternion));
  await expect(label).toBeVisible();const originalPosition=await label.boundingBox();
  await page.getByRole('button',{name:'Pan right',exact:true}).click();await expect(label).toBeVisible();
  await expect.poll(async()=>Math.abs((await label.boundingBox()).x-originalPosition.x)).toBeGreaterThan(5);
  await page.getByRole('button',{name:'Pan right',exact:true}).click();await expect(label).toHaveCount(0);
  expect((await read()).state.annotations.find(item=>item.id===sketch.id)).toEqual(sketch);
  await page.getByRole('button',{name:'Pan left',exact:true}).click();await page.getByRole('button',{name:'Pan left',exact:true}).click();await expect(label).toBeVisible();
  await expect.poll(async()=>Math.abs((await label.boundingBox()).x-originalPosition.x)).toBeLessThan(2);
  await expect.poll(()=>page.evaluate(({user,id})=>JSON.parse(localStorage.getItem(`biolens:resume:${user}:${id}`)||'null')?.view.center,{user:user.id,id:work.id})).toBeCloseTo(180,6);
  await expect(page.locator('.save-state')).toContainText('all changes saved');await page.reload();await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect(label).toBeVisible();
  const reopened=await read();expect(reopened.state.annotations.find(item=>item.id===sketch.id)).toEqual(sketch);expect(reopened.state.sequence).toBe(sequence);
  await label.click();const card=page.getByRole('article',{name:'Anchored feature details',exact:true});await expect(card).toBeVisible();await expect(card).toContainText('Locus sketch');
  await expect(card).toContainText(`${sketch.start+1}–${sketch.end} bp`);
  expect(reopened.events.filter(event=>event.type==='annotation')).toHaveLength(1);expect(reopened.events.filter(event=>event.type==='edit')).toEqual([]);expect(errors).toEqual([]);
});
