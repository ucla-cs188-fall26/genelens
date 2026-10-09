import {test,expect} from '@playwright/test';

async function create(api,name,sequence){
  const work=await (await api.post('/api/workspaces',{data:{name}})).json();
  const response=await api.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:name,start:0,sequence,source:'SIMULATED',tracks:[]}}});expect(response.ok(),await response.text()).toBeTruthy();return (await response.json()).workspace;
}
for(const mode of ['studio','immersive'])test(`${mode}: invitation beats another workspace resume; resize, collaborator and graphics loss preserve chosen layout`,async({page,browser},testInfo)=>{
  await page.request.post('/api/auth/guest',{data:{}});const invited=await create(page.request,'invited-destination','GATTACA'.repeat(14));
  const {invite}=await (await page.request.post(`/api/workspaces/${invited.id}/invite`,{data:{role:'editor'}})).json();
  const context=await browser.newContext({baseURL:testInfo.project.use.baseURL,viewport:{width:1440,height:1000}});
  try{
    const {user}=await (await context.request.post('/api/auth/guest',{data:{}})).json();const previous=await create(context.request,'previous-resume','ACGT'.repeat(24));
    const key='biolens:layout:'+user.id;
    await context.addInitScript(({userId,previous,mode})=>{
      localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+userId,JSON.stringify({workspaceId:previous.id}));
      localStorage.setItem('biolens:resume:'+userId+':'+previous.id,JSON.stringify({revision:previous.revision,genome:'custom',chrom:'previous-resume',view:{center:12,span:24},range:{start:2,end:8}}));
      localStorage.setItem('biolens:layout:'+userId,JSON.stringify({layout:mode,arrangements:{studio:{dockOpen:false,panelWidths:{inspector:360}},immersive:{dockOpen:false,panelWidths:{inspector:320}}}}));
    },{userId:user.id,previous,mode});
    const entry=await context.newPage(),errors=[],scientific=[],socketFrames=[];
    entry.on('pageerror',error=>errors.push(error.message));entry.on('request',request=>{if(request.method()==='POST'&&/\/api\/(?:optimize\/|workspaces\/[^/]+\/(?:research\/|train$|generate$|alphafold\/(?:jobs|similarity)$))/.test(new URL(request.url()).pathname))scientific.push(request.url());});
    entry.on('websocket',socket=>socket.on('framereceived',event=>{try{socketFrames.push(JSON.parse(String(event.payload)));}catch{}}));
    await entry.goto('/?invite='+invite);await expect(entry.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await expect(entry.locator('[data-layout]')).toHaveAttribute('data-layout',mode);
    await expect.poll(()=>entry.evaluate(id=>JSON.parse(localStorage.getItem('biolens:resume:'+id)).workspaceId,user.id)).toBe(invited.id);
    expect(new URL(entry.url()).searchParams.has('invite')).toBe(false);
    const workspace=entry.getByRole('combobox',{name:'Select workspace',exact:true});if(!await workspace.isVisible())await entry.getByRole('button',{name:'Toggle navigation',exact:true}).click();
    // Destination must also be represented in the selector, not just accepted
    // internally while an obsolete pre-join list still displays another owner.
    await expect(workspace).toHaveValue(invited.id);
    const saved=()=>entry.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
    const stable=await saved();
    await entry.setViewportSize({width:1000,height:760});await expect(entry.locator('[data-layout]')).toHaveAttribute('data-layout',mode);
    await entry.getByRole('button',{name:'Optimization studio',exact:true}).click();await expect(entry.locator('#solver-input')).toBeVisible();await entry.getByRole('button',{name:'Close tool panel',exact:true}).click();
    const before=await (await page.request.get(`/api/workspaces/${invited.id}`)).json(),eventId=crypto.randomUUID();
    const response=await page.request.post(`/api/workspaces/${invited.id}/events`,{data:{id:eventId,revision:before.revision,type:'view',payload:{center:35,span:48,sceneLevel:'sequence'}}});expect(response.ok(),await response.text()).toBeTruthy();
    await expect.poll(()=>socketFrames.some(frame=>JSON.stringify(frame).includes(eventId))).toBe(true);
    await expect(entry.locator('[data-layout]')).toHaveAttribute('data-layout',mode);expect((await saved()).layout).toBe(mode);
    // Exercise the actual browser WebGL loss path, not only dispatching the
    // application's recovery event or asserting that a canvas stayed mounted.
    const lost=await entry.locator('.scene canvas').evaluate(canvas=>{const gl=canvas.getContext('webgl2')||canvas.getContext('webgl');const extension=gl?.getExtension('WEBGL_lose_context');if(!extension)return false;extension.loseContext();return true;});expect(lost,'Browser must expose WEBGL_lose_context for this acceptance case').toBe(true);
    await expect(entry.getByRole('alert').filter({hasText:'Graphics are unavailable'})).toBeVisible();await expect(entry.getByRole('textbox',{name:'Edit DNA bases directly',exact:true})).toBeVisible();
    await expect(entry.locator('[data-layout]')).toHaveAttribute('data-layout',mode);const final=await saved();expect(final.layout).toBe(mode);expect(final.arrangements[mode].dockOpen).toBe(false);expect(final.arrangements[mode].panelWidths).toEqual(stable.arrangements[mode].panelWidths);
    const current=await (await context.request.get(`/api/workspaces/${invited.id}`)).json();expect(current.state.sequence).toBe(invited.state.sequence);expect(current.events.filter(event=>['edit','analysis'].includes(event.type))).toEqual([]);expect((await (await context.request.get(`/api/workspaces/${previous.id}`)).json()).state).toEqual(previous.state);expect(scientific).toEqual([]);expect(errors).toEqual([]);
  }finally{await context.close();}
});
