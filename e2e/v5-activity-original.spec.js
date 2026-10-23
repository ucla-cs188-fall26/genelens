import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';

// Actual App/menu/dialog/monitor/inspector, controlled recorded API data.
// Not live-provider cancellation, historical state, focus/device or full TOOL03 proof.
for(const layout of ['studio','immersive'])test(`${layout}: Activity inspects exact original records without submitting or provider polling`,async({page},testInfo)=>{
 const user={id:'SIMULATED-activity-'+layout,name:'SIMULATED activity reader',guest:false};
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}});
 const work={id:'SIMULATED-activity-work-'+layout,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},state,initial:structuredClone(state),revision:0,events:[]};
 const original=structuredClone(work),model={id:'same',baseModel:'SIMULATED model',status:'complete',input:{sequence:'ORIGINAL-MODEL'},results:{score:42}};
 const job={id:'same',input:{name:'SIMULATED structure',sequence:'ORIGINAL-PROTEIN'},status:'completed',result:{recorded:'ORIGINAL-STRUCTURE'}};
 const run={id:'same',workspaceId:work.id,userId:user.id,action:'research',provider:'local-research',status:'completed'};
 const fullRun={...run,input:{source:'ORIGINAL-COMPUTATION'},output:{recorded:123}};
 const errors=[],writes=[],unknown=[],providerPolls=[],detailReads=[];let overflow=false;
 const keep=(rows,value)=>{if(rows.length>=32)overflow=true;else rows.push(value);};
 await page.addInitScript(({actor,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');
  localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{actor:user.id,layout});
 page.on('pageerror',error=>keep(errors,error.message.slice(0,2000)));
 await page.route('**/api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname,base='/api/workspaces/'+work.id;
  if(req.method()!=='GET'){keep(writes,{path,method:req.method()});return route.fulfill({status:400,json:{error:'No mutation authorized by this reading test'}});}
  let value;
  if(path==='/api/auth/me')value={user};else if(path==='/api/workspaces')value=[work];else if(path===base)value=work;
  else if(path===base+'/models')value=[model];else if(path===base+'/alphafold/jobs')value=[job];
  else if(path===base+'/alphafold/similarity')value=[];
  else if(path===base+'/computation-policies')value={policies:[],runs:[run]};
  else if(path===base+'/computation-runs/same'){keep(detailReads,path);value=fullRun;}
  else if(path.startsWith(base+'/alphafold/jobs/')||path.startsWith(base+'/alphafold/similarity/')){keep(providerPolls,path);return route.fulfill({status:400,json:{error:'Inspection must not poll provider'}});}
  else if(path==='/api/organisms'||path.endsWith('/chromosomes')||path.includes('/alphafold/'))value=[];
  else{keep(unknown,path);return route.fulfill({status:404,json:{error:'Undeclared Activity fixture read'}});}
  return route.fulfill({json:value});
 });
 async function openActivity(){
  await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');
  const palette=page.getByRole('dialog',{name:'Command palette',exact:true});
  await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill('Activity');
  await palette.getByRole('button',{name:'Activity',exact:true}).click();
  return page.getByRole('dialog',{name:'Activity',exact:true});
 }
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  const dialog=await openActivity();await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button',{name:'Open original SIMULATED model',exact:true})).toBeVisible();
  expect(detailReads).toEqual([]);expect(providerPolls).toEqual([]);
  const modelButton=dialog.getByRole('button',{name:'Open original SIMULATED model',exact:true}),modelInvoker=await modelButton.elementHandle();
  await modelButton.click();
  const inspector=dialog.getByRole('region',{name:'Original Activity record',exact:true});
  await expect(inspector.getByRole('heading',{name:'Live workspace original job observation',exact:true})).toBeFocused();
  await expect(inspector).toContainText('Original models: same');
  await inspector.getByText('Original record JSON',{exact:true}).click();
  await expect(inspector.locator('pre')).toHaveText(JSON.stringify(model,null,2));expect(detailReads).toEqual([]);
  await inspector.getByRole('button',{name:'Close original record',exact:true}).click();
  expect(await page.evaluate(node=>document.activeElement===node,modelInvoker)).toBe(true);
  await dialog.getByRole('button',{name:'Open original SIMULATED structure',exact:true}).click();
  await expect(inspector.getByRole('heading',{name:'Live workspace original job observation',exact:true})).toBeFocused();
  await expect(inspector).toContainText('Original jobs: same');
  await inspector.getByText('Original record JSON',{exact:true}).click();
  await expect(inspector.locator('pre')).toHaveText(JSON.stringify(job,null,2));expect(providerPolls).toEqual([]);
  await inspector.getByRole('button',{name:'Close original record',exact:true}).click();
  await dialog.getByRole('button',{name:'Open original research',exact:true}).click();
  await expect(inspector.getByRole('heading',{name:'Live workspace original job observation',exact:true})).toBeFocused();
  await expect(inspector).toContainText('Original computations: same');
  await expect(inspector.getByRole('button',{name:'Export full original record',exact:true})).toBeVisible();
  expect(detailReads).toEqual(['/api/workspaces/'+work.id+'/computation-runs/same']);
  const download=page.waitForEvent('download');await inspector.getByRole('button',{name:'Export full original record',exact:true}).click();
  expect(JSON.parse(await readFile(await (await download).path(),'utf8'))).toEqual(fullRun);
  await dialog.getByRole('button',{name:'Stop monitoring',exact:true}).click();
  await expect(dialog).toContainText('Monitoring stopped locally');
  await expect.poll(()=>page.evaluate(id=>localStorage.getItem('biolens:monitor-paused:'+id),work.id)).toBe('true');
  await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();await expect(dialog).toHaveCount(0);
  if(layout==='immersive')await page.getByRole('button',{name:'Workspace menu',exact:true}).click();
  await page.getByText('Tools',{exact:true}).click();
  await page.getByRole('button',{name:'Activity',exact:true}).click();
  const reopened=page.getByRole('dialog',{name:'Activity',exact:true});await expect(reopened).toContainText('Monitoring stopped locally');
  expect(writes).toEqual([]);expect(unknown).toEqual([]);expect(providerPolls).toEqual([]);expect(errors).toEqual([]);expect(overflow).toBe(false);expect(work).toEqual(original);
 }finally{await testInfo.attach('bounded-activity-diagnostics',{body:JSON.stringify({errors,writes,unknown,providerPolls,detailReads,overflow}),contentType:'application/json'});}
});
