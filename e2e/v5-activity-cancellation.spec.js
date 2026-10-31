import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';
import {fulfillPublishedWorkspaceFixture} from './helpers/published-workspace-fixture.js';

// Actual App-owned controller and Activity native controls; controlled existing
// endpoints only. No live compute/provider job is created or cancelled.
for(const layout of ['studio','immersive'])for(const kind of ['models','jobs'])test(`${layout} ${kind}: original cancellation survives close and stale status cannot repeat it`,async({page},testInfo)=>{
 const user={id:`SIMULATED-cancel-${layout}-${kind}`,name:'SIMULATED owner',guest:false};
 const state=applyAction(initialState(),{type:'load',id:'seed',payload:{genome:'custom',chrom:'SIMULATED',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}});
 const work={id:`SIMULATED-cancel-work-${layout}-${kind}`,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},state,initial:structuredClone(state),revision:0,events:[]},original=structuredClone(work);
 const backend='a'.repeat(64),id='SIMULATED-original',label=kind==='models'?'SIMULATED model':'SIMULATED AF3';
 const record=kind==='models'?{id,workspaceId:work.id,baseModel:label,status:'training'}:{id,userId:user.id,input:{name:label},status:'running',backendKey:backend,remoteId:'SIMULATED-remote',providerContract:{providerContractHash:'b'.repeat(64),manifest:{cancellation:{supported:true}}}};
 const declaration={configured:true,providerIdentity:backend,cancellationSupported:true,legacyCancellationSupported:false,manifest:{cancellation:{supported:true}}};
 const endpoint='/api/workspaces/'+work.id+(kind==='models'?'/models/':'/alphafold/jobs/')+id+'/cancel';
 const errors=[],unsafe=[],unknown=[],posts=[],metadata=[];let overflow=false,settled=false,release;
 const gate=new Promise(resolve=>release=resolve),keep=(rows,value)=>{if(rows.length>=32)overflow=true;else rows.push(value);};
 await page.addInitScript(({actor,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');
  localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{actor:user.id,layout});
 page.on('pageerror',error=>keep(errors,error.message.slice(0,2000)));
 await page.route('**/api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname,base='/api/workspaces/'+work.id;
  if(req.method()!=='GET'){
   if(path!==endpoint||req.method()!=='POST'){keep(unsafe,{path,method:req.method()});return route.fulfill({status:400,json:{error:'Undeclared mutation'}});}
   keep(posts,{path,body:req.postDataJSON()});
   if(posts.length!==1)return route.fulfill({status:409,json:{error:'Duplicate original cancellation'}});
   await gate;
   await route.fulfill({json:{...record,status:kind==='models'?'cancelling':'running',cancellation:{status:'unknown'},privateObservation:'SIMULATED-retired-response'}});settled=true;return;
  }
  let value;
  if(path==='/api/auth/me')value={user};else if(path==='/api/workspaces')value=[work];else if(path===base)value=work;
  else if(path===base+'/models')value=kind==='models'?[record]:[];
  else if(path===base+'/alphafold/jobs')value=kind==='jobs'?[record]:[];
  else if(path===base+'/alphafold/similarity')value=[];
  else if(path===base+'/computation-policies')value={policies:[],runs:[]};
  else if(path===base+'/alphafold/jobs/'+id)value=record; // Existing active-job monitor may reconcile normally.
  else if(path==='/api/alphafold/config'){keep(metadata,path);value=declaration;}
  else if(path==='/api/organisms'||path.endsWith('/chromosomes'))value=[];
  else{keep(unknown,path);return route.fulfill({status:404,json:{error:'Undeclared cancellation fixture read'}});}
  return path===base?fulfillPublishedWorkspaceFixture(route,value):route.fulfill({json:value});
 });
 async function open(){
  await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');
  const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill('Activity');
  await palette.getByRole('button',{name:'Activity',exact:true}).click();return page.getByRole('dialog',{name:'Activity',exact:true});
 }
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  let dialog=await open();const cancelName='Request cancellation of '+label;
  // This actual rendered positive also catches a hook whose committed capability
  // only becomes true to imperative callers, never its rendered model-only UI.
  await expect(dialog.getByRole('button',{name:cancelName,exact:true})).toBeVisible();
  if(kind==='models'){
   await dialog.getByText('AF3 cancellation capabilities',{exact:true}).click();
   await expect(dialog.getByRole('button',{name:'Read AF3 cancellation capabilities',exact:true})).toBeDisabled();
   await expect(dialog).toContainText('No eligible recorded AF3 job');
   expect(metadata).toEqual([]);
  }
  await dialog.getByRole('button',{name:cancelName,exact:true}).click();await expect.poll(()=>posts.length).toBe(1);
  await expect(dialog).toContainText('requesting cancellation; termination is not confirmed');
  const originalInvoker=dialog.getByRole('button',{name:'Open original '+label,exact:true});
  await expect(originalInvoker).toBeEnabled();
  const literalInvoker=await originalInvoker.elementHandle();
  await originalInvoker.click();
  const inspector=dialog.getByRole('region',{name:'Original Activity record',exact:true});
  await expect(inspector.getByRole('heading',{name:'Live workspace original job observation',exact:true})).toBeFocused();
  await expect(inspector).toContainText('Complete serialized original record.');
  await inspector.getByText('Original record JSON',{exact:true}).click();
  await expect(inspector.locator('pre')).toContainText(id);
  expect(settled).toBe(false);expect(posts).toHaveLength(1);
  await inspector.getByRole('button',{name:'Close original record',exact:true}).click();
  expect(await literalInvoker.evaluate(node=>document.activeElement===node)).toBe(true);
  // The App-lived issued-outcome latch removes repeat authority immediately;
  // absence, rather than a disabled stale action, is the real hook contract.
  await expect(dialog.getByRole('button',{name:cancelName,exact:true})).toHaveCount(0);
  await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();dialog=await open();
  await expect(dialog.getByRole('button',{name:cancelName,exact:true})).toHaveCount(0);
  await expect(dialog).toContainText('Original cancellation acknowledgement unconfirmed');
  await expect(dialog).toContainText('Do not send another cancellation.');
  await expect(dialog).toContainText('Use Refresh activity or Open original');
  await dialog.getByRole('button',{name:'Stop monitoring',exact:true}).click();
  await expect(dialog).toContainText('Monitoring stopped locally');
  release();await expect.poll(()=>settled).toBe(true);
  await expect(dialog).not.toContainText('SIMULATED-retired-response');
  await expect(dialog).not.toContainText('Cancellation confirmed.');
  await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();dialog=await open();
  await expect(dialog.getByRole('button',{name:cancelName,exact:true})).toHaveCount(0);
  await expect(dialog).toContainText('Original cancellation acknowledgement unconfirmed');
  expect(posts).toEqual([{path:endpoint,body:{}}]);expect(unsafe).toEqual([]);expect(unknown).toEqual([]);expect(errors).toEqual([]);expect(overflow).toBe(false);expect(work).toEqual(original);
  if(kind==='models')expect(metadata).toEqual([]);else expect(metadata.length).toBeGreaterThan(0);
 }finally{release();await testInfo.attach('bounded-native-cancellation-diagnostics',{body:JSON.stringify({errors,unsafe,unknown,posts,metadata,overflow,settled}),contentType:'application/json'});}
});
