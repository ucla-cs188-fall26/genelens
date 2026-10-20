import {test,expect} from '@playwright/test';

async function fixture(page,layout){
  const auth=await (await page.request.post('/api/auth/guest',{data:{}})).json();
  let work=await (await page.request.post('/api/workspaces',{data:{name:'Compound recovery acceptance'}})).json();
  const read=async()=> (await page.request.get(`/api/workspaces/${work.id}`)).json();
  const send=async(request,type,payload)=>{
    const current=await read(),response=await request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:current.revision,type,payload}});
    expect(response.ok(),await response.text()).toBeTruthy();return response.json();
  };
  await send(page.request,'load',{genome:'custom',chrom:'compound',start:0,sequence:'ACGT'.repeat(40),source:'SIMULATED',tracks:[]});
  await send(page.request,'view',{center:60,span:72,sceneLevel:'sequence',dockOpen:true});
  await page.addInitScript(({userId,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');if(layout)localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout}));},{userId:auth.user.id,layout});
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  return {id:work.id,user:auth.user,read,send};
}
async function editor(page){
  await page.locator('.studio-menu > summary').filter({hasText:/^Edit$/}).click();
  await page.getByRole('button',{name:'Edit DNA directly',exact:true}).click();
  return page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
}
async function collaborator(page,browser,fixture){
  const invite=await (await page.request.post(`/api/workspaces/${fixture.id}/invite`,{data:{role:'editor'}})).json();
  const context=await browser.newContext(),peer=await context.newPage();
  const auth=await (await peer.request.post('/api/auth/guest',{data:{}})).json();
  expect((await peer.request.post('/api/join',{data:{invite:invite.invite}})).ok()).toBeTruthy();
  await peer.addInitScript(()=>localStorage.setItem('biolens:hints-dismissed','1'));
  await peer.goto('/');await expect(peer.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  return {context,peer,user:auth.user};
}

test('two native edits survive a lost acknowledgment, write outage and reload without duplicate application',async({page})=>{
  const work=await fixture(page),input=await editor(page),original=(await work.read()).state.sequence;
  let release;const gate=new Promise(resolve=>release=resolve);const requests=[];
  await page.route('**/api/workspaces/*/events',async route=>{
    const body=route.request().postDataJSON();if(body.type!=='edit')return route.continue();
    requests.push(body);await gate;
    // The first operation reaches durable storage, but its HTTP acknowledgment
    // is lost. Later attempts remain unavailable until explicit reconnection.
    if(requests.length===1)await route.fetch();
    await route.abort('internetdisconnected');
  });
  await input.focus();await input.evaluate(node=>node.setSelectionRange(1,1));
  await input.pressSequentially('tg',{delay:10});
  const draft=original.slice(0,1)+'TG'+original.slice(1);
  await expect(input).toHaveValue(draft);await expect.poll(()=>requests.length).toBe(1);
  release();await expect(page.getByRole('button',{name:'Retry sync',exact:true})).toBeVisible();
  await page.reload();const restored=await editor(page);await expect(restored).toHaveValue(draft);
  await page.unroute('**/api/workspaces/*/events');
  await page.evaluate(()=>{window.dispatchEvent(new Event('online'));window.dispatchEvent(new Event('online'));});
  await expect.poll(async()=> (await work.read()).events.filter(event=>event.id===requests[0].id).length).toBe(1);
  await page.getByRole('button',{name:'Retry sync',exact:true}).click();
  await expect.poll(async()=> (await work.read()).state.sequence).toBe(draft);
  await page.reload();await expect(await editor(page)).toHaveValue(draft);
  const events=(await work.read()).events.filter(event=>event.type==='edit');
  expect(new Set(events.map(event=>event.id)).size).toBe(events.length);
  expect(events).toHaveLength(2);
});

test('offline overlapping edit stays an explicit conflict after reload with both draft and authoritative DNA intact',async({page,browser})=>{
  const work=await fixture(page),other=await collaborator(page,browser,work);
  try{
    const input=await editor(page),original=(await work.read()).state.sequence;
    await page.route('**/api/workspaces/*/events',route=>route.request().postDataJSON().type==='edit'?route.abort('internetdisconnected'):route.continue());
    await input.focus();await input.evaluate(node=>node.setSelectionRange(2,5));await input.pressSequentially('t');
    const proposal=original.slice(0,2)+'T'+original.slice(5);
    await expect(input).toHaveValue(proposal);await expect(page.getByRole('button',{name:'Retry sync',exact:true})).toBeVisible();
    await work.send(other.peer.request,'edit',{start:2,end:5,sequence:'GG'});
    const authoritative=(await work.read()).state.sequence;
    await page.reload();await expect(await editor(page)).toHaveValue(proposal);
    await page.unroute('**/api/workspaces/*/events');
    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    await expect.poll(async()=> (await work.read()).conflicts?.filter(conflict=>conflict.status==='open').length||0).toBe(1);
    expect((await work.read()).state.sequence).toBe(authoritative);
    await page.locator('.studio-menu > summary').filter({hasText:/^Edit$/}).click();
    await page.getByRole('button',{name:/Review edit conflicts/}).click();
    await expect(page.getByRole('button',{name:'Keep current DNA',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Keep current DNA',exact:true}).click();
    await expect.poll(async()=> (await work.read()).conflicts.filter(conflict=>conflict.status==='open').length).toBe(0);
    const resolved=await work.read();expect(resolved.state.sequence).toBe(authoritative);
    expect(resolved.conflicts[0].payload).toMatchObject({start:2,end:5,sequence:'T'});
    await page.reload();expect((await work.read()).state.sequence).toBe(authoritative);
  }finally{await other.context.close();}
});

for(const initialLayout of ['studio','immersive'])test(`${initialLayout}: explicit follow tracks peer camera, local selection pauses it, and reconnect rebases the exact local anchor`,async({page,browser})=>{
  const work=await fixture(page,initialLayout),other=await collaborator(page,browser,work);
  const saved=()=>page.evaluate(({user,id})=>JSON.parse(localStorage.getItem(`biolens:resume:${user}:${id}`)||'null'),{user:work.user.id,id:work.id});
  try{
    await expect(page.locator('.collaborator')).toHaveCount(2);
    await page.locator('.studio-menu > summary').filter({hasText:/^View$/}).click();
    await page.getByRole('button',{name:`Follow ${other.user.name}`,exact:true}).click();
    await expect(page.locator('.follow-status')).toContainText(other.user.name);
    await work.send(other.peer.request,'view',{center:120,span:48,sceneLevel:'sequence',strand:'+'});
    await expect.poll(async()=> (await saved())?.view.center).toBe(120);
    await expect.poll(async()=> (await saved())?.view.span).toBe(48);
    await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',initialLayout);
    // Local presentation changes must not relinquish the chosen peer camera.
    const layouts=page.getByRole('group',{name:'Workspace layout',exact:true});
    await layouts.getByRole('button',{name:'Immersive',exact:true}).click();
    await expect(page.locator('.app')).toHaveAttribute('data-layout','immersive');
    await expect(page.locator('.follow-status')).toContainText(other.user.name);
    await layouts.getByRole('button',{name:'Studio',exact:true}).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.app')).toHaveAttribute('data-layout','studio');
    await expect(page.locator('.follow-status')).toContainText(other.user.name);
    await page.locator('.studio-menu > summary').filter({hasText:/^View$/}).click();
    await page.getByRole('button',{name:'Immersive layout',exact:true}).click();
    await expect(page.locator('.app')).toHaveAttribute('data-layout','immersive');
    await page.locator('.studio-menu > summary').filter({hasText:/^View$/}).click();
    await page.getByRole('button',{name:'Studio layout',exact:true}).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.app')).toHaveAttribute('data-layout','studio');
    await expect(page.locator('.follow-status')).toContainText(other.user.name);
    await work.send(other.peer.request,'view',{center:124,span:48,sceneLevel:'sequence',strand:'+'});
    await expect.poll(async()=> (await saved())?.view.center).toBe(124);
    await page.keyboard.press('Tab');
    await expect(page.locator('.follow-status')).toContainText(other.user.name);
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.locator('.follow-status')).toContainText(other.user.name);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.locator('.follow-status').hover();
    await page.mouse.wheel(0,180);
    await expect(page.locator('.follow-status')).toContainText(other.user.name);
    await page.locator('.studio-menu > summary').filter({hasText:/^Tools$/}).click();
    await page.getByRole('button',{name:'Automatic local context',exact:true}).click();
    const contextPanel=page.getByRole('region',{name:'Automatic context controls',exact:true});
    await expect(contextPanel).toBeVisible();
    await contextPanel.hover();await page.mouse.wheel(0,180);
    await expect(page.locator('.follow-status')).toContainText(other.user.name);
    await contextPanel.getByRole('button',{name:'Close automatic context',exact:true}).click();
    await expect(page.locator('.follow-status')).toContainText(other.user.name);
    await work.send(other.peer.request,'view',{center:120,span:48,sceneLevel:'sequence',strand:'+'});
    await expect.poll(async()=> (await saved())?.view.center).toBe(120);
    await page.locator('.studio-menu > summary').filter({hasText:/^View$/}).click();
    await expect(page.locator('.follow-status')).toContainText(other.user.name);
    const frame=page.getByRole('group',{name:'View menu',exact:true}).getByRole('button',{name:'Frame opened DNA',exact:true});
    if(initialLayout==='studio')await frame.click();else{await frame.focus();await page.keyboard.press('Enter');}
    await expect(page.locator('.follow-status')).toHaveCount(0);
    await page.locator('.studio-menu > summary').filter({hasText:/^View$/}).click();
    await page.getByRole('button',{name:`Follow ${other.user.name}`,exact:true}).click();
    await work.send(other.peer.request,'view',{center:120,span:48,sceneLevel:'sequence',strand:'+'});
    await expect.poll(async()=> (await saved())?.view.center).toBe(120);
    const input=await editor(page);
    await input.focus();await input.evaluate(node=>node.setSelectionRange(10,14));await input.press('Shift');
    await expect(page.locator('.follow-status')).toHaveCount(0);
    await expect.poll(async()=> (await saved())?.range).toEqual({start:10,end:14});
    await work.send(other.peer.request,'view',{center:30,span:36,sceneLevel:'sequence'});
    await expect.poll(async()=> (await saved())?.revision).toBe((await work.read()).revision);
    expect((await saved()).view.center).toBe(120);
    await page.context().setOffline(true);
    await work.send(other.peer.request,'edit',{start:0,end:0,sequence:'C'});
    await page.context().setOffline(false);
    await expect.poll(async()=> (await saved())?.range).toEqual({start:11,end:15});
    expect((await saved()).view.center).toBe(120);
    await expect(page.locator('.follow-status')).toHaveCount(0);
  }finally{await page.context().setOffline(false);await other.context.close();}
});
