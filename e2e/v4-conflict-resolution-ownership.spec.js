import {test,expect} from '@playwright/test';

for(const layout of ['studio','immersive']){
 test(`${layout}: late A conflict resolution remains durable without taking over B`,async({page})=>{
  const {user}=await(await page.request.post('/api/auth/guest',{data:{}})).json();
  async function create(name,sequence){
   const created=await(await page.request.post('/api/workspaces',{data:{name}})).json();
   const response=await page.request.post(`/api/workspaces/${created.id}/events`,{data:{id:crypto.randomUUID(),revision:created.revision,type:'load',payload:{genome:'custom',chrom:name,start:0,sequence,source:'SIMULATED conflict ownership fixture'}}});
   expect(response.ok(),await response.text()).toBeTruthy();return (await response.json()).workspace;
  }
  const a=await create('Conflict A','ACGT'.repeat(24)),b=await create('Conflict B','CCCC');
  const edit=await page.request.post(`/api/workspaces/${a.id}/events`,{data:{id:crypto.randomUUID(),revision:a.revision,type:'edit',payload:{start:1,end:3,sequence:'TT'}}});
  expect(edit.ok(),await edit.text()).toBeTruthy();
  // A genuine stale overlapping edit creates the server proposal. No forged
  // conflict array, successful response, or internal App state is injected.
  const stale=await page.request.post(`/api/workspaces/${a.id}/events`,{data:{id:crypto.randomUUID(),revision:a.revision,type:'edit',payload:{start:1,end:3,sequence:'GG'}}});
  expect(stale.status()).toBe(409);const rejected=await stale.json(),conflict=rejected.conflict;
  expect(conflict.status).toBe('open');const authoritativeA=rejected.workspace.state.sequence;
  await page.addInitScript(({user,id,layout})=>{
   localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));
   localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout}));
  },{user:user.id,id:a.id,layout});
  await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);
  await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  await page.locator('.studio-menu > summary').filter({hasText:/^Edit$/}).click();
  await page.getByRole('button',{name:/Review edit conflicts/}).click();
  const dialog=page.getByRole('dialog',{name:'Preserved edit proposals',exact:true});await expect(dialog).toBeVisible();
  let release;const gate=new Promise(resolve=>{release=resolve;});let durable=false;
  const path=`**/api/workspaces/${a.id}/conflicts/${conflict.id}/resolve`;
  await page.route(path,async route=>{const response=await route.fetch();expect(response.ok(),await response.text()).toBeTruthy();durable=true;await gate;await route.fulfill({response});});
  try{
   await dialog.getByRole('button',{name:'Keep current DNA',exact:true}).click();await expect.poll(()=>durable).toBe(true);
   await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();
   await page.locator('.studio-menu > summary').filter({hasText:/^File$/}).click();
   await page.getByRole('button',{name:'Open workspace controls',exact:true}).click();
   const picker=page.getByLabel('Select workspace',{exact:true});await picker.focus();await expect(picker.locator(`option[value="${b.id}"]`)).toHaveCount(1);
   await picker.selectOption(b.id);await expect(page.locator('.studio-project-name')).toHaveText('Conflict B');
   const acknowledged=page.waitForResponse(response=>response.url().endsWith(`/workspaces/${a.id}/conflicts/${conflict.id}/resolve`));
   release();const response=await acknowledged;await response.finished();
   // Observe after response processing/render opportunities, not merely while
   // the first response headers have arrived and an old handler is still waiting.
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   await expect(page.locator('.studio-project-name')).toHaveText('Conflict B');await expect(picker).toHaveValue(b.id);
   const currentA=await(await page.request.get(`/api/workspaces/${a.id}`)).json(),currentB=await(await page.request.get(`/api/workspaces/${b.id}`)).json();
   expect(currentA.conflicts.find(item=>item.id===conflict.id).status).toBe('resolved');expect(currentA.state.sequence).toBe(authoritativeA);
   expect(currentB.state.sequence).toBe(b.state.sequence);expect(currentB.events.filter(event=>event.type==='conflictResolution')).toHaveLength(0);
  }finally{release();await page.unroute(path);}
 });
}
