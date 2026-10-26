import {test,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import {inspectOriginalRecoveryControls} from './helpers/recovery-center.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
for(const layout of ['studio','immersive'])test(`${layout}: original durable stale conflict requires a reviewed explicit application`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED preserved conflict review'}}));
 const original='AACCGGTTAACC',event=async(type,payload,revision=work.revision)=>{
  const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision,type,payload}});return response;
 };
 work=(await json(await event('load',{genome:'custom',chrom:'SIMULATED-conflict',start:1000,sequence:original,source:'SIMULATED',tracks:[]}))).workspace;
 const parent=work.revision;
 work=(await json(await event('edit',{start:1,end:3,sequence:'CC'}))).workspace;
 const proposals=[];
 for(const sequence of ['TT','GG']){
  const response=await event('edit',{start:1,end:3,sequence},parent);expect(response.status()).toBe(409);
  const rejected=await response.json();expect(rejected.conflict.status).toBe('open');proposals.push(rejected.conflict);work=rejected.workspace;
 }
 const before=work.state.sequence,read=()=>page.request.get(`/api/workspaces/${work.id}`).then(json),writes=[],errors=[];let overflow=false;
 page.on('pageerror',error=>{if(errors.length<16)errors.push(error.message);else overflow=true;});
 page.on('request',request=>{if(request.method()!=='POST')return;const path=new URL(request.url()).pathname;if(!path.startsWith(`/api/workspaces/${work.id}/`))return;if(writes.length>=32){overflow=true;return;}const raw=request.postData()||'';if(raw.length>4096){overflow=true;return;}writes.push({path,body:request.postDataJSON()});});
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,id:work.id,layout});
 try{
  await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  // Trusted field input commits the actual current forward-working target.
  await invokeWorkspaceCommand(page,'Advanced range editor');const editor=page.locator('.editor-panel');await editor.getByLabel('Edit start',{exact:true}).fill('2');await editor.getByLabel('Edit end',{exact:true}).fill('5');await editor.getByLabel('Edit end',{exact:true}).press('Enter');await editor.getByRole('button',{name:'Close advanced editor',exact:true}).click();
  await invokeWorkspaceCommand(page,'Recovery & conflicts','outcome unknown');
  const dialog=page.getByRole('dialog',{name:'Recovery & conflicts',exact:true});await expect(dialog).toBeVisible();await inspectOriginalRecoveryControls(dialog);
  const first=dialog.locator('article').filter({has:page.locator('pre').filter({hasText:'"TT"'})}),apply=first.getByRole('button',{name:'Apply proposal to selected interval',exact:true});await expect(first).toHaveCount(1);
  await expect(first).toContainText('Current selected project interval: [2, 5).');const reviewed=await read(),baselineWrites=writes.length;
  await apply.click();const comparison=first.getByRole('region',{name:'Review preserved conflict application',exact:true});await expect(comparison).toBeVisible();await expect(comparison.getByRole('heading',{name:'Review conflict application',exact:true})).toBeFocused();
  expect(writes).toHaveLength(baselineWrites);const unchanged=await read();expect(unchanged.state.sequence).toBe(before);expect(unchanged.revision).toBe(reviewed.revision);
  await comparison.getByRole('button',{name:'Cancel review',exact:true}).click();await expect(comparison).toHaveCount(0);await expect(apply).toBeFocused();expect(writes).toHaveLength(baselineWrites);
  await apply.click();await comparison.getByRole('button',{name:'Confirm reviewed application',exact:true}).click();
  const expected=before.slice(0,2)+'TT'+before.slice(5);await expect.poll(async()=>(await read()).state.sequence).toBe(expected);
  const resolutions=()=>writes.filter(row=>row.path.includes('/conflicts/'));
  expect(resolutions()).toEqual([{path:`/api/workspaces/${work.id}/conflicts/${proposals[0].id}/resolve`,body:{revision:reviewed.revision,resolution:'apply-reviewed',payload:{start:2,end:5,sequence:'TT'}}}]);
  // Same real canonical workspace now resolves the other original proposal by
  // keeping current DNA. This remains distinct from applying a comparison.
  await expect(first).toHaveCount(0);await inspectOriginalRecoveryControls(dialog);await expect(first).toHaveCount(0);
  const second=dialog.locator('article').filter({has:page.locator('pre').filter({hasText:'"GG"'})});await second.getByRole('button',{name:'Keep current DNA',exact:true}).click();
  await expect.poll(async()=>(await read()).conflicts.find(row=>row.id===proposals[1].id)?.status).toBe('resolved');
  const final=await read();expect(final.state.sequence).toBe(expected);expect(final.conflicts.find(row=>row.id===proposals[0].id).status).toBe('resolved');
  expect(resolutions()).toHaveLength(2);expect(resolutions()[1].body.resolution).toBe('keep-current');expect(writes.filter(row=>row.path.endsWith('/events')&&row.body.type==='edit')).toEqual([]);expect(errors).toEqual([]);expect(overflow).toBe(false);
 }finally{await testInfo.attach('bounded-real-conflict-observations',{body:JSON.stringify({layout,workspace:work.id,proposals:proposals.map(row=>row.id),writes,errors,overflow}),contentType:'application/json'});}
});


