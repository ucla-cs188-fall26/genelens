import {test,expect} from '@playwright/test';

for(const layout of ['studio','immersive'])test(`${layout}: personalized tutorial previews local setup, preserves work and stays usable beside the scene`,async({page})=>{
  const {user}=await (await page.request.post('/api/auth/guest',{data:{}})).json();
  const created=await (await page.request.post('/api/workspaces',{data:{name:'Tutorial acceptance'}})).json();
  const load=await page.request.post(`/api/workspaces/${created.id}/events`,{data:{id:crypto.randomUUID(),revision:created.revision,type:'load',payload:{genome:'custom',chrom:'tutorial',start:0,sequence:'ACGT'.repeat(40),source:'SIMULATED',tracks:[]}}});
  expect(load.ok(),await load.text()).toBeTruthy();
  await page.addInitScript(({userId,workspaceId,layout})=>{
    localStorage.setItem('biolens:hints-dismissed','1');
    localStorage.setItem('biolens:resume:'+userId,JSON.stringify({workspaceId}));
    localStorage.setItem('biolens:layout:'+userId,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  },{userId:user.id,workspaceId:created.id,layout});
  await page.goto('/');
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  const scientific=[];
  page.on('request',request=>{if(request.method()==='POST'&&/\/api\/(?:optimize\/|workspaces\/[^/]+\/(?:research\/|train$|generate$|alphafold\/(?:jobs|similarity)$))/.test(new URL(request.url()).pathname))scientific.push(request.url());});
  const before=await (await page.request.get(`/api/workspaces/${created.id}`)).json();
  await page.getByText('Help',{exact:true}).click();
  await page.getByRole('button',{name:'Personalized tutorial',exact:true}).click();
  const guide=page.getByRole('region',{name:'Personalized BioLens tutorial',exact:true});
  await expect(guide).toBeVisible();
  await guide.getByRole('radio',{name:'Intermediate',exact:true}).check();
  await guide.getByRole('checkbox',{name:'Edit DNA and inspect consequences',exact:true}).check();
  await guide.getByRole('checkbox',{name:'Prepare primers or guides',exact:true}).check();
  await guide.getByRole('button',{name:'Preview setup',exact:true}).click();
  await expect(guide).toContainText('Keep current layout');
  await expect(guide).toContainText('Sequence dock: open');
  await guide.getByRole('button',{name:'Apply setup and start guide',exact:true}).click();
  await expect(guide).toContainText('Resolve the editing target');
  // Real DOM keyboard ownership: a tutorial button must not operate a retained
  // genomic pin preview. Adds assertions inside the same two layout cases.
  await page.getByRole('button',{name:'Pin between bases',exact:true}).click();
  const pinBoundary=page.getByRole('spinbutton',{name:'Pin boundary',exact:true});
  await pinBoundary.fill('3');
  await expect(page.locator('.scene-pin-preview')).toContainText('Between 3 and 4');
  const beforeKeyboard=await (await page.request.get(`/api/workspaces/${created.id}`)).json();
  await guide.getByRole('button',{name:'Replay guide',exact:true}).focus();
  for(const key of ['ArrowLeft','ArrowRight','PageUp','PageDown','f','n','Home','Enter'])await page.keyboard.press(key);
  await expect(page.locator('.scene-pin-preview')).toContainText('Between 3 and 4');
  await expect(pinBoundary).toHaveValue('3');
  const afterKeyboard=await (await page.request.get(`/api/workspaces/${created.id}`)).json();
  expect(afterKeyboard.state.annotations).toEqual(beforeKeyboard.state.annotations);
  expect(afterKeyboard.state.view).toEqual(beforeKeyboard.state.view);
  // Native Close activation must not bubble into local Enter-to-place handling.
  await page.getByRole('button',{name:'Close exact tools',exact:true}).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region',{name:'Exact genomic tools',exact:true})).toHaveCount(0);
  const afterExactClose=await (await page.request.get(`/api/workspaces/${created.id}`)).json();
  expect(afterExactClose.state.annotations).toEqual(beforeKeyboard.state.annotations);
  await page.getByRole('button',{name:'Orbit molecule',exact:true}).click();
  await page.getByText('File',{exact:true}).click();
  await page.getByRole('button',{name:'Import sequence, tracks or project',exact:true}).click();
  const importDialog=page.getByRole('dialog',{name:'Import into BioLens',exact:true});
  await expect(importDialog).toBeVisible();
  await expect(page.locator('.tutorial-window')).toHaveAttribute('inert','');
  await expect(page.locator('.tutorial-window')).toHaveAttribute('aria-hidden','true');
  const overlap=await page.evaluate(()=>{
    const guide=document.querySelector('.tutorial-window').getBoundingClientRect(),modal=document.querySelector('.modal-backdrop').getBoundingClientRect();
    const x=(Math.max(guide.left,modal.left)+Math.min(guide.right,modal.right))/2,y=(Math.max(guide.top,modal.top)+Math.min(guide.bottom,modal.bottom))/2;
    return !!document.elementFromPoint(x,y)?.closest('.modal-backdrop');
  });expect(overlap).toBe(true);
  await page.keyboard.press('Tab');
  expect(await page.evaluate(()=>!!document.activeElement?.closest('.tutorial-window'))).toBe(false);
  await importDialog.getByRole('button',{name:'Close dialog',exact:true}).click();
  await expect(guide).toBeVisible();await expect(guide).toContainText('Resolve the editing target');
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  await expect(page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Minimize tutorial',exact:true}).click();
  await expect(guide).toBeHidden();
  // The guide is nonmodal: ordinary workspace controls remain reachable.
  await expect(page.getByRole('button',{name:'Select DNA in 3D',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'Expand tutorial',exact:true}).click();
  await guide.getByRole('button',{name:'Next step',exact:true}).click();
  await expect(guide).toContainText('Edit and inspect');
  await guide.getByRole('button',{name:'Replay guide',exact:true}).click();
  await expect(guide).toContainText('Resolve the editing target');
  await page.getByRole('button',{name:'Close tutorial window',exact:true}).click();
  await page.keyboard.press('Control+k');
  await page.getByRole('button',{name:'Personalized tutorial',exact:true}).click();
  await expect(guide.getByRole('radio',{name:'Intermediate',exact:true})).toBeChecked();
  await expect(guide.getByRole('checkbox',{name:'Prepare primers or guides',exact:true})).toBeChecked();
  const alternate=layout==='studio'?'immersive':'studio';
  await guide.getByRole('combobox',{name:'Workspace layout',exact:true}).selectOption(alternate);
  await guide.getByRole('button',{name:'Preview setup',exact:true}).click();
  await guide.getByRole('button',{name:'Apply setup and start guide',exact:true}).click();
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',alternate);
  const after=await (await page.request.get(`/api/workspaces/${created.id}`)).json();
  for(const field of ['sequence','annotations','tracks','overlays'])expect(after.state[field]).toEqual(before.state[field]);
  const scientificEvents=workspace=>workspace.events.filter(event=>['edit','annotation','track','analysis','batch','load'].includes(event.type));
  expect(scientificEvents(after)).toEqual(scientificEvents(before));
  expect(scientific).toEqual([]);
  // Retain an actual failed local edit while a later setup asks to close its dock.
  await page.route(`**/api/workspaces/${created.id}/events`,async route=>{
    if(route.request().postDataJSON()?.type==='edit')await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Tutorial draft retention fixture'})});
    else await route.continue();
  });
  await page.getByRole('button',{name:'Minimize tutorial',exact:true}).click();
  const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
  const draft='T'+(await editor.inputValue()).slice(1);await editor.fill(draft);
  await page.getByRole('button',{name:'Expand tutorial',exact:true}).click();
  await guide.getByRole('button',{name:'Reset tutorial choices',exact:true}).click();
  await guide.getByRole('checkbox',{name:'Explore loci and evidence',exact:true}).check();
  await guide.getByRole('button',{name:'Preview setup',exact:true}).click();
  await expect(guide).toContainText('Sequence dock: closed');
  await guide.getByRole('button',{name:'Apply setup and start guide',exact:true}).click();
  await expect(editor).toBeVisible();await expect(editor).toHaveValue(draft);
});
