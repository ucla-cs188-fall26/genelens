import {test,expect} from '@playwright/test';

for(const layout of ['studio','immersive'])test(`${layout}: saved annotation card follows accepted label and boundary while pinned comparison remains a snapshot`,async({page})=>{
 const guest=await page.request.post('/api/auth/guest',{data:{}});expect(guest.ok()).toBeTruthy();const {user}=await guest.json();
 const created=await page.request.post('/api/workspaces',{data:{name:`Canonical annotation card ${layout}`}});expect(created.ok()).toBeTruthy();let work=await created.json();
 const read=async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
 async function command(type,payload){work=await read();const id=crypto.randomUUID(),revision=work.revision,response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id,revision,type,payload,compact:true}});expect(response.ok(),await response.text()).toBeTruthy();const ack=await response.json();expect(ack.event).toMatchObject({id,type,revision:revision+1});expect(ack.revision).toBe(revision+1);work=await read();return id;}
 const sequence='ACGT'.repeat(20);
 await command('load',{genome:'custom',chrom:'card-source',start:1000,sequence,source:'SIMULATED'});
 const id=await command('annotation',{kind:'pin',start:5,end:5,boundary:5,anchor:{kind:'boundary',boundary:5},label:'Original card note',color:'#66dfb1'});
 await command('view',{center:1010,span:80,sceneLevel:'sequence',camera:null});
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{[layout]:{dockOpen:false,tracksOpen:false}}}));},{user:user.id,id:work.id,layout});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 await page.locator('.scene-annotation-label').filter({hasText:'Original card note'}).click();
 const card=page.getByRole('article',{name:'Anchored feature details',exact:true});await expect(card.locator('header strong')).toHaveText('Original card note');await expect(card).toContainText('Boundary 5');await expect(page.locator('.studio-statusbar .save-state')).toContainText('all changes saved');
 // Real server update, observed through normal collaboration. No synthetic
 // records, fake journal, injected client state, or alternate ACK suppression.
 await command('updateAnnotation',{id,label:'Accepted renamed note',anchor:{kind:'boundary',boundary:35}});
 await expect(page.locator('.scene-annotation-label').filter({hasText:'Accepted renamed note'})).toBeVisible();
 await expect(card.locator('header strong')).toHaveText('Accepted renamed note');await expect(card).toContainText('Boundary 35');
 await card.getByRole('button',{name:'Focus',exact:true}).click();await expect(page.locator('.studio-statusbar .save-state')).toContainText('all changes saved');
 await expect.poll(async()=>(await read()).state.view.center).toBe(1035);
 await card.getByRole('button',{name:'Pin comparison',exact:true}).click();
 const pinned=page.getByRole('article',{name:'Pinned comparison details',exact:true});await expect(pinned.locator('header strong')).toHaveText('Accepted renamed note');await expect(pinned).toContainText('Boundary 35');await expect(page.locator('.studio-statusbar .save-state')).toContainText('all changes saved');
 // Focus above narrows the viewport around boundary35. Keep this later edit
 // inside that viewport: collaboration must not move the camera to reveal it.
 const focusedView=(await read()).state.view;
 expect(focusedView.center-focusedView.span/2).toBeLessThan(1040);expect(focusedView.center+focusedView.span/2).toBeGreaterThan(1040);
 await command('updateAnnotation',{id,label:'Later canonical note',anchor:{kind:'boundary',boundary:40}});
 await expect(page.locator('.scene-annotation-label').filter({hasText:'Later canonical note'})).toBeVisible();await expect(pinned.locator('header strong')).toHaveText('Accepted renamed note');await expect(pinned).toContainText('Boundary 35');
 const final=await read();expect(final.state.view.center).toBe(focusedView.center);expect(final.state.view.span).toBe(focusedView.span);expect(final.state.sequence).toBe(sequence);expect(final.state.annotations).toHaveLength(1);expect(final.state.annotations[0]).toMatchObject({id,label:'Later canonical note',start:40,end:40});
});
