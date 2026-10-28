import {test,expect} from '@playwright/test';

// Actual trusted pointer input; the existing camera diagnostic only projects
// world coordinates. It never supplies a hit, changes selection or writes DNA.
async function setup(page,layout,signal=false){
  const {user}=await (await page.request.post('/api/auth/guest',{data:{}})).json();
  let work=await (await page.request.post('/api/workspaces',{data:{name:`Exact scene targets ${layout}`}})).json();
  const tracks=signal?[{id:'zero-versus-missing',kind:'conservation',type:'bigWig',label:'Synthetic zero and unavailable evidence',source:'User import',status:'partial',units:'fixture units',missingIntervals:[{start:112,end:114}],features:[{id:'measured-zero',name:'Measured zero fixture',start:104,end:106,value:0},{id:'missing-value',name:'Unavailable fixture',start:112,end:114,value:null}]}]:[];
  for(const [type,payload] of [['load',{genome:'custom',chrom:'exact-targets',start:0,sequence:'ACGT'.repeat(60),source:'SIMULATED',tracks}],['view',{center:105,span:36,sceneLevel:'sequence',dockOpen:false,camera:{position:[0,0,28],target:[0,0,0]}}]]){
    const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});
    expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;
  }
  await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,id:work.id,layout});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));await page.goto('/');
  const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  return {canvas,errors,read:async()=>(await page.request.get(`/api/workspaces/${work.id}`)).json()};
}
async function projected(canvas,point){
  let result;await expect.poll(async()=>{
    result=await canvas.evaluate((node,point)=>{const detail={point};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));const rect=node.getBoundingClientRect(),p=detail.snapshot?.projected;return p?{x:rect.left+(p[0]+1)*rect.width/2,y:rect.top+(1-p[1])*rect.height/2,inside:Math.abs(p[0])<1&&Math.abs(p[1])<1,settled:Math.abs(detail.snapshot.aspect-rect.width/rect.height)<1e-6}:null;},point);
    return !!result?.inside&&result.settled;
  }).toBe(true);return result;
}
for(const layout of ['studio','immersive']){
  test(`A07 ${layout}: numeric keyboard and actual 3D pointer place the identical boundary105 anchor`,async({page})=>{
    const fixture=await setup(page,layout);await page.getByRole('button',{name:'Pin between bases',exact:true}).first().click();
    const tools=page.getByRole('region',{name:'Exact genomic tools'});
    await tools.getByRole('spinbutton',{name:'Pin boundary',exact:true}).fill('105');
    await tools.getByRole('textbox',{name:'Genomic annotation text',exact:true}).fill('Numeric keyboard 105');
    await tools.focus();await tools.press('Enter');
    await expect.poll(async()=>(await fixture.read()).state.annotations.length).toBe(1);
    const numeric=(await fixture.read()).state.annotations[0];
    expect(numeric).toMatchObject({start:105,end:105,anchor:{kind:'boundary',boundary:105,domain:'project'}});
    expect(numeric.label).toBe('Numeric keyboard 105');
    await expect(tools.getByRole('textbox',{name:'Genomic annotation text',exact:true})).toHaveValue('Numeric keyboard 105');
    // Original Ct48WzP2 failure used [0,1.99,0], underneath the newly placed
    // numeric pin's HTML label. Use the clear inter-base gap instead: x=0
    // remains exactly boundary105. Require actual canvas ownership, not a
    // synthetic forwarded click or an assertion relaxed to a nearby boundary.
    const point=await projected(fixture.canvas,[0,0,0]);
    expect(await fixture.canvas.evaluate((node,point)=>document.elementFromPoint(point.x,point.y)===node,point)).toBe(true);
    await page.mouse.click(point.x,point.y);
    await expect.poll(async()=>(await fixture.read()).state.annotations.length).toBe(2);
    const after=await fixture.read(),pointer=after.state.annotations[1];
    expect(pointer).toMatchObject({start:105,end:105});
    // Outer strand is optional in both persisted records; the stable anchor
    // (including its strand) must still compare in full below.
    expect(pointer.strand).toBe(numeric.strand);
    expect(pointer.anchor).toEqual(numeric.anchor);
    expect(pointer.label).toBe(numeric.label);
    expect(pointer.presentation.worldPoint[0]).toBeCloseTo(0,8);
    expect(after.state.sequence).toBe('ACGT'.repeat(60));expect(after.events.filter(event=>event.type==='edit')).toEqual([]);expect(fixture.errors).toEqual([]);
    // Prepared text is local preparation, retained through closing and a new
    // deliberate focused-preview keyboard placement; it is not cleared by earlier ACKs.
    await tools.getByRole('textbox',{name:'Genomic annotation text',exact:true}).fill('Next prepared note');
    await tools.getByRole('button',{name:'Close exact tools',exact:true}).click();
    await page.getByRole('button',{name:'Pin between bases',exact:true}).first().click();
    await expect(tools.getByRole('textbox',{name:'Genomic annotation text',exact:true})).toHaveValue('Next prepared note');
    await tools.getByRole('spinbutton',{name:'Pin boundary',exact:true}).fill('106');
    await expect(page.locator('.scene-pin-preview')).toContainText('Between 106 and 107');
    await page.getByLabel('Pin boundary preview',{exact:true}).focus();await page.getByLabel('Pin boundary preview',{exact:true}).press('Enter');
    await expect.poll(async()=>(await fixture.read()).state.annotations.length).toBe(3);
    const keyboard=(await fixture.read()).state.annotations[2];expect(keyboard).toMatchObject({start:106,end:106,label:'Next prepared note'});
    await expect(tools.getByRole('textbox',{name:'Genomic annotation text',exact:true})).toHaveValue('Next prepared note');
    await tools.getByRole('button',{name:'Discard prepared note',exact:true}).click();
    await expect(tools.getByRole('textbox',{name:'Genomic annotation text',exact:true})).toHaveValue('');
    expect((await fixture.read()).state.annotations).toHaveLength(3);
  });
  test(`A13 ${layout}: raycast picking retains measured zero and never turns a missing signal into zero`,async({page})=>{
    const fixture=await setup(page,layout,true),card=page.getByRole('article',{name:'Anchored feature details',exact:true});
    // TrackInstances' row0 baseline is y=-3; zero has a small nonzero pickable
    // height and a box front face at z=.325. Null records have no value geometry.
    const zero=await projected(fixture.canvas,[0,-3,.325]);await page.mouse.click(zero.x,zero.y);
    await expect(card).toContainText('Measured zero fixture');await expect(card.getByText('Value: 0',{exact:true})).toBeVisible();
    await card.getByRole('button',{name:'Close feature card',exact:true}).click();await expect(card).toHaveCount(0);
    const missing=await projected(fixture.canvas,[(113-105)/36*22,-3,.325]);
    await page.mouse.move(missing.x,missing.y);await page.mouse.click(missing.x,missing.y);
    await page.waitForTimeout(350); // Existing hover disclosure has a 300ms stillness delay.
    // No tooltip at all is the correct absent-hit case too (Ct48WzP2).
    await expect(card).toHaveCount(0);await expect(page.locator('.molecule-tooltip').filter({hasText:'Measured zero fixture'})).toHaveCount(0);
    // Re-pick zero to prove this is active hit testing, not a disabled renderer.
    await page.mouse.click(zero.x,zero.y);await expect(card).toContainText('Measured zero fixture');await expect(card.getByText('Value: 0',{exact:true})).toBeVisible();
    const after=await fixture.read();expect(after.state.tracks[0].features.map(feature=>feature.value)).toEqual([0,null]);expect(after.state.tracks[0].missingIntervals).toEqual([{start:112,end:114}]);
    expect(after.state.sequence).toBe('ACGT'.repeat(60));expect(after.events.filter(event=>['edit','annotation'].includes(event.type))).toEqual([]);expect(fixture.errors).toEqual([]);
  });
}
