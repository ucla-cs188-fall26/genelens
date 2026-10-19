import {test,expect} from '@playwright/test';

for(const layout of ['studio','immersive']){
 test(`${layout}: an A restoration preview cannot restore B with the same head revision`,async({page})=>{
  const {user}=await(await page.request.post('/api/auth/guest',{data:{}})).json();
  async function create(name,sequence){
   let work=await(await page.request.post('/api/workspaces',{data:{name}})).json();
   const result=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:name,start:0,sequence,source:'SIMULATED restoration ownership fixture'}}});
   expect(result.ok(),await result.text()).toBeTruthy();return (await result.json()).workspace;
  }
  async function command(id,type,payload){
   const current=await(await page.request.get(`/api/workspaces/${id}`)).json();
   const response=await page.request.post(`/api/workspaces/${id}/events`,{data:{id:crypto.randomUUID(),revision:current.revision,type,payload}});
   expect(response.ok(),await response.text()).toBeTruthy();return (await response.json()).workspace;
  }
  const a=await create('Restoration A','ACGT'.repeat(30)),b=await create('Restoration B','TTGG');
  // Enough A history to select an earlier version while B can later be advanced
  // to exactly the same parent revision without borrowing any A event.
  for(let index=0;index<4;index++)await command(a.id,'view',{center:60,span:72,rotation:index*.01});
  await page.addInitScript(({user,id,layout})=>{
   localStorage.setItem('biolens:hints-dismissed','1');
   localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));
   localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  },{user:user.id,id:a.id,layout});
  await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);
  await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  // Establish the historical owner before the destination read. Entering
  // history AFTER starting a read intentionally retires that older intent.
  await page.getByRole('button',{name:'Version history',exact:true}).click();
  const slider=page.getByLabel('History revision',{exact:true});await slider.focus();await slider.press('Home');await slider.press('ArrowRight');await expect(slider).toHaveValue('1');
  await page.locator('.studio-menu > summary').filter({hasText:/^File$/}).click();
  await page.getByRole('button',{name:'Open workspace controls',exact:true}).click();
  const picker=page.getByLabel('Select workspace',{exact:true});await picker.focus();
  await expect(picker.locator(`option[value="${b.id}"]`)).toHaveCount(1);
  let release;const gate=new Promise(resolve=>{release=resolve;});let requested=false;
  const pattern=`**/api/workspaces/${b.id}`;
  await page.route(pattern,async route=>{if(route.request().method()==='GET'){requested=true;await gate;}await route.continue();});
  try{
   await picker.selectOption(b.id);await expect.poll(()=>requested).toBe(true);
   await page.getByRole('button',{name:'Close workspace controls',exact:true}).click();
   await expect(slider).toHaveValue('1');
   await page.getByRole('button',{name:'Restore this version',exact:true}).click();
   const preview=page.getByRole('dialog',{name:'Preview version restoration',exact:true});
   await expect(preview).toContainText('Workspace: Restoration A');
   await expect(preview.getByRole('button',{name:'Confirm restoration',exact:true})).toBeEnabled();
   const readout=await preview.textContent(),match=readout.match(/previewed at revision (\d+)/);expect(match).not.toBeNull();
   const parent=Number(match[1]);expect(parent).toBeLessThanOrEqual(16);
   let beforeB=await(await page.request.get(`/api/workspaces/${b.id}`)).json();
   const needed=parent-beforeB.revision;expect(needed).toBeGreaterThanOrEqual(0);
   for(let index=0;index<needed;index++)beforeB=await command(b.id,'view',{center:2,span:72});
   expect(beforeB.revision).toBe(parent);
   const response=page.waitForResponse(r=>r.request().method()==='GET'&&r.url().endsWith(`/workspaces/${b.id}`));release();await response;
   await expect(page.locator('.studio-project-name')).toHaveText('Restoration B');
   await expect(preview.getByRole('button',{name:'Confirm restoration',exact:true})).toBeDisabled();
   await expect(preview.getByRole('status')).toContainText('no longer current');
   // The preview remains explicitly about A, not a mixture of A's target and
   // B's live source counts. No restoration is silently dispatched to either.
   await expect(preview).toContainText('Workspace: Restoration A');
   await preview.getByRole('button',{name:'Cancel restoration',exact:true}).click();
   for(const original of [a,b]){
    const current=await(await page.request.get(`/api/workspaces/${original.id}`)).json();
    expect(current.state.sequence).toBe(original.state.sequence);
    expect(current.events.filter(event=>event.type==='restore')).toHaveLength(0);
   }
  }finally{release();await page.unroute(pattern);}
 });

 test(`${layout}: entering history retires an older workspace read without invalidating its current restoration preview`,async({page})=>{
  const {user}=await(await page.request.post('/api/auth/guest',{data:{}})).json();
  async function create(name,sequence){
   const work=await(await page.request.post('/api/workspaces',{data:{name}})).json();
   const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:name,start:0,sequence,source:'SIMULATED obsolete saved-read fixture'}}});
   expect(response.ok(),await response.text()).toBeTruthy();return (await response.json()).workspace;
  }
  const a=await create('Retained restoration A','ACGT'.repeat(30)),b=await create('Fresh destination B','TTGG');
  await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,id:a.id,layout});
  await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  async function picker(){await page.locator('.studio-menu > summary').filter({hasText:/^File$/}).click();await page.getByRole('button',{name:'Open workspace controls',exact:true}).click();return page.getByLabel('Select workspace',{exact:true})}
  const select=await picker();await select.focus();await expect(select.locator(`option[value="${b.id}"]`)).toHaveCount(1);
  let release;const gate=new Promise(resolve=>{release=resolve});let requested=false;const pattern=`**/api/workspaces/${b.id}`;
  await page.route(pattern,async route=>{if(route.request().method()==='GET'){requested=true;await gate}await route.continue()});
  try{
   await select.selectOption(b.id);await expect.poll(()=>requested).toBe(true);await page.getByRole('button',{name:'Close workspace controls',exact:true}).click();
   await page.getByRole('button',{name:'Version history',exact:true}).click();const slider=page.getByLabel('History revision',{exact:true});await slider.focus();await slider.press('Home');await slider.press('ArrowRight');await expect(slider).toHaveValue('1');
   await page.getByRole('button',{name:'Restore this version',exact:true}).click();const preview=page.getByRole('dialog',{name:'Preview version restoration',exact:true});await expect(preview).toContainText('Workspace: Retained restoration A');await expect(preview.getByRole('button',{name:'Confirm restoration',exact:true})).toBeEnabled();
   const response=page.waitForResponse(r=>r.request().method()==='GET'&&r.url().endsWith(`/workspaces/${b.id}`));release();await response;
   await expect(page.locator('.studio-project-name')).toHaveText('Retained restoration A');await expect(slider).toHaveValue('1');await expect(preview.getByRole('button',{name:'Confirm restoration',exact:true})).toBeEnabled();await expect(preview.getByRole('status')).toHaveCount(0);
   await preview.getByRole('button',{name:'Cancel restoration',exact:true}).click();await page.getByRole('button',{name:'Return to live',exact:true}).click();
   await page.unroute(pattern);const fresh=await picker();await fresh.focus();await fresh.selectOption(b.id);await expect(page.locator('.studio-project-name')).toHaveText('Fresh destination B');
   for(const original of [a,b]){const current=await(await page.request.get(`/api/workspaces/${original.id}`)).json();expect(current.state.sequence).toBe(original.state.sequence);expect(current.events.filter(event=>event.type==='restore')).toHaveLength(0)}
  }finally{release();await page.unroute(pattern)}
 });
}
