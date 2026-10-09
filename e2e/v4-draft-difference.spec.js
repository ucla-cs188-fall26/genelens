import {test,expect} from '@playwright/test';

for(const layout of ['studio','immersive'])test(`${layout}: failed local draft differences remain separate from acknowledged history`,async({page})=>{
 const readJson=async r=>{expect(r.ok(),await r.text()).toBeTruthy();return r.json();};
 const {user}=await readJson(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await readJson(await page.request.post('/api/workspaces',{data:{name:'Draft difference review'}}));
 const sequence='GCNN'+'ACGT'.repeat(23);
 for(const [type,payload] of [['load',{genome:'custom',chrom:'draft-difference',start:0,sequence,source:'SIMULATED',tracks:[]}],['view',{center:48,span:96,sceneLevel:'sequence',dockOpen:true}]])work=(await readJson(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;
 const baseRevision=work.revision,read=async()=>readJson(await page.request.get(`/api/workspaces/${work.id}`));
 let reject=true;const attempts=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route(`**/api/workspaces/${work.id}/events`,route=>{const body=route.request().postDataJSON();if(body.type!=='edit')return route.continue();attempts.push(body);return reject?route.fulfill({status:503,json:{error:'Fixture save outage'}}):route.continue();});
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},{user:user.id,id:work.id,layout});
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 const editor=page.locator('.studio-bottom-dock').getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
 await editor.focus();await editor.press('Control+Home');await editor.press('Shift+ArrowRight');await editor.press('T');
 await expect(editor).toHaveValue('T'+sequence.slice(1));await expect(page.getByRole('button',{name:'Retry sync',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Version history',exact:true}).click();
 await page.getByRole('spinbutton',{name:'Diff base revision',exact:true}).fill(String(baseRevision));
 await expect(page.getByText(/Comparing intended local draft \(not yet acknowledged\)/)).toBeVisible();
 await expect(page.locator('.diff-view .diff-removed')).toHaveText('G');await expect(page.locator('.diff-view .diff-added')).toHaveText('T');
 expect((await read()).state.sequence).toBe(sequence);expect((await read()).events.filter(e=>e.type==='edit')).toHaveLength(0);
 await page.getByRole('slider',{name:'History revision',exact:true}).fill(String(baseRevision));
 await expect(page.getByRole('region',{name:'Historical playback'})).toBeVisible();await expect(page.locator('.diff-view')).toHaveCount(0);
 await page.getByRole('region',{name:'Historical playback'}).getByRole('button',{name:'Return to live',exact:true}).click();
 await expect(page.locator('.diff-view .diff-added')).toHaveText('T');
 await page.getByRole('button',{name:'Close history panel',exact:true}).click();
 // Automatic transient retries are finite; exercise explicit retry after that
 // episode is exhausted, with the same original operation and parent revision.
 await expect(page.getByRole('button',{name:'Retry pending saves',exact:true})).toBeVisible();
 reject=false;await page.getByRole('button',{name:'Retry sync',exact:true}).click();
 await expect.poll(async()=>(await read()).state.sequence).toBe('T'+sequence.slice(1));
 await page.getByRole('button',{name:'Version history',exact:true}).click();
 await expect(page.getByText(/Comparing acknowledged working sequence against revision/)).toBeVisible();
 await expect(page.locator('.diff-view .diff-added')).toHaveText('T');
 expect((await read()).events.filter(e=>e.type==='edit')).toHaveLength(1);expect(new Set(attempts.map(e=>e.id)).size).toBe(1);expect(new Set(attempts.map(e=>e.revision)).size).toBe(1);expect(attempts.length).toBeGreaterThan(1);expect(errors).toEqual([]);
});
