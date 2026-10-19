import {test,expect} from '@playwright/test';
async function setup(page,layout){
 const {user}=await(await page.request.post('/api/auth/guest',{data:{}})).json();
 async function create(name,sequence){let w=await(await page.request.post('/api/workspaces',{data:{name}})).json();const response=await page.request.post(`/api/workspaces/${w.id}/events`,{data:{id:crypto.randomUUID(),revision:w.revision,type:'load',payload:{genome:'custom',chrom:'sequence',start:0,sequence,source:'SIMULATED',tracks:[]}}});expect(response.ok(),await response.text()).toBeTruthy();return (await response.json()).workspace;}
 const a=await create(`Creation source A ${layout}`,'ACGT'.repeat(30)),b=await create(`Creation destination B ${layout}`,'GGGG');
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,id:a.id,layout});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 async function file(name){await page.locator('.studio-menu > summary').filter({hasText:/^File$/}).click();await page.getByRole('button',{name,exact:true}).click();}
 await file('Open workspace controls');const picker=page.getByLabel('Select workspace',{exact:true});await picker.focus();await expect(picker.locator(`option[value="${b.id}"]`)).toHaveCount(1);
 async function nextDestination(){await picker.selectOption(b.id);await expect(picker).toHaveValue(b.id);await page.locator('.studio-menu > summary').filter({hasText:/^Annotate$/}).click();await page.getByRole('button',{name:'Search and manage annotations',exact:true}).click();await expect(page.getByRole('dialog',{name:'Project annotations',exact:true})).toBeVisible();}
 return {a,b,picker,file,nextDestination};
}
for(const layout of ['studio','immersive']){
 test(`${layout}: bulk FASTA creation completes captured records without stealing newer workspace or modal`,async({page})=>{
  const f=await setup(page,layout),one=`one-${crypto.randomUUID()}`,two=`two-${crypto.randomUUID()}`;let release,issued=false;const gate=new Promise(resolve=>{release=resolve;});
  await page.route('**/api/workspaces',async route=>{if(route.request().method()==='POST'&&route.request().postDataJSON()?.name===one){issued=true;await gate;}await route.continue();});
  await f.file('New DNA workspace');const dialog=page.getByRole('dialog',{name:'Create a DNA sequence',exact:true});await dialog.getByLabel('New DNA sequence',{exact:true}).fill(`>${one}\nACGT\n>${two}\nTTAA`);await expect(dialog.getByRole('status')).toContainText('2 separate record(s)');await dialog.getByRole('button',{name:'Create workspace',exact:true}).click();await expect.poll(()=>issued).toBe(true);
  await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();await f.nextDestination();release();
  let records=[];await expect.poll(async()=>{const list=await(await page.request.get('/api/workspaces')).json();records=list.filter(w=>[one,two].includes(w.name));if(records.length!==2)return [];return Promise.all([one,two].map(async name=>{const w=records.find(w=>w.name===name);return (await(await page.request.get(`/api/workspaces/${w.id}`)).json()).state.sequence;}));}).toEqual(['ACGT','TTAA']);
  await expect(f.picker).toHaveValue(f.b.id);await expect(page.getByRole('dialog',{name:'Project annotations',exact:true})).toBeVisible();for(const w of records)await expect(f.picker.locator(`option[value="${w.id}"]`)).toHaveCount(1);
  expect((await(await page.request.get(`/api/workspaces/${f.a.id}`)).json()).state.sequence).toBe(f.a.state.sequence);expect((await(await page.request.get(`/api/workspaces/${f.b.id}`)).json()).state.sequence).toBe('GGGG');
 });
 test(`${layout}: completed explicit copy stays discoverable without replacing newer destination/modal`,async({page})=>{
  const f=await setup(page,layout);let release,issued=false;const gate=new Promise(resolve=>{release=resolve;});await page.route(`**/api/workspaces/${f.a.id}/copy`,async route=>{issued=true;await gate;await route.continue();});
  await f.file('Create my copy');await expect.poll(()=>issued).toBe(true);await f.nextDestination();const copied=page.waitForResponse(response=>response.request().method()==='POST'&&response.url().endsWith(`/workspaces/${f.a.id}/copy`));release();const response=await copied;expect(response.ok(),await response.text()).toBeTruthy();const copy=await response.json();
  await expect(f.picker.locator(`option[value="${copy.id}"]`)).toHaveCount(1);await expect(f.picker).toHaveValue(f.b.id);await expect(page.getByRole('dialog',{name:'Project annotations',exact:true})).toBeVisible();expect(copy.state.sequence).toBe(f.a.state.sequence);expect(copy.parentProject.id).toBe(f.a.id);expect((await(await page.request.get(`/api/workspaces/${f.b.id}`)).json()).state.sequence).toBe('GGGG');
 });
}
