import {test,expect} from '@playwright/test';

async function json(response){expect(response.ok(),await response.text()).toBeTruthy();return response.json();}
async function command(page,label){
 await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');
 const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill(label);await palette.getByRole('button',{name:label,exact:true}).click();
}
for(const layout of ['studio','immersive'])for(const role of ['owner','viewer'])test(`${layout}: ${role} inspects saved viewport marks and explicitly restores compatible locations`,async({page,browser,baseURL},testInfo)=>{
 const owner=await json(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED saved viewport marks'}}));
 const anchor={genome:'custom',chrom:'SIMULATED-ink',sceneLevel:'sequence',center:1048,span:72},points=Array.from({length:1024},(_,index)=>[index/1023,1-index/1023]);
 for(const [type,payload]of [['load',{genome:'custom',chrom:'SIMULATED-ink',start:1000,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}],['view',{center:1048,span:96,sceneLevel:'sequence',dockOpen:false}],['freeformAnnotation',{label:'Compatible saved mark',color:'#aabbcc',points,anchor}],['freeformAnnotation',{label:'Other chromosome mark',color:'#ddccbb',points:[[0,1],[1,0]],anchor:{...anchor,chrom:'SIMULATED-other'}}]])work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;
 const context=await browser.newContext({baseURL,viewport:{width:1440,height:1000}}),client=await context.newPage(),writes=[],errors=[];let overflow=false;
 const keep=(rows,value)=>{if(rows.length===64)overflow=true;else rows.push(value);};
 try{
  let user=owner.user;
  if(role==='viewer'){
   const invitation=await json(await page.request.post(`/api/workspaces/${work.id}/invite`,{data:{role:'viewer'}}));
   user=(await json(await client.request.post('/api/auth/guest',{data:{}}))).user;await json(await client.request.post('/api/join',{data:{invite:invitation.invite}}));
  }else await context.addCookies(await page.context().cookies());
  const read=async()=>json(await page.request.get(`/api/workspaces/${work.id}`)),before=await read();
  await client.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,id:work.id,layout});
  client.on('pageerror',error=>keep(errors,error.message));client.on('request',request=>{if(request.method()!=='GET'&&new URL(request.url()).pathname.startsWith('/api/'))keep(writes,{method:request.method(),path:new URL(request.url()).pathname});});
  await client.goto('/');await expect(client.locator('[data-layout]')).toHaveAttribute('data-layout',layout);await expect(client.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  await command(client,'Manage annotations');const dialog=client.getByRole('dialog',{name:'Project annotations',exact:true}),list=dialog.getByRole('region',{name:'Saved viewport ink',exact:true});await expect(list).toBeVisible();
  const inspect=list.getByRole('button',{name:'Inspect Compatible saved mark (saved mark 1)',exact:true});await inspect.focus();await expect(inspect).toBeFocused();await client.keyboard.press('Enter');
  const detail=list.getByRole('region',{name:'Saved viewport ink inspection',exact:true}),heading=detail.getByRole('heading',{name:'Compatible saved mark',exact:true});await expect(heading).toBeFocused();await expect(heading).toBeInViewport();
  const retained=await detail.locator('polyline').getAttribute('points');expect(retained.split(' ')).toHaveLength(1024);expect(retained.split(' ').at(-1)).toBe('1,0');await expect(detail).toContainText('Camera orientation was not stored');
  expect((await read()).events).toEqual(before.events);expect(writes).toEqual([]);
  await detail.getByRole('button',{name:'Restore saved view location',exact:true}).click();
  if(role==='owner')await expect.poll(async()=>(await read()).state.view.span).toBe(72);
  else await expect(client.getByText(/^72 bp window /)).toHaveCount(1);
  await expect(heading).toBeVisible();
  await detail.getByRole('button',{name:'Close ink inspection',exact:true}).click();await expect(inspect).toBeFocused();await expect(detail).toHaveCount(0);
  await list.getByRole('button',{name:'Inspect Other chromosome mark (saved mark 2)',exact:true}).click();await expect(detail.getByRole('button',{name:'Restore saved view location',exact:true})).toBeDisabled();await expect(detail).toContainText('another assembly or chromosome');
  const after=await read();expect(after.state.freeformAnnotations).toEqual(before.state.freeformAnnotations);
  if(role==='viewer'){expect(after).toEqual(before);expect(writes).toEqual([]);await expect(list.getByRole('button',{name:/^Remove freeform annotation/}).first()).toBeDisabled();}
  else{expect(after.events.slice(before.events.length).map(event=>event.type)).toEqual(['view']);expect(writes).toEqual([{method:'POST',path:`/api/workspaces/${work.id}/events`}]);}
  expect(errors).toEqual([]);expect(overflow).toBe(false);
 }finally{await testInfo.attach('bounded-saved-ink-ledger',{body:JSON.stringify({layout,role,writes,errors,overflow}),contentType:'application/json'});await context.close();}
});
