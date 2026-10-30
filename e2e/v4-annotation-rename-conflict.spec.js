import {test,expect} from '@playwright/test';

for(const layout of ['studio','immersive'])test(`${layout}: mounted annotation rename follows clean remote labels and retains conflicting local text`,async({page})=>{
 const {user}=await(await page.request.post('/api/auth/guest',{data:{}})).json();
 let work=await(await page.request.post('/api/workspaces',{data:{name:`Rename conflict ${layout}`}})).json();
 async function command(type,payload){
  const current=await(await page.request.get(`/api/workspaces/${work.id}`)).json();
  const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:current.revision,type,payload}});
  expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;
 }
 await command('load',{genome:'custom',chrom:'rename',start:0,sequence:'ACGT'.repeat(60),source:'SIMULATED',tracks:[]});
 await command('annotation',{kind:'highlight',start:20,end:30,label:'Original',color:'#66dfb1'});
 const id=work.state.annotations[0].id;
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,id:work.id,layout});
 await page.goto('/');
 await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 await page.locator('.studio-menu > summary').filter({hasText:/^Annotate$/}).click();
 await page.getByRole('button',{name:'Search and manage annotations',exact:true}).click();
 const manager=page.getByRole('region',{name:'Project annotations',exact:true});
 await manager.locator('article').filter({has:page.getByRole('button',{name:'Original',exact:true})}).getByRole('button',{name:'Edit details',exact:true}).click();
 const row=manager.locator('article').filter({has:page.getByLabel(`Rename annotation ${id}`,{exact:true})});
 const input=row.getByLabel(`Rename annotation ${id}`,{exact:true});
 const readLabel=async()=>{const current=await(await page.request.get(`/api/workspaces/${work.id}`)).json();return current.state.annotations.find(a=>a.id===id).label;};
 await expect(input).toHaveCount(1);
 const inputBox=await input.boundingBox(),dialogBox=await page.getByRole('dialog',{name:'Project annotations',exact:true}).boundingBox();expect(inputBox).not.toBeNull();expect(dialogBox).not.toBeNull();expect(inputBox.x).toBeGreaterThanOrEqual(dialogBox.x);expect(inputBox.y).toBeGreaterThanOrEqual(dialogBox.y);expect(inputBox.x+inputBox.width).toBeLessThanOrEqual(dialogBox.x+dialogBox.width);expect(inputBox.y+inputBox.height).toBeLessThanOrEqual(dialogBox.y+dialogBox.height);
 await expect(input).toHaveValue('Original');
 await command('updateAnnotation',{id,label:'Remote clean'});
 await expect(input).toHaveCount(1);
 await expect(input).toHaveValue('Remote clean');
 let renameRequests=0;page.on('request',request=>{if(request.method()==='POST'&&request.url().endsWith(`/workspaces/${work.id}/events`)){const body=request.postDataJSON();if(body.type==='updateAnnotation')renameRequests++;}});
 await input.focus();await manager.getByLabel('Search annotations',{exact:true}).focus();
 expect(renameRequests).toBe(0);expect(await readLabel()).toBe('Remote clean');
 // Send the remote update immediately after typing; retain the editor's
 // original 750ms automatic-save deadline and all conflict assertions.
 await input.fill('My conflicting rename');
 await command('updateAnnotation',{id,label:'Remote conflict'});
 await expect(row.getByLabel('Current saved annotation text',{exact:true})).toHaveValue('Remote conflict');
 await expect(input).toHaveValue('My conflicting rename');
 await manager.getByLabel('Search annotations',{exact:true}).focus();
 await row.getByRole('button',{name:'Discard local annotation draft',exact:true}).click();
 await expect(input).toHaveValue('Remote conflict');
 expect(await readLabel()).toBe('Remote conflict');
});
