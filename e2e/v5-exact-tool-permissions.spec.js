import {test,expect} from '@playwright/test';

async function json(response){expect(response.ok(),await response.text()).toBeTruthy();return response.json();}
async function command(page,label){
 await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');
 const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill(label);await palette.getByRole('button',{name:label,exact:true}).click();
}
async function revealPrecision(tools,field){
 // Activate real native disclosures, including a nested precision section.
 for(const details of await tools.locator('details').filter({has:field}).all())if(await details.getAttribute('open')===null)await details.locator(':scope > summary').click();
 await expect(field).toBeVisible();
}
for(const layout of ['studio','immersive'])test(`${layout}: exact range inspection stays local in a real viewer workspace`,async({page,browser,baseURL},testInfo)=>{
 await json(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED exact viewer'}}));
 for(const [type,payload]of [['load',{genome:'custom',chrom:'SIMULATED-exact-viewer',start:1000,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}],['view',{center:1048,span:96,sceneLevel:'sequence',dockOpen:false}]])work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;
 const invitation=await json(await page.request.post(`/api/workspaces/${work.id}/invite`,{data:{role:'viewer'}}));
 const context=await browser.newContext({baseURL,viewport:{width:1440,height:1000}}),client=await context.newPage(),writes=[],errors=[];let overflow=false;
 const keep=(rows,value)=>{if(rows.length>=64)overflow=true;else rows.push(value);};
 try{
  const {user}=await json(await client.request.post('/api/auth/guest',{data:{}}));await json(await client.request.post('/api/join',{data:{invite:invitation.invite}}));
  const read=async()=>json(await page.request.get(`/api/workspaces/${work.id}`)),baseline=await read();expect(baseline.roles[user.id]).toBe('viewer');
  await client.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,id:work.id,layout});
  client.on('pageerror',error=>keep(errors,error.message));client.on('request',request=>{if(request.method()!=='GET'&&new URL(request.url()).pathname.startsWith('/api/'))keep(writes,{method:request.method(),path:new URL(request.url()).pathname});});
  await client.goto('/');await expect(client.locator('[data-layout]')).toHaveAttribute('data-layout',layout);await expect(client.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  const journal=()=>client.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([key])=>/recovery|journal/.test(key))));const originalJournal=await journal();
  await command(client,'Base-snapped range');
  const tools=client.getByRole('region',{name:'Exact genomic tools',exact:true});await expect(tools).toBeVisible();await expect(tools).toContainText(/read.only/);await expect(tools).toContainText(/local inspection/);
  const disjoint=tools.getByLabel('Disjoint selection intervals',{exact:true});await revealPrecision(tools,disjoint);await expect(tools.getByRole('button',{name:'Select disjoint intervals',exact:true})).toBeDisabled();
  for(const name of ['Save highlight','Add anchored text','Place pin']){const control=tools.getByRole('button',{name,exact:true});if(await control.count())await expect(control).toBeDisabled();}
  const first=tools.getByLabel('Selection first base',{exact:true}),last=tools.getByLabel('Selection last base',{exact:true});await revealPrecision(tools,first);await first.fill('3');await last.fill('6');await tools.getByRole('button',{name:'Select exact interval',exact:true}).click();await expect(first).toHaveValue('3');await expect(last).toHaveValue('6');
  const inspector=client.locator('.inspector');if(!await inspector.isVisible())await command(client,'Properties panel');await expect(inspector.getByRole('heading',{name:'Selected sequence',exact:true})).toBeVisible();
  await expect.poll(async()=>(await inspector.locator('.inspection dd').allTextContents()).slice(2,4).map(value=>value.replace(/\D/g,''))).toEqual(['1003','1006']);
  const after=await read();expect(after.state).toEqual(baseline.state);expect(after.events).toEqual(baseline.events);expect(after.revision).toBe(baseline.revision);expect(await journal()).toEqual(originalJournal);expect(writes).toEqual([]);expect(errors).toEqual([]);expect(overflow).toBe(false);
 }finally{await testInfo.attach('bounded-exact-viewer-ledger',{body:JSON.stringify({layout,writes,errors,overflow}),contentType:'application/json'});await context.close();}
});
