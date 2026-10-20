import {test,expect} from '@playwright/test';

// Real workspace/event/undo routes and native annotation/menu controls. Setup
// records are SIMULATED; no browser-state injection or model applyAction oracle.
for(const layout of ['studio','immersive'])test(`${layout}: resolved annotation Delete Undo Redo Undo preserves status and exact saved metadata across reload`,async({page})=>{
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();
 const created=await page.request.post('/api/workspaces',{data:{name:`Resolved annotation undo ${layout}`}});expect(created.ok()).toBeTruthy();let work=await created.json();
 const read=async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok()).toBeTruthy();return response.json();};
 async function setup(type,payload){const current=await read(),response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:current.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;}
 const sequence='ACGT'.repeat(24);
 await setup('load',{genome:'custom',chrom:'resolved-undo',start:1000,sequence,source:'SIMULATED',tracks:[]});
 await setup('annotation',{kind:'highlight',start:20,end:30,strand:'-',label:'Resolved hidden source note',color:'#b789c5',provenance:{engine:'SIMULATED',source:{genome:'custom',chrom:'resolved-undo',start:1000,sequenceLength:sequence.length}}});
 const id=work.state.annotations[0].id,source=structuredClone(work.state),errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(({userId,workspaceId,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout}));},{userId:user.id,workspaceId:work.id,layout});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 const manager=page.getByRole('dialog',{name:'Project annotations',exact:true}),row=manager.locator('article').filter({has:page.getByLabel(`Rename annotation ${id}`,{exact:true})});
 async function open(){await page.locator('.studio-menu > summary').filter({hasText:/^Annotate$/}).click();await page.getByRole('button',{name:'Search and manage annotations',exact:true}).click();await expect(manager).toBeVisible();}
 async function close(){await manager.getByRole('button',{name:'Close dialog',exact:true}).click();await expect(manager).toBeHidden();}
 await open();await row.getByRole('button',{name:'Hide',exact:true}).click();await expect.poll(async()=>(await read()).state.annotations[0].hidden).toBe(true);
 await row.getByRole('button',{name:'Resolve',exact:true}).click();await expect.poll(async()=>(await read()).state.annotations[0].status).toBe('resolved');
 const original=structuredClone((await read()).state.annotations[0]);expect(original).toMatchObject({start:20,end:30,status:'resolved',hidden:true,color:'#b789c5',anchor:{domain:'project',assembly:'custom',contig:'resolved-undo',strand:'-'}});
 async function assertRestored(){
  await expect.poll(async()=>(await read()).state.annotations).toEqual([original]);
  await expect(row.getByLabel(`Rename annotation ${id}`,{exact:true})).toHaveValue(original.label);
  await expect(row.getByRole('button',{name:'Reopen',exact:true})).toBeVisible();await expect(row.getByRole('button',{name:'Show',exact:true})).toBeVisible();await expect(row.getByLabel(`Color annotation ${id}`,{exact:true})).toHaveValue(original.color);await expect(row).toContainText('Project 21–30');
 }
 async function historyCommand(redo){
  await close();await page.locator('.studio-menu > summary').filter({hasText:/^Edit$/}).click();
  const pending=page.waitForResponse(response=>response.request().method()==='POST'&&new URL(response.url()).pathname===`/api/workspaces/${work.id}/undo`);
  await page.getByRole('button',{name:redo?/^Redo my change/:/^Undo my last change/}).click();const response=await pending;expect(response.ok(),await response.text()).toBeTruthy();await response.finished();await open();
 }
 await row.getByRole('button',{name:'Delete',exact:true}).click();await expect.poll(async()=>(await read()).state.annotations.length).toBe(0);await expect(row).toHaveCount(0);
 await historyCommand(false);await assertRestored();
 await page.reload();await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await open();await assertRestored();
 await historyCommand(true);await expect.poll(async()=>(await read()).state.annotations.length).toBe(0);await expect(row).toHaveCount(0);
 await historyCommand(false);await assertRestored();
 await page.reload();await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await open();await assertRestored();
 const saved=await read();expect(saved.state.sequence).toBe(source.sequence);expect(saved.state.reference).toBe(source.reference);expect(saved.state.sequenceRevision).toEqual(source.sequenceRevision);expect(saved.state.tracks).toEqual(source.tracks);expect(saved.state.deletedAnnotations.some(note=>note.id===id)).toBe(false);
 const lifecycle=saved.events.filter(event=>['annotation','updateAnnotation','removeAnnotation','restoreAnnotation'].includes(event.type));expect(lifecycle.map(event=>event.type)).toEqual(['annotation','updateAnnotation','updateAnnotation','removeAnnotation','restoreAnnotation','removeAnnotation','restoreAnnotation']);
 for(const event of lifecycle.filter(event=>event.type==='removeAnnotation'))expect(event.inverse).toEqual({type:'restoreAnnotation',payload:{id,restoreStatus:'resolved'}});
 for(const event of lifecycle.filter(event=>event.type==='restoreAnnotation'))expect(event.payload.restoreStatus).toBe('resolved');
 expect(saved.events.filter(event=>event.type==='edit')).toEqual([]);expect(errors).toEqual([]);
});
