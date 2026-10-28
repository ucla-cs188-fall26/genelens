import {test,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';

async function json(response){expect(response.ok(),await response.text()).toBeTruthy();return response.json();}
for(const layout of ['studio','immersive'])for(const strand of ['+','-'])test(`${layout} ${strand}: raw coordinate drafts survive close and one Insert reviews the owned boundary`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED numeric draft ownership'}}));
 const original='AACCGGTTAACC',boundary=strand==='+'?7:5,inserted=strand==='+'?'TT':'AA';
 for(const [type,payload]of [['load',{genome:'custom',chrom:'SIMULATED-numeric',start:1000,sequence:original,source:'SIMULATED',tracks:[]}],['view',{center:1006,span:36,sceneLevel:'sequence',dockOpen:false,strand}]])work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;
 const read=()=>page.request.get(`/api/workspaces/${work.id}`).then(json),writes=[],errors=[];let overflow=false;
 const keep=(rows,value)=>{if(rows.length===64)overflow=true;else rows.push(value);};
 page.on('pageerror',error=>keep(errors,error.message));page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname===`/api/workspaces/${work.id}/events`){const body=request.postDataJSON();keep(writes,{type:body.type,payload:body.payload});}});
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,id:work.id,layout});
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  await invokeWorkspaceCommand(page,'Advanced range editor');const editor=page.locator('.editor-panel'),start=editor.getByLabel('Edit start',{exact:true}),end=editor.getByLabel('Edit end',{exact:true});await expect(editor).toBeVisible();
  // This original journey intentionally exercises native internal offsets.
  // Select that expert convention visibly; the default human mode has its own
  // real-server journey, rather than silently seeding a legacy preference.
  await editor.getByRole('combobox',{name:'Coordinate display',exact:true}).selectOption('internal');
  await expect(start).toHaveAttribute('type','text');await expect(end).toHaveAttribute('type','text');
  await start.fill('2');await end.fill('4');await end.press('Enter');
  await start.fill('-');await end.fill('2e');await end.hover();await page.mouse.wheel(0,250);await expect(start).toHaveValue('-');await expect(end).toHaveValue('2e');await end.press('Enter');await expect(start).toHaveAttribute('aria-invalid','true');await expect(end).toHaveAttribute('aria-invalid','true');const feedback=editor.getByRole('status').filter({hasText:'Enter a complete start coordinate.'});await expect(feedback).toContainText('Enter a complete end coordinate.');await expect(feedback).toBeVisible();for(const [field,message]of [[start,'Enter a complete start coordinate.'],[end,'Enter a complete end coordinate.']])expect(await field.evaluate(element=>(element.getAttribute('aria-describedby')??'').split(/\s+/).map(id=>document.getElementById(id)?.textContent??'').join(' '))).toContain(message);await end.press('Tab');await expect(feedback).toBeFocused();await expect(feedback).toBeInViewport();await expect(start).toHaveValue('-');await expect(end).toHaveValue('2e');expect(writes.filter(row=>row.type==='edit')).toEqual([]);expect((await read()).state.sequence).toBe(original);await testInfo.attach('invalid-coordinate-feedback-viewport',{body:await page.screenshot({fullPage:false}),contentType:'image/png'});
  await editor.getByRole('button',{name:'Close advanced editor',exact:true}).click();await expect(editor).toHaveCount(0);
  await invokeWorkspaceCommand(page,'Advanced range editor');await expect(start).toHaveValue('-');await expect(end).toHaveValue('2e');
  await start.press('Escape');await expect(editor).toBeVisible();await expect(start).toHaveValue('2');await expect(end).toHaveValue('2e');
  await start.fill('3e0');await end.fill('6');await end.press('Enter');await expect(start).toHaveValue('3e0');await expect(end).toHaveValue('6');
  await editor.getByLabel('Replacement DNA',{exact:true}).fill(inserted);await editor.getByRole('button',{name:'Replace',exact:true}).click();
  const comparison=editor.getByRole('region',{name:'Review advanced DNA edit',exact:true});await expect(comparison).toBeVisible();await expect(comparison).toContainText('Working bases 4–6');
  expect(writes.filter(row=>row.type==='edit')).toEqual([]);expect((await read()).state.sequence).toBe(original);
  await comparison.getByRole('button',{name:'Cancel review',exact:true}).click();await expect(comparison).toHaveCount(0);await expect(start).toHaveValue('3e0');
  await start.fill(String(boundary));await end.fill('invalid');await editor.getByRole('button',{name:'Insert',exact:true}).click();
  await expect(comparison.getByRole('heading',{name:'Review insertion',exact:true})).toBeFocused();await expect(comparison.getByRole('heading',{name:'Review insertion',exact:true})).toBeInViewport();
  await expect(comparison).toContainText(`Boundary between working bases ${boundary} and ${boundary+1}`);await expect(comparison).toContainText(`origin-adjusted working boundary ${1000+boundary}`);await expect(comparison).toContainText(`Current display strand: ${strand}.`);await expect(end).toHaveValue('invalid');
  expect(writes.filter(row=>row.type==='edit')).toEqual([]);expect((await read()).state.sequence).toBe(original);
  await comparison.getByRole('button',{name:'Cancel review',exact:true}).click();await expect(editor.getByRole('button',{name:'Insert',exact:true})).toBeFocused();await expect(end).toHaveValue('invalid');
  await editor.getByRole('button',{name:'Insert',exact:true}).click();await comparison.getByRole('button',{name:'Confirm insertion',exact:true}).click();
  const expected=original.slice(0,boundary)+inserted+original.slice(boundary);await expect.poll(async()=>(await read()).state.sequence).toBe(expected);
  expect(writes.filter(row=>row.type==='edit')).toEqual([{type:'edit',payload:{start:boundary,end:boundary,sequence:inserted}}]);const after=await read();expect(after.state.start).toBe(1000);expect(after.state.tracks).toEqual(work.state.tracks);expect(after.state.annotations).toEqual(work.state.annotations);expect(errors).toEqual([]);expect(overflow).toBe(false);
 }finally{await testInfo.attach('bounded-numeric-draft-events',{body:JSON.stringify({layout,strand,writes,errors,overflow}),contentType:'application/json'});}
});
