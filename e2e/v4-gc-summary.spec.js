import {test,expect} from '@playwright/test';

// Independent original-expression oracle: ambiguous positions remain in the
// denominator, unlike the automatic analysis A/C/G/T-only summary.
const gc=sequence=>`${sequence.length?(((sequence.match(/[GC]/g)||[]).length/sequence.length)*100).toFixed(1):'0'}%`;

for(const layout of ['studio','immersive'])test(`${layout}: inspector GC follows acknowledged and historical DNA, never a failed local draft`,async({page})=>{
 const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await page.request.post('/api/workspaces',{data:{name:'GC inspector regression'}}));
 const sequence='GCNNACGT';
 for(const [type,payload] of [['load',{genome:'custom',chrom:'gc-summary',start:0,sequence,source:'SIMULATED',tracks:[]}],['view',{center:4,span:36,sceneLevel:'sequence',dockOpen:true}]])work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;
 const read=async()=>json(await page.request.get(`/api/workspaces/${work.id}`)),errors=[];let reject=false;
 page.on('pageerror',error=>errors.push(error.message));
 await page.route(`**/api/workspaces/${work.id}/events`,route=>{const body=route.request().postDataJSON();return reject&&body.type==='edit'?route.fulfill({status:503,json:{error:'Fixture GC save outage'}}):route.continue();});
 await page.addInitScript(({user,id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));
  localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));
 },{user:user.id,id:work.id,layout});
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 await page.getByRole('button',{name:'Toggle properties',exact:true}).click();
 const inspector=page.locator('aside.inspector.open'),value=inspector.locator('.stat-row').filter({has:page.getByText('GC content (all positions)',{exact:true})}).locator('strong');
 const editor=page.locator('.studio-bottom-dock').getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
 const check=async expected=>{await expect.poll(async()=>(await read()).state.sequence).toBe(expected);const acknowledged=await read();await expect(inspector).toBeVisible();await expect(value).toHaveText(gc(acknowledged.state.sequence));return acknowledged;};
 await check(sequence);expect(gc(sequence)).toBe('50.0%');
 await editor.focus();await editor.press('Control+Home');await editor.press('Shift+ArrowRight');await editor.press('A');
 const substitution=await check('ACNNACGT');
 await editor.focus();await editor.press('Control+Home');await editor.press('G');await check('GACNNACGT');
 await editor.focus();await editor.press('Control+End');await editor.press('Backspace');const current=await check('GACNNACG');
 expect(current.events.filter(event=>event.type==='edit')).toHaveLength(3);
 await page.getByRole('button',{name:'Version history',exact:true}).click();
 await page.getByRole('slider',{name:'History revision',exact:true}).fill(String(substitution.revision));
 await expect(page.getByRole('region',{name:'Historical playback'})).toBeVisible();await expect(value).toHaveText(gc(substitution.state.sequence));
 expect((await read()).state.sequence).toBe(current.state.sequence);
 await page.getByRole('region',{name:'Historical playback'}).getByRole('button',{name:'Return to live',exact:true}).click();
 await page.getByRole('button',{name:'Close history panel',exact:true}).click();await expect(value).toHaveText(gc(current.state.sequence));
 reject=true;await editor.focus();await editor.press('Control+Home');await editor.press('Shift+ArrowRight');await editor.press('T');
 const draft='T'+current.state.sequence.slice(1);expect(gc(draft)).not.toBe(gc(current.state.sequence));
 await expect(editor).toHaveValue(draft);await expect(page.locator('.studio-bottom-dock').getByRole('button',{name:'Retry sync',exact:true})).toBeVisible();
 await expect(value).toHaveText(gc(current.state.sequence));const after=await read();expect(after.state.sequence).toBe(current.state.sequence);expect(after.events.filter(event=>event.type==='edit')).toHaveLength(3);expect(errors).toEqual([]);
});
