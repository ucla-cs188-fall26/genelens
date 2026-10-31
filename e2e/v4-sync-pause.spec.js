import {test,expect} from '@playwright/test';

for(const layout of ['studio','immersive'])test(`${layout}: paused draft survives local typing and reload before deliberate resume`,async({page})=>{
 const json=async r=>{expect(r.ok(),await r.text()).toBeTruthy();return r.json();};
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await page.request.post('/api/workspaces',{data:{name:'Paused local draft'}}));
 const sequence='GCNN'+'ACGT'.repeat(23);
 for(const [type,payload] of [['load',{genome:'custom',chrom:'paused-draft',start:0,sequence,source:'SIMULATED',tracks:[]}],['view',{center:48,span:96,sceneLevel:'sequence',dockOpen:true}]])work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;
 const read=async()=>json(await page.request.get(`/api/workspaces/${work.id}`)),attempts=[],errors=[];let reject=true;
 page.on('pageerror',e=>errors.push(e.message));
 await page.route(`**/api/workspaces/${work.id}/events`,route=>{const body=route.request().postDataJSON();if(body.type!=='edit')return route.continue();attempts.push(body);return reject?route.fulfill({status:503,json:{error:'Fixture offline save'}}):route.continue();});
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(user)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:user,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},{user:user.id,id:work.id,layout});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 const dock=page.locator('.studio-bottom-dock'),editor=dock.getByRole('textbox',{name:'Edit DNA bases directly',exact:true}),draftRetry=dock.getByRole('button',{name:'Retry sync',exact:true});
 await editor.focus();await editor.press('Control+Home');await editor.press('Shift+ArrowRight');await editor.press('T');
 // This is the retained-DNA retry, distinct from the footer's pending-save retry.
 await expect(draftRetry).toBeVisible();
 await page.getByRole('button',{name:'Pause syncing',exact:true}).click();await expect(page.getByRole('button',{name:'Resume syncing',exact:true})).toBeVisible();
 const failedCount=attempts.length;
 await editor.focus();await editor.press('Control+Home');await editor.press('ArrowRight');await editor.press('Shift+ArrowRight');await editor.press('A');
 const intended='TA'+sequence.slice(2);await expect(editor).toHaveValue(intended);expect(attempts).toHaveLength(failedCount);
 reject=false;await page.reload();await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 await expect(page.getByRole('button',{name:'Resume syncing',exact:true})).toBeVisible();await expect(editor).toHaveValue(intended);
 // Exercise the actual reconnect listener while the persisted preference is paused.
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await expect(page.locator('.studio-statusbar')).toContainText('Syncing paused');
 expect((await read()).state.sequence).toBe(sequence);expect(attempts).toHaveLength(failedCount);
 await page.getByRole('button',{name:'Resume syncing',exact:true}).click();
 await expect.poll(async()=>(await read()).state.sequence).toBe('T'+sequence.slice(1));
 await expect(editor).toHaveValue(intended);
 await expect(draftRetry).toBeEnabled();await draftRetry.click();
 await expect.poll(async()=>(await read()).state.sequence).toBe(intended);
 const edits=(await read()).events.filter(e=>e.type==='edit');expect(edits).toHaveLength(2);expect(new Set(edits.map(e=>e.id)).size).toBe(2);
 const first=attempts.filter(e=>e.id===edits[0].id);expect(first.length).toBeGreaterThan(1);expect(new Set(first.map(e=>e.revision)).size).toBe(1);expect(errors).toEqual([]);
});
