import {test,expect} from '@playwright/test';

async function setup(page,layout){
 const guest=await page.request.post('/api/auth/guest',{data:{}});expect(guest.ok()).toBeTruthy();const {user}=await guest.json();
 const created=await page.request.post('/api/workspaces',{data:{name:`Auth continuity ${layout}`}});expect(created.ok()).toBeTruthy();let work=await created.json();
 async function command(type,payload){const current=await(await page.request.get(`/api/workspaces/${work.id}`)).json(),response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:current.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;return work;}
 await command('load',{genome:'custom',chrom:'auth-sequence',start:0,sequence:'ACGT'.repeat(20),source:'SIMULATED'});
 await command('view',{center:40,span:80,sceneLevel:'sequence',dockOpen:false});
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,id:work.id,layout});
 return {user,command,get work(){return work;},async read(){return (await page.request.get(`/api/workspaces/${work.id}`)).json();},async open(){await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');}};
}
for(const layout of ['studio','immersive'])test(`${layout}: switching accounts restores private resume position in the same shared workspace`,async({page,request})=>{
 const f=await setup(page,layout),email=`shared-resume-${crypto.randomUUID()}@example.test`,password='Private resume password 123';
 const registration=await request.post('/api/auth/register',{data:{name:'Second shared researcher',email,password}});expect(registration.ok()).toBeTruthy();const {user:other}=await registration.json();
 const invitation=await page.request.post(`/api/workspaces/${f.work.id}/invite`,{data:{role:'editor'}});expect(invitation.ok()).toBeTruthy();const {invite}=await invitation.json();
 expect((await request.post('/api/join',{data:{invite}})).ok()).toBeTruthy();
 await f.open();
 const snapshot={revision:f.work.revision,sequenceRevision:f.work.state.sequenceRevision.id,genome:'custom',chrom:'auth-sequence',start:0,browseLocation:null,range:{start:50,end:55},selected:null,view:{center:60,span:24,sceneLevel:'sequence'}};
 await page.evaluate(({userId,workspaceId,layout,snapshot})=>{
  localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId}));
  localStorage.setItem(`biolens:resume:${userId}:${workspaceId}`,JSON.stringify(snapshot));
  localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout}));
 },{userId:other.id,workspaceId:f.work.id,layout,snapshot});
 await page.getByRole('button',{name:'Account',exact:true}).click();const dialog=page.getByRole('dialog');
 await dialog.locator('.auth-tabs').getByRole('button',{name:'Sign in',exact:true}).click();
 await dialog.getByLabel('Email',{exact:true}).fill(email);await dialog.getByLabel('Password',{exact:true}).fill(password);
 await dialog.locator('button[type="submit"]').click();
 await expect.poll(async()=>(await(await page.request.get('/api/auth/me')).json()).user?.id).toBe(other.id);
 await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);
 await expect.poll(()=>page.evaluate(({userId,workspaceId})=>{
  const saved=JSON.parse(localStorage.getItem(`biolens:resume:${userId}:${workspaceId}`));return {center:saved.view.center,span:saved.view.span,range:saved.range};
 },{userId:other.id,workspaceId:f.work.id})).toEqual({center:60,span:24,range:{start:50,end:55}});
 // Wait for the application's debounced write, not merely the seeded value.
 await expect.poll(()=>page.evaluate(({userId,workspaceId})=>JSON.parse(localStorage.getItem(`biolens:resume:${userId}:${workspaceId}`)).unresolvedTarget,{userId:other.id,workspaceId:f.work.id})).toBe(null);
 const persisted=await page.evaluate(({userId,workspaceId})=>JSON.parse(localStorage.getItem(`biolens:resume:${userId}:${workspaceId}`)),{userId:other.id,workspaceId:f.work.id});
 expect(persisted.view.center).toBe(60);expect(persisted.view.span).toBe(24);expect(persisted.range).toEqual({start:50,end:55});
 const current=await f.read();expect(current.id).toBe(f.work.id);expect(current.state.sequence).toBe(f.work.state.sequence);
});
async function manager(page){await page.locator('.studio-menu > summary').filter({hasText:/^Annotate$/}).click();await page.getByRole('button',{name:'Search and manage annotations',exact:true}).click();return page.getByRole('dialog',{name:'Project annotations',exact:true});}
for(const layout of ['studio','immersive']){
 test(`${layout}: real login cookie is reconciled after close/reopen without clearing newer credentials or reopening the old workspace`,async({page,request})=>{
  const f=await setup(page,layout),email=`auth-${crypto.randomUUID()}@example.test`,password='Auth test password 123';
  const registered=await request.post('/api/auth/register',{data:{name:'Other account',email,password}});expect(registered.ok(),await registered.text()).toBeTruthy();const {user:other}=await registered.json();
  const created=await request.post('/api/workspaces',{data:{name:'Verified account destination'}});expect(created.ok()).toBeTruthy();const b=await created.json();
  const loaded=await request.post(`/api/workspaces/${b.id}/events`,{data:{id:crypto.randomUUID(),revision:b.revision,type:'load',payload:{genome:'custom',chrom:'B',start:0,sequence:'GGGG',source:'SIMULATED'}}});expect(loaded.ok()).toBeTruthy();
  await f.open();const oldCookies=await page.context().cookies();await page.getByRole('button',{name:'Account',exact:true}).click();let dialog=page.getByRole('dialog');await dialog.locator('.auth-tabs').getByRole('button',{name:'Sign in',exact:true}).click();await dialog.getByLabel('Email',{exact:true}).fill(email);await dialog.getByLabel('Password',{exact:true}).fill(password);
  let release,issued=0,submitted;const gate=new Promise(resolve=>{release=resolve;});await page.route('**/api/auth/login',async route=>{issued++;submitted=route.request().postDataJSON();await gate;await route.continue();});
  await dialog.locator('button[type="submit"]').click();await expect.poll(()=>issued).toBe(1);await expect(page.locator('.scene canvas')).toHaveCount(0);
  await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();await page.getByRole('button',{name:'Account',exact:true}).click();dialog=page.getByRole('dialog');await dialog.getByLabel('Email',{exact:true}).fill('newer-draft@example.test');await expect(dialog.locator('button[type="submit"]')).toBeDisabled();
  release();await expect.poll(async()=>(await(await page.request.get('/api/auth/me')).json()).user?.id).toBe(other.id);
  await expect(dialog.getByLabel('Email',{exact:true})).toHaveValue('newer-draft@example.test');await expect(page.getByLabel('Select verified workspace',{exact:true}).locator(`option[value="${b.id}"]`)).toHaveCount(1);
  expect(submitted).toEqual({name:'',email,password});expect(issued).toBe(1);expect(await page.context().cookies()).not.toEqual(oldCookies);
  await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();await page.getByLabel('Select verified workspace',{exact:true}).selectOption(b.id);await expect(page.locator('.studio-project-name')).toHaveText('Verified account destination');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 });
 test(`${layout}: real guest registration restores fresh head and retained numeric draft under the same actor`,async({page})=>{
  const f=await setup(page,layout);await f.command('annotation',{kind:'highlight',start:2,end:8,label:'Unsaved endpoint fixture',color:'#66dfb1'});const id=f.work.state.annotations[0].id;
  await f.open();let dialog=await manager(page);await dialog.getByLabel(`First base of annotation ${id}`,{exact:true}).fill('4');await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();
  const oldCookies=await page.context().cookies();await page.getByRole('button',{name:'Account',exact:true}).click();dialog=page.getByRole('dialog');await dialog.getByLabel('Your name',{exact:true}).fill('Registered researcher');await dialog.getByLabel('Email',{exact:true}).fill(`register-${crypto.randomUUID()}@example.test`);await dialog.getByLabel('Password',{exact:true}).fill('Registration password 123');
  let release,issued=0;const gate=new Promise(resolve=>{release=resolve;});await page.route('**/api/auth/register',async route=>{issued++;await gate;await route.continue();});await dialog.locator('button[type="submit"]').click();await expect.poll(()=>issued).toBe(1);await expect(page.locator('.scene canvas')).toHaveCount(0);
  await f.command('edit',{start:0,end:1,sequence:'T'});release();await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  const verified=(await(await page.request.get('/api/auth/me')).json()).user;expect(verified.id).toBe(f.user.id);expect(verified.guest).toBe(false);expect(await page.context().cookies()).not.toEqual(oldCookies);expect(issued).toBe(1);
  dialog=await manager(page);await expect(dialog.getByLabel(`First base of annotation ${id}`,{exact:true})).toHaveValue('4');await expect(dialog.getByRole('button',{name:'Apply reviewed endpoint draft',exact:true})).toBeVisible();
  const current=await f.read();expect(current.state.sequence).toBe('TCGT'+'ACGT'.repeat(19));expect(current.state.annotations.find(a=>a.id===id).start).toBe(2);await expect(page.locator('.studio-project-name')).toHaveText(`Auth continuity ${layout}`);
 });
}
