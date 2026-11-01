import {test,expect} from '@playwright/test';

// A22: actual authenticated users, native editor actions, persisted server undo
// and WebSocket delivery. No mocked DNA, undo responses or collaboration traffic.
// This is author-aware undo coverage, not a claim of complete conflict resolution.
async function json(response){expect(response.ok(),await response.text()).toBeTruthy();return response.json();}
async function preferences(page,user,layout,workspaceId){
  await page.addInitScript(({id,layout,workspaceId})=>{
    localStorage.setItem('biolens:hints-dismissed','1');
    localStorage.setItem(`biolens:resume:${id}`,JSON.stringify({workspaceId}));
    localStorage.setItem(`biolens:layout:v2:${encodeURIComponent(id)}:${encodeURIComponent(workspaceId)}`,JSON.stringify({schema:'biolens-workspace-layout/2',actorId:id,workspaceId,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));
  },{id:user.id,layout,workspaceId});
}
async function open(page,layout){
  await page.goto('/');
  await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
  if(!await editor.isVisible())await page.getByRole('button',{name:'Toggle sequence dock',exact:true}).click();
  await expect(editor).toBeVisible();return editor;
}
async function replace(page,editor,start,end,text){
  await editor.focus();await editor.evaluate((node,{start,end})=>node.setSelectionRange(start,end),{start,end});
  // One native insertion event, not fill(full DNA), so the inverse has the
  // intended precise range and cannot accidentally overlap the whole document.
  await page.keyboard.insertText(text);
  await expect(page.locator('.save-state')).toContainText('all changes saved');
}
async function undo(page,id){
  await page.locator('.studio-menu > summary').filter({hasText:/^Edit$/}).click();
  const response=page.waitForResponse(response=>new URL(response.url()).pathname===`/api/workspaces/${id}/undo`&&response.request().method()==='POST');
  await page.getByRole('button',{name:/^Undo my last change/}).click();
  return response;
}

for(const layout of ['studio','immersive'])for(const overlap of [false,true]){
  test(`A22 ${layout}: own undo ${overlap?'refuses a collaborator overlap without changing DNA':'preserves the collaborator disjoint edit'}`,async({page,browser,baseURL})=>{
    const alice=(await json(await page.request.post('/api/auth/guest',{data:{}}))).user;
    const work=await json(await page.request.post('/api/workspaces',{data:{name:`A22 ${layout} ${overlap?'overlap':'disjoint'}`}}));
    const read=async()=>json(await page.request.get(`/api/workspaces/${work.id}`));
    for(const [type,payload] of [
      ['load',{genome:'custom',chrom:'author-undo',start:0,sequence:'AACCGG',source:'SIMULATED',tracks:[]}],
      ['view',{center:3,span:12,sceneLevel:'sequence',dockOpen:true,camera:null}],
    ]){
      const current=await read();await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:current.revision,type,payload}}));
    }
    const invitation=await json(await page.request.post(`/api/workspaces/${work.id}/invite`,{data:{role:'editor'}}));
    const context=await browser.newContext({baseURL,viewport:{width:1440,height:1000}});
    try{
      const peer=await context.newPage(),bob=(await json(await peer.request.post('/api/auth/guest',{data:{}}))).user;
      expect(bob.id).not.toBe(alice.id);
      await json(await peer.request.post('/api/join',{data:{invite:invitation.invite}}));
      const errors=[],scientific=[];
      for(const client of [page,peer]){
        client.on('pageerror',error=>errors.push(error.message));
        client.on('request',request=>{if(request.method()==='POST'&&/\/api\/(?:optimize\/|workspaces\/[^/]+\/(?:research\/|train$|generate$|alphafold\/(?:jobs|similarity)$))/.test(new URL(request.url()).pathname))scientific.push(request.url());});
      }
      await preferences(page,alice,layout,work.id);await preferences(peer,bob,layout,work.id);
      const first=await open(page,layout),second=await open(peer,layout);
      await expect(page.locator('.collaborator')).toHaveCount(2);
      await expect(peer.locator('.collaborator')).toHaveCount(2);
      await expect(first).toHaveValue('AACCGG');await expect(second).toHaveValue('AACCGG');
      await replace(page,first,1,2,'TT');
      await expect.poll(async()=>(await read()).state.sequence).toBe('ATTCCGG');
      await expect(second).toHaveValue('ATTCCGG');
      await replace(peer,second,overlap?1:6,overlap?2:7,overlap?'C':'A');
      const combined=overlap?'ACTCCGG':'ATTCCGA';
      await expect.poll(async()=>(await read()).state.sequence).toBe(combined);
      await expect(first).toHaveValue(combined);await expect(second).toHaveValue(combined);
      const before=await read(),edits=before.events.filter(event=>event.type==='edit');
      expect(edits).toHaveLength(2);
      expect(edits[0]).toMatchObject({userId:alice.id,payload:{start:1,end:2,sequence:'TT'}});
      expect(edits[1]).toMatchObject({userId:bob.id,payload:{start:overlap?1:6,end:overlap?2:7,sequence:overlap?'C':'A'}});
      const response=await undo(page,work.id),body=await response.json();
      if(overlap){
        expect(response.status()).toBe(409);expect(body.error).toMatch(/collaborator/i);
        await expect(page.locator('.toast.error[role="alert"]')).toContainText(/collaborator/i);
        const after=await read();expect(after.revision).toBe(before.revision);expect(after.events).toEqual(before.events);
        expect(after.state.sequence).toBe(combined);
        await expect(first).toHaveValue(combined);await expect(second).toHaveValue(combined);
      }else{
        expect(response.status()).toBe(200);
        expect(body.event).toMatchObject({userId:alice.id,undoOf:edits[0].id,type:'edit',payload:{start:1,end:3,sequence:'A'}});
        await expect.poll(async()=>(await read()).state.sequence).toBe('AACCGA');
        await expect(first).toHaveValue('AACCGA');await expect(second).toHaveValue('AACCGA');
        const after=await read();expect(after.revision).toBe(before.revision+1);
        expect(after.events).toHaveLength(before.events.length+1);
        expect(after.events.slice(0,-1)).toEqual(before.events);
        expect(after.events.filter(event=>event.undoOf)).toHaveLength(1);
      }
      expect(scientific).toEqual([]);expect(errors).toEqual([]);
    }finally{await context.close();}
  });
}
