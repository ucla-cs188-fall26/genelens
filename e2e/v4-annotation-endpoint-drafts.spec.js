import {test,expect} from '@playwright/test';
for(const layout of ['studio','immersive'])test(`${layout}: unsaved numeric annotation endpoints survive remote reanchor and explicit review`,async({page})=>{
 const {user}=await(await page.request.post('/api/auth/guest',{data:{}})).json();
 let work=await(await page.request.post('/api/workspaces',{data:{name:`Endpoint draft ${layout}`}})).json();
 async function command(type,payload){
  const current=await(await page.request.get(`/api/workspaces/${work.id}`)).json();
  const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:current.revision,type,payload}});
  expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;
 }
 await command('load',{genome:'custom',chrom:'endpoints',start:0,sequence:'ACGT'.repeat(60),source:'SIMULATED',tracks:[]});
 await command('annotation',{kind:'highlight',start:20,end:30,label:'Endpoint draft',color:'#66dfb1'});
 const id=work.state.annotations[0].id;
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,id:work.id,layout});
 await page.goto('/');
 await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
 await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 async function open(){await page.locator('.studio-menu > summary').filter({hasText:/^Annotate$/}).click();await page.getByRole('button',{name:'Search and manage annotations',exact:true}).click();}
 await open();
 const form=page.getByRole('form',{name:`Edit interval ${id}`,exact:true}),first=page.getByLabel(`First base of annotation ${id}`,{exact:true}),last=page.getByLabel(`Last base of annotation ${id}`,{exact:true});
 await expect(first).toHaveValue('21');await first.fill('22');
 const updates=events=>events.filter(event=>event.type==='updateAnnotation'&&event.payload.id===id).length;
 const before=updates(work.events);
 await command('updateAnnotation',{id,anchor:{...work.state.annotations[0].anchor,start:40,end:50}});
 await expect(form).toContainText('Current saved bases: 41–50');
 await expect(first).toHaveValue('22');await expect(last).toHaveValue('30');
 await expect(form.getByRole('button',{name:'Save interval endpoints',exact:true})).toBeDisabled();
 let current=await(await page.request.get(`/api/workspaces/${work.id}`)).json();expect(updates(current.events)).toBe(before+1);
 await page.getByRole('button',{name:'Close dialog',exact:true}).click();
 await open();await expect(first).toHaveValue('22');await expect(last).toHaveValue('30');
 await form.getByRole('button',{name:'Apply reviewed endpoint draft',exact:true}).click();
 await expect.poll(async()=>{current=await(await page.request.get(`/api/workspaces/${work.id}`)).json();const a=current.state.annotations.find(a=>a.id===id);return [a.start,a.end];}).toEqual([21,30]);
 expect(updates(current.events)).toBe(before+2);expect(current.state.annotations.find(a=>a.id===id).label).toBe('Endpoint draft');
});
