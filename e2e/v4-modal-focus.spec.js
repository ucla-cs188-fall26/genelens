import {test,expect} from '@playwright/test';
for(const layout of ['studio','immersive'])test(`${layout}: shared modals own focus and shortcuts without stealing deliberate child destinations`,async({page})=>{
 const {user}=await(await page.request.post('/api/auth/guest',{data:{}})).json();
 let work=await(await page.request.post('/api/workspaces',{data:{name:`Modal focus ${layout}`}})).json();
 async function command(type,payload){const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;}
 await command('load',{genome:'custom',chrom:'modal',start:0,sequence:'ACGT'.repeat(60),source:'SIMULATED',tracks:[]});
 await command('annotation',{kind:'pin',boundary:20,start:20,end:20,label:'Modal note'});const annotation=work.state.annotations[0].id;
 await command('edit',{start:0,end:1,sequence:'T'});const dna=work.state.sequence;
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,id:work.id,layout});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 const search=page.getByLabel('Search genome',{exact:true});
 async function palette(){await search.focus();await page.keyboard.press('Control+k');await expect(page.getByRole('dialog',{name:'Command palette',exact:true}).getByRole('button',{name:'Close dialog',exact:true})).toBeFocused();}
 await palette();await page.getByRole('button',{name:'Manage annotations',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Project annotations',exact:true}),close=dialog.getByRole('button',{name:'Close dialog',exact:true});
 await expect(close).toBeFocused();await page.keyboard.press('Shift+Tab');await expect(dialog.getByRole('button',{name:'Resize Project annotations',exact:true})).toBeFocused();await page.keyboard.press('Tab');await expect(close).toBeFocused();
 for(let i=0;i<16;i++){await page.keyboard.press('Tab');expect(await dialog.evaluate(node=>node.contains(document.activeElement))).toBe(true);}
 await close.focus();await page.keyboard.press('Control+z');await page.keyboard.press('Control+Shift+z');
 expect((await(await page.request.get(`/api/workspaces/${work.id}`)).json()).state.sequence).toBe(dna);
 const filter=dialog.getByLabel('Search annotations',{exact:true});await filter.fill('native undo');await filter.press('End');await page.keyboard.type('X');await page.keyboard.press('Control+z');await expect(filter).toHaveValue('native undo');await filter.fill('');
 await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(search).toBeFocused();
 await palette();await page.getByRole('button',{name:'Search genome',exact:true}).click();await expect(search).toBeFocused();await expect(page.getByRole('dialog')).toHaveCount(0);
 await palette();await page.locator('.modal-backdrop').click({position:{x:5,y:5}});await expect(page.getByRole('dialog')).toHaveCount(0);await expect(search).toBeFocused();
 await palette();await page.getByRole('button',{name:'Manage annotations',exact:true}).click();
 const row=dialog.locator('article').filter({has:page.getByLabel(`Rename annotation ${annotation}`,{exact:true})});await row.getByRole('button',{name:'Edit annotation text',exact:true}).click();
 await expect(page.getByLabel('Edit anchored annotation text',{exact:true})).toBeFocused();await page.getByRole('button',{name:'Close annotation editor',exact:true}).click();
 await palette();await page.getByRole('button',{name:'Personalized tutorial',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>!!document.activeElement?.closest('.tutorial-window'))).toBe(true);
 await page.getByRole('button',{name:'Close tutorial window',exact:true}).click();
 expect((await(await page.request.get(`/api/workspaces/${work.id}`)).json()).state.sequence).toBe(dna);
});
