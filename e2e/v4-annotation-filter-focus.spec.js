import {test,expect} from '@playwright/test';
for(const layout of ['studio','immersive'])test(`${layout}: filtered rename preserves active input and conflict controls until deliberate row exit`,async({page})=>{
 const {user}=await(await page.request.post('/api/auth/guest',{data:{}})).json();
 let work=await(await page.request.post('/api/workspaces',{data:{name:`Filtered rename ${layout}`}})).json();
 async function command(type,payload){
  const current=await(await page.request.get(`/api/workspaces/${work.id}`)).json();
  const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:current.revision,type,payload}});
  expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;
 }
 await command('load',{genome:'custom',chrom:'filter',start:0,sequence:'ACGT'.repeat(60),source:'SIMULATED',tracks:[]});
 await command('annotation',{kind:'pin',start:20,end:20,boundary:20,label:'Old unique label',color:'#66dfb1'});
 const id=work.state.annotations[0].id,read=async()=>(await page.request.get(`/api/workspaces/${work.id}`)).json(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout}));},{user:user.id,id:work.id,layout});
 await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 async function open(){await page.locator('.studio-menu > summary').filter({hasText:/^Annotate$/}).click();await page.getByRole('button',{name:'Search and manage annotations',exact:true}).click();}
 await open();const dialog=page.getByRole('dialog',{name:'Project annotations',exact:true}),search=dialog.getByLabel('Search annotations',{exact:true}),row=dialog.locator('article').filter({has:page.getByLabel(`Rename annotation ${id}`,{exact:true})}),input=row.getByLabel(`Rename annotation ${id}`,{exact:true});
 await search.fill('Old unique');await input.fill('Renamed outside filter');
 await input.press('Home');await input.press('ArrowRight');await input.press('Shift+ArrowRight');
 const original=await input.elementHandle();
 await expect.poll(async()=>(await read()).state.annotations.find(a=>a.id===id).label).toBe('Renamed outside filter');
 await expect(input).toBeFocused();expect(await input.evaluate((node,prior)=>node===prior,original)).toBe(true);
 expect(await input.evaluate(node=>[node.selectionStart,node.selectionEnd])).toEqual([1,2]);
 await expect(row).toContainText('Editing annotation — no longer matches the search');await input.press('X');
 await expect(input).toHaveValue('RXnamed outside filter');
 await expect.poll(async()=>(await read()).state.annotations.find(a=>a.id===id).label).toBe('RXnamed outside filter');
 await search.click();await expect(row).toHaveCount(0);await expect(search).toBeFocused();await expect(dialog).toContainText('Editing finished');
 await search.fill('RXnamed');
 // Hold/reject the local save before server mutation so a real accepted external
 // update creates a deterministic conflict, preserving the750ms save interval.
 let release;const gate=new Promise(resolve=>{release=resolve;});
 const pattern=`**/api/workspaces/${work.id}/events`;let held=false;
 await page.route(pattern,async route=>{const body=route.request().method()==='POST'?route.request().postDataJSON():null;if(body?.type==='updateAnnotation'&&body.payload?.id===id&&body.payload.label==='Local review draft'){held=true;await gate;await route.fulfill({status:400,json:{error:'Filter focus fixture: local rename rejected before mutation'}});return;}await route.continue();});
 try{
  await input.fill('Local review draft');await expect.poll(()=>held).toBe(true);
  await command('updateAnnotation',{id,label:'Remote changed label'});
  await expect(row).toContainText('Annotation changed remotely');await expect(input).toHaveValue('Local review draft');
  release();const discard=row.getByRole('button',{name:'Discard local annotation draft',exact:true});await expect(discard).toBeEnabled();await discard.focus();await expect(row).toBeVisible();await discard.click();
  await expect(input).toHaveValue('Remote changed label');await expect(row).toContainText('no longer matches the search');
  await search.click();await expect(row).toHaveCount(0);await search.fill('Remote changed');await expect(input).toHaveValue('Remote changed label');
  await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();await open();await expect(input).toHaveValue('Remote changed label');
  const current=await read();expect(current.state.sequence).toBe(work.state.sequence);expect(current.state.annotations.find(a=>a.id===id).label).toBe('Remote changed label');expect(current.events.filter(event=>event.type==='updateAnnotation'&&event.payload.id===id)).toHaveLength(3);expect(errors).toEqual([]);
 }finally{release();await page.unroute(pattern);}
});
