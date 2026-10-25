import {test,expect} from '@playwright/test';

async function json(response){expect(response.ok(),await response.text()).toBeTruthy();return response.json();}
async function command(page,label){
 await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');
 const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill(label);await palette.getByRole('button',{name:label,exact:true}).click();
}
for(const layout of ['studio','immersive'])for(const role of ['owner','viewer'])test(`${layout}: ${role} reads bounded original metadata and explicitly frames a feature`,async({page,browser,baseURL},testInfo)=>{
 const owner=await json(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED original metadata'}}));
 const text='A'.repeat(2046)+'\u{1F600}'+'TAIL'.repeat(600),longKey='K'.repeat(2046)+'\u{1F600}tail';
 const details={rows:Array.from({length:1001},(_,ordinal)=>({ordinal,flag:false,unloaded:null})),text,[longKey]:false,falseValue:false,nullValue:null,emptyValue:''};
 const track={id:'metadata-source',label:'SIMULATED metadata source',kind:'custom',source:'SIMULATED',features:[{id:'original-first',name:'SIMULATED metadata record',start:2,end:8,details},{id:'original-second',name:'SIMULATED metadata record',start:30,end:36,details:{second:true}}]};
 // Declared simulations carry their evidence through the supported custom-load path.
 for(const [type,payload]of [['load',{genome:'custom',chrom:'SIMULATED-metadata',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[track]}],['view',{center:48,span:96,sceneLevel:'sequence',dockOpen:false}]])work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;
 const context=await browser.newContext({baseURL,viewport:{width:1440,height:1000}}),client=await context.newPage(),writes=[],errors=[];let overflow=false;
 const keep=(rows,value)=>{if(rows.length===64)overflow=true;else rows.push(value);};
 try{
  let user=owner.user;
  if(role==='viewer'){const invitation=await json(await page.request.post(`/api/workspaces/${work.id}/invite`,{data:{role:'viewer'}}));user=(await json(await client.request.post('/api/auth/guest',{data:{}}))).user;await json(await client.request.post('/api/join',{data:{invite:invitation.invite}}));}
  else await context.addCookies(await page.context().cookies());
  const read=async()=>json(await page.request.get(`/api/workspaces/${work.id}`)),before=await read();
  await client.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,id:work.id,layout});
  client.on('pageerror',error=>keep(errors,error.message));client.on('request',request=>{if(request.method()!=='GET'&&new URL(request.url()).pathname.startsWith('/api/'))keep(writes,{method:request.method(),path:new URL(request.url()).pathname,type:new URL(request.url()).pathname===`/api/workspaces/${work.id}/events`?request.postDataJSON().type:undefined});});
  await client.goto('/');await expect(client.locator('[data-layout]')).toHaveAttribute('data-layout',layout);await expect(client.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  await command(client,'Accessible feature list');const dialog=client.getByRole('dialog',{name:'Genomic evidence records',exact:true}),records=dialog.locator('.feature-list > ul > li');await expect(records).toHaveCount(2);await records.first().getByRole('button').first().click();await expect(dialog).toHaveCount(0);
  const inspector=client.locator('.inspector'),metadata=inspector.locator('details').filter({has:client.getByText('Source feature details',{exact:true})});await expect(inspector).toBeVisible();await expect(inspector.locator('.inspection h2')).toHaveText('SIMULATED metadata record');await expect(metadata).not.toHaveAttribute('open','');await expect(metadata.locator(':scope > ol > li')).toHaveCount(0);
  if(role==='owner')await expect.poll(async()=>(await read()).events.slice(before.events.length).map(event=>event.type)).toEqual(['selection']);
  const inspected=await read(),inspectionWrites=structuredClone(writes);expect(inspected.state.view).toEqual(before.state.view,'ordinary inspection preserves the whole view');expect(writes.map(row=>row.type)).toEqual(role==='owner'?['selection']:[]);
  await metadata.locator(':scope > summary').click();await expect(metadata.locator(':scope > summary')).toBeFocused();await metadata.getByRole('button',{name:'Inspect rows',exact:true}).click();await expect(metadata.locator(':scope > ol > li')).toHaveCount(100);await metadata.getByRole('button',{name:'Last metadata page',exact:true}).click();await expect(metadata.locator(':scope > ol > li')).toHaveCount(1);await expect(metadata.locator('[data-original-metadata-index="1000"]')).toBeVisible();
  await metadata.getByRole('button',{name:'Inspect 1000',exact:true}).click();const ordinal=metadata.getByRole('button',{name:'Inspect ordinal',exact:true});await ordinal.focus();await expect(ordinal).toBeFocused();await client.keyboard.press('Enter');await expect(metadata.getByRole('heading',{name:'Original metadata value: number',exact:true})).toBeFocused();await expect(metadata.getByRole('heading',{name:'Original metadata value: number',exact:true})).toBeInViewport();await expect(metadata.locator(':scope > pre')).toHaveText('1000');
  await metadata.getByRole('button',{name:'Metadata root',exact:true}).click();await metadata.getByRole('button',{name:'Inspect text',exact:true}).click();const chunks=[];
  for(let index=0;index<5;index++){chunks.push(await metadata.locator(':scope > pre').textContent());const next=metadata.getByRole('button',{name:'Next metadata page',exact:true});if(await next.isDisabled())break;await next.click();}
  expect(chunks.join('')).toBe(text);for(const chunk of chunks){expect(chunk.length).toBeLessThanOrEqual(2048);expect(chunk).not.toContain('\uFFFD');}
  await metadata.getByRole('button',{name:'Metadata root',exact:true}).click();await metadata.getByRole('button',{name:/^Inspect K/}).click();const field=metadata.getByRole('region',{name:'Full original field name',exact:true}),keys=[];
  for(let index=0;index<4;index++){keys.push(await field.locator('pre').textContent());const next=field.getByRole('button',{name:'Next field-name chunk',exact:true});if(await next.isDisabled())break;await next.click();}
  expect(keys.join('')).toBe(longKey);await expect(metadata.locator(':scope > pre')).toHaveText('false');await metadata.getByRole('button',{name:'Metadata root',exact:true}).click();await metadata.getByRole('button',{name:'Inspect emptyValue',exact:true}).click();await expect(metadata.getByRole('heading',{name:'Original metadata value: string',exact:true})).toBeFocused();await expect(metadata.getByRole('heading',{name:'Original metadata value: string',exact:true})).toBeInViewport();await expect(metadata.locator(':scope > pre')).toHaveText('');expect((await read()).events).toEqual(inspected.events);expect(writes).toEqual(inspectionWrites);
  await command(client,'Accessible feature list');await expect(records).toHaveCount(2);await records.nth(1).getByRole('button',{name:/^Frame /}).click();await expect(dialog).toHaveCount(0);
  if(role==='owner')await expect.poll(async()=>(await read()).state.view.span).toBe(24);else await expect(client.getByText(/^24 bp window /)).toHaveCount(1);
  const after=await read();expect(after.state.tracks).toEqual(before.state.tracks);
  if(role==='viewer'){expect(after).toEqual(before);expect(writes).toEqual([]);}else{expect(after.events.slice(before.events.length).map(event=>event.type)).toEqual(['selection','selection','view']);expect(writes.map(row=>row.type)).toEqual(['selection','selection','view']);expect(writes.every(row=>row.method==='POST'&&row.path===`/api/workspaces/${work.id}/events`)).toBe(true);}
  expect(errors).toEqual([]);expect(overflow).toBe(false);
 }finally{await testInfo.attach('bounded-original-metadata-ledger',{body:JSON.stringify({layout,role,writes,errors,overflow}),contentType:'application/json'});await context.close();}
});
