import {test,expect} from '@playwright/test';

// Native UI coverage of the shared numeric draft, not owner/replay/reference
// acceptance. The failure below is an explicit HTTP rejection fixture; all
// successful mutations use the actual workspace event route and canonical DNA.
async function fixture(page,layout){
 const {user}=await(await page.request.post('/api/auth/guest',{data:{}})).json();
 let work=await(await page.request.post('/api/workspaces',{data:{name:`Endpoint surfaces ${layout}`}})).json();
 async function seed(type,payload){
  const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});
  expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;
 }
 // Match the existing interval-edit fixture: trusted provider rehydrates DNA.
 await seed('load',{genome:'hg38',chrom:'chr1',start:1000,sequence:'N'.repeat(240),source:'UCSC',tracks:[]});
 await seed('annotation',{kind:'highlight',label:'Surface interval',start:20,end:30,color:'#66dfb1',strand:'+'});
 await seed('view',{center:1050,span:100,sceneLevel:'sequence',dockOpen:false,strand:'+',camera:null,panel:'explore'});
 const original=structuredClone(work),id=work.state.annotations[0].id,errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/api/**/chromosomes',route=>route.fulfill({json:[{name:'chr1',size:100000}]}));
 await page.route('**/api/**/chromosome-overview**',route=>route.fulfill({json:{genome:'hg38',chrom:'chr1',size:100000,genes:[],bins:[]}}));
 await page.addInitScript(({user,id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');
  localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));
  localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
 },{user:user.id,id:work.id,layout});
 const ready=async()=>{
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 };
 await page.goto('/');await ready();
 const dialog=page.getByRole('dialog',{name:'Project annotations',exact:true});
 const scene=page.locator('.scene').getByRole('form',{name:`Edit interval ${id}`,exact:true});
 const manager=dialog.getByRole('form',{name:`Edit interval ${id}`,exact:true});
 async function open(){
  await page.locator('.studio-menu > summary').filter({hasText:/^Annotate$/}).click();
  await page.getByRole('button',{name:'Search and manage annotations',exact:true}).click();
  await expect(dialog).toBeVisible();return manager;
 }
 const close=()=>dialog.getByRole('button',{name:'Close dialog',exact:true}).click();
 async function inspect(){
  await open();await dialog.getByRole('button',{name:'Surface interval',exact:true}).click();
  await expect(dialog).toBeHidden();await expect(scene).toBeVisible();return scene;
 }
 const first=form=>form.getByLabel(`First base of annotation ${id}`,{exact:true});
 const last=form=>form.getByLabel(`Last base of annotation ${id}`,{exact:true});
 const pair=async(form,a,b)=>{await expect(first(form)).toHaveValue(a);await expect(last(form)).toHaveValue(b);};
 const read=async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok()).toBeTruthy();return response.json();};
 const updates=workspace=>workspace.events.filter(event=>event.type==='updateAnnotation'&&event.payload.id===id);
 return {original,id,errors,ready,dialog,scene,manager,open,close,inspect,first,last,pair,read,updates};
}

for(const layout of ['studio','immersive']){
 test(`${layout}: scene endpoint draft reaches manager and survives dialog close and reload without mutation`,async({page})=>{
  const f=await fixture(page,layout);await f.inspect();
  await f.first(f.scene).fill('22');await f.last(f.scene).fill('32');await f.pair(f.scene,'22','32');
  await f.open();await f.pair(f.manager,'22','32');await f.close();await f.pair(f.scene,'22','32');
  let current=await f.read();expect(f.updates(current)).toHaveLength(0);expect(current.state.annotations).toEqual(f.original.state.annotations);expect(current.state.sequence).toBe(f.original.state.sequence);
  await page.reload();await f.ready();await f.open();await f.pair(f.manager,'22','32');
  current=await f.read();expect(f.updates(current)).toHaveLength(0);expect(current.state.annotations).toEqual(f.original.state.annotations);
  await f.manager.getByRole('button',{name:'Discard endpoint draft',exact:true}).click();await f.pair(f.manager,'21','30');
  await f.close();await f.inspect();await f.pair(f.scene,'21','30');
  current=await f.read();expect(f.updates(current)).toHaveLength(0);expect(current.state.annotations).toEqual(f.original.state.annotations);expect(current.state.sequence).toBe(f.original.state.sequence);expect(f.errors).toEqual([]);
 });

 test(`${layout}: scene endpoint save locks manager until rejection and one real retry succeeds`,async({page})=>{
  const f=await fixture(page,layout);await f.inspect();
  await f.first(f.scene).fill('22');await f.last(f.scene).fill('32');
  const requests=[];let rejectFirst,releaseRetry;
  const failureGate=new Promise(resolve=>{rejectFirst=resolve;}),successGate=new Promise(resolve=>{releaseRetry=resolve;});
  const routePattern=`**/api/workspaces/${f.original.id}/events`;
  await page.route(routePattern,async route=>{
   const request=route.request(),payload=request.method()==='POST'?request.postDataJSON():null;
   if(payload?.type!=='updateAnnotation'||payload.payload?.id!==f.id){await route.continue();return;}
   requests.push(payload);
   if(requests.length===1){
    await failureGate;
    await route.fulfill({status:400,json:{error:'Endpoint transport fixture: rejected before server mutation'}});return;
   }
   if(requests.length===2){await successGate;const response=await route.fetch();await route.fulfill({response});return;}
   await route.continue();
  });
  try{
   await f.scene.getByRole('button',{name:'Save interval endpoints',exact:true}).click();await expect.poll(()=>requests.length).toBe(1);
   await f.open();await f.pair(f.manager,'22','32');
   await expect(f.first(f.manager)).toBeDisabled();await expect(f.last(f.manager)).toBeDisabled();
   await expect(f.manager.getByRole('button',{name:'Saving endpoints…',exact:true})).toBeDisabled();
   expect(requests).toHaveLength(1);expect(f.updates(await f.read())).toHaveLength(0);
   rejectFirst();await expect(f.first(f.manager)).toBeEnabled();await f.pair(f.manager,'22','32');
   await f.close();await expect(f.scene).toContainText('Endpoint transport fixture: rejected before server mutation');await f.pair(f.scene,'22','32');
   expect(requests).toHaveLength(1);expect(f.updates(await f.read())).toHaveLength(0);
   await f.open();await f.manager.getByRole('button',{name:'Save interval endpoints',exact:true}).click();await expect.poll(()=>requests.length).toBe(2);
   await expect(f.first(f.manager)).toBeDisabled();await expect(f.first(f.scene)).toBeDisabled();await f.pair(f.scene,'22','32');
   releaseRetry();
   await expect.poll(async()=>{const current=await f.read(),annotation=current.state.annotations.find(a=>a.id===f.id);return [annotation.start,annotation.end,f.updates(current).length];}).toEqual([21,32,1]);
   await expect(f.first(f.scene)).toBeEnabled();await f.pair(f.scene,'22','32');
   await expect(f.manager).toContainText('Endpoints saved');await f.pair(f.manager,'22','32');
   expect(requests).toHaveLength(2);expect(requests[0].id).not.toBe(requests[1].id);
   const current=await f.read();expect(f.updates(current)).toHaveLength(1);expect(current.state.sequence).toBe(f.original.state.sequence);expect(current.state.annotations[0].label).toBe('Surface interval');expect(f.errors).toEqual([]);
  }finally{rejectFirst();releaseRetry();await page.unroute(routePattern);}
 });
}
