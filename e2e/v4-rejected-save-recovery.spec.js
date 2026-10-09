import {test,expect} from '@playwright/test';

for(const layout of ['studio','immersive'])for(const kind of ['highlight','freehand'])test(`${layout}: permanently rejected ${kind} stays exportable until local archival`,async({page})=>{
 const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await page.request.post('/api/workspaces',{data:{name:'Rejected annotation recovery'}}));
 const sequence='ACGT'.repeat(24),status=kind==='highlight'?403:422;
 for(const [type,payload] of [['load',{genome:'custom',chrom:'rejected-save',start:0,sequence,source:'SIMULATED',tracks:[]}],['selection',{start:20,end:30}],['view',{center:48,span:96,sceneLevel:'sequence',dockOpen:false}]])work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;
 const read=async()=>json(await page.request.get(`/api/workspaces/${work.id}`)),attempts=[],errors=[];let rejectedId;
 page.on('pageerror',error=>errors.push(error.message));
 await page.route(`**/api/workspaces/${work.id}/events`,route=>{
  const body=route.request().postDataJSON();if(body.type!=='annotation')return route.continue();
  attempts.push(body);rejectedId??=body.id;
  return body.id===rejectedId?route.fulfill({status,json:{error:`Fixture permanent annotation rejection ${status}`}}):route.continue();
 });
 await page.addInitScript(({user,id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));
  localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
 },{user:user.id,id:work.id,layout});
 const records=prefix=>page.evaluate(({prefix,userId,workspaceId})=>Object.keys(localStorage).filter(key=>key.startsWith(prefix)).map(key=>JSON.parse(localStorage.getItem(key))).filter(entry=>entry.request.userId===userId&&entry.request.workspaceId===workspaceId),{prefix,userId:user.id,workspaceId:work.id});
 const pending=()=>records('biolens.recovery.v1:'),archived=()=>records('biolens.recovery-archive.v1:');
 const tool=async name=>{const menu=page.locator('.studio-menu').filter({has:page.locator('summary').filter({hasText:/^Annotate$/})});await menu.locator('summary').click();await menu.getByRole('button',{name,exact:true}).click();};
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 if(kind==='highlight'){
  await tool('Highlight interval');await page.getByLabel('Genomic annotation text',{exact:true}).fill('Rejected highlight');await page.getByRole('button',{name:'Save highlight',exact:true}).click();
 }else{
  await tool('Locus sketch');const box=await page.locator('.scene canvas').boundingBox();expect(box).toBeTruthy();
  await page.mouse.move(box.x+box.width*.48,box.y+box.height*.5);await page.mouse.down();await page.mouse.move(box.x+box.width*.52,box.y+box.height*.48,{steps:8});await page.mouse.up();
 }
 await expect.poll(async()=>(await pending())[0]?.status).toBe('rejected');
 const retained=(await pending())[0],original=attempts[0],footer=page.locator('footer.studio-statusbar');
 expect(retained.request).toEqual({workspaceId:work.id,userId:user.id,id:original.id,revision:original.revision,type:original.type,payload:original.payload});
 expect(original.payload.kind).toBe(kind==='highlight'?'highlight':'locus-sketch');if(kind==='freehand')expect(original.payload.points.length).toBeGreaterThan(1);
 await footer.getByRole('button',{name:'Review rejected saves',exact:true}).click();
 const modal=page.getByRole('dialog',{name:'Preserved edit proposals',exact:true}),article=modal.locator('article').filter({hasText:`Fixture permanent annotation rejection ${status}`});
 await expect(article.locator('pre')).toHaveText(JSON.stringify(original.payload,null,2));
 const downloadPromise=page.waitForEvent('download');await article.getByRole('button',{name:'Export proposal',exact:true}).click();
 const download=await downloadPromise,stream=await download.createReadStream(),chunks=[];expect(stream).toBeTruthy();for await(const chunk of stream)chunks.push(chunk);
 expect(JSON.parse(Buffer.concat(chunks).toString('utf8'))).toEqual(retained);
 await modal.getByRole('button',{name:'Close dialog',exact:true}).click();
 await page.reload();await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 await expect(footer.getByRole('button',{name:'Review rejected saves',exact:true})).toBeVisible();
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await expect(footer.getByRole('button',{name:'Review rejected saves',exact:true})).toBeVisible();
 expect((await pending())[0]).toEqual(retained);expect(attempts).toHaveLength(1);
 // Retain a second valid operation behind the rejected entry, using real UI.
 await footer.getByRole('button',{name:'Pause syncing',exact:true}).click();await tool('Highlight interval');
 await page.getByLabel('Genomic annotation text',{exact:true}).fill('Queued after rejection');await page.getByRole('button',{name:'Save highlight',exact:true}).click();
 await expect.poll(async()=>(await pending()).length).toBe(2);
 const queued=(await pending()).find(entry=>entry.request.id!==original.id);expect(queued.status).toBe('queued');
 await footer.getByRole('button',{name:'Resume syncing',exact:true}).click();await expect(footer.getByRole('button',{name:'Review rejected saves',exact:true})).toBeVisible();
 expect(attempts).toHaveLength(1);expect((await read()).state.annotations).toHaveLength(0);
 await footer.getByRole('button',{name:'Review rejected saves',exact:true}).click();
 await article.getByRole('button',{name:'Archive unapplied proposal locally',exact:true}).click();
 await expect.poll(async()=>(await read()).state.annotations.map(item=>item.label)).toEqual(['Queued after rejection']);
 await expect.poll(async()=>(await pending()).length).toBe(0);
 const archive=(await archived())[0];expect(archive.request).toEqual(retained.request);expect(archive.status).toBe('rejected');expect(archive.archivedAt).toEqual(expect.any(Number));
 expect(attempts.filter(attempt=>attempt.id===original.id)).toHaveLength(1);expect(attempts.filter(attempt=>attempt.id===queued.request.id)).toHaveLength(1);
 const final=await read();expect(final.state.sequence).toBe(sequence);expect(final.events.filter(event=>event.type==='annotation')).toHaveLength(1);expect(final.events.filter(event=>event.type==='edit')).toHaveLength(0);expect(errors).toEqual([]);
});
