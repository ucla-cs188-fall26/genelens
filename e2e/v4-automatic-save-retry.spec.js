import {test,expect} from '@playwright/test';

async function setup(page,layout,reject){
 const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await page.request.post('/api/workspaces',{data:{name:'Automatic save retry'}}));
 const sequence='GCNN'+'ACGT'.repeat(23);
 for(const [type,payload] of [['load',{genome:'custom',chrom:'automatic-save-retry',start:0,sequence,source:'SIMULATED',tracks:[]}],['view',{center:48,span:96,sceneLevel:'sequence',dockOpen:true}]])work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;
 const attempts=[],errors=[],read=async()=>json(await page.request.get(`/api/workspaces/${work.id}`));
 page.on('pageerror',error=>errors.push(error.message));
 await page.route(`**/api/workspaces/${work.id}/events`,route=>{
  const body=route.request().postDataJSON();if(body.type!=='edit')return route.continue();
  attempts.push(body);return reject(attempts.length)?route.fulfill({status:503,json:{error:'Fixture temporary save outage'}}):route.continue();
 });
 await page.addInitScript(({user,id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));
  localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));
 },{user:user.id,id:work.id,layout});
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 expect(await page.evaluate(()=>navigator.onLine)).toBe(true);
 const editor=page.locator('.studio-bottom-dock').getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
 await editor.focus();await editor.press('Control+Home');await editor.press('Shift+ArrowRight');await editor.press('T');
 await expect(editor).toHaveValue('T'+sequence.slice(1));
 return {attempts,errors,read,sequence,expected:'T'+sequence.slice(1),editor,footer:page.locator('footer.studio-statusbar')};
}

function sameOriginalRequest(attempts){
 const identity=({id,revision,type,payload})=>({id,revision,type,payload});
 for(const attempt of attempts)expect(identity(attempt)).toEqual(identity(attempts[0]));
}

for(const layout of ['studio','immersive']){
 test(`${layout}: transient save failure retries automatically while continuously online`,async({page})=>{
  const f=await setup(page,layout,attempt=>attempt===1);
  // No manual retry, reload, online/offline event or connectivity change.
  await expect.poll(async()=>(await f.read()).state.sequence).toBe(f.expected);
  await expect(f.footer).not.toContainText('Automatic save retry');
  await expect(page.locator('.studio-bottom-dock').getByRole('button',{name:'Retry sync',exact:true})).toHaveCount(0);
  expect(f.attempts).toHaveLength(2);sameOriginalRequest(f.attempts);
  const edits=(await f.read()).events.filter(event=>event.type==='edit');expect(edits).toHaveLength(1);expect(edits[0].id).toBe(f.attempts[0].id);
  expect(await page.evaluate(()=>navigator.onLine)).toBe(true);expect(f.errors).toEqual([]);
 });

 test(`${layout}: automatic save retries exhaust their budget and explicit retry preserves the original request`,async({page})=>{
  let reject=true;const f=await setup(page,layout,()=>reject);
  await expect(f.footer.getByRole('status')).toHaveText('Automatic save retries exhausted; draft retained. Use Retry pending saves to try again.');
  expect(f.attempts).toHaveLength(4);sameOriginalRequest(f.attempts);
  const before=await f.read();expect(before.state.sequence).toBe(f.sequence);expect(before.events.filter(event=>event.type==='edit')).toHaveLength(0);
  await expect(f.editor).toHaveValue(f.expected);
  await expect(page.locator('.studio-bottom-dock').getByRole('button',{name:'Retry sync',exact:true})).toBeVisible();
  reject=false;await f.footer.getByRole('button',{name:'Retry pending saves',exact:true}).click();
  await expect.poll(async()=>(await f.read()).state.sequence).toBe(f.expected);
  await expect(f.footer.getByRole('button',{name:'Retry pending saves',exact:true})).toHaveCount(0);
  await expect(page.locator('.studio-bottom-dock').getByRole('button',{name:'Retry sync',exact:true})).toHaveCount(0);
  expect(f.attempts).toHaveLength(5);sameOriginalRequest(f.attempts);
  const edits=(await f.read()).events.filter(event=>event.type==='edit');expect(edits).toHaveLength(1);expect(edits[0].id).toBe(f.attempts[0].id);
  expect(await page.evaluate(()=>navigator.onLine)).toBe(true);expect(f.errors).toEqual([]);
 });
}
