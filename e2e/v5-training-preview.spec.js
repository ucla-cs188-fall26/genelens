import {captureEventAck} from '../server/workspace-ack.js';
import {ownedWorkspaceActionHeader} from '../shared/owned-workspace-action-protocol.js';
import {fulfillPublishedWorkspaceFixture} from './helpers/published-workspace-fixture.js';
import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction,inverseAction} from '../shared/model.js';

for(const layout of ['studio','immersive'])test(`${layout}: inspect and export all supplied training rows without training`,async({page},testInfo)=>{
 const user={id:`SIMULATED-preview-${layout}`,name:'SIMULATED preview owner',guest:false};
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED',start:100,sequence:'ACGT'.repeat(80),source:'SIMULATED',tracks:[]}});
 const work={id:`SIMULATED-training-${layout}`,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},state,initial:structuredClone(state),revision:0,events:[]};
 let modelsEntryEnabled=false,modelsEntry=null;
 const models=['A','B'].map((suffix,index)=>({id:'SIMULATED-model-'+suffix,status:'complete',createdAt:1,completedAt:2,baseModel:'SIMULATED recorded base',metrics:{steps:20,pairs:2,validationPairs:0,baseModelRevision:'SIMULATED-revision-'+suffix},manifest:{modelVersion:'SIMULATED declared method',inputHash:String(index+1).repeat(64),inputs:{pairs:[{function:'SIMULATED one',dna:'ACGT'},{function:'SIMULATED two',dna:'TGCA'}],validationPairs:[]}}}));
 const unexpected=[],errors=[];
 await page.addInitScript(({actor,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');
  localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{actor:user.id,layout});
 page.on('pageerror',error=>{if(errors.length<20)errors.push(error.message.slice(0,2000));});
 const eventAck=(route,event)=>{const request=route.request(),body=request.postDataJSON(),headers=request.headers();const compact=headers['x-biolens-owned-source']!=='current-action-v1'&&body.compact===true&&ownedWorkspaceActionHeader(headers['x-biolens-owned-action'])?.mode!=='workspace';return fulfillPublishedWorkspaceFixture(route,captureEventAck(work,event,compact,value=>value),'actionAck');};
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(modelsEntryEnabled&&request.method()==='POST'&&path===`/api/workspaces/${work.id}/events`){
   const body=request.postDataJSON();
   expect(modelsEntry).toBe(null);expect(body.revision).toBe(work.revision);expect(body.type).toBe('view');expect(body.payload).toEqual({panel:'training'});expect(typeof body.id).toBe('string');
   modelsEntry={id:body.id,type:body.type,payload:body.payload,revision:work.revision+1,userId:user.id,userName:user.name,color:user.color,time:1700000002000};modelsEntry.inverse=inverseAction(work.state,modelsEntry);work.updatedAt=modelsEntry.time;work.state=applyAction(work.state,modelsEntry);work.events.push(modelsEntry);work.revision=modelsEntry.revision;
   return eventAck(route,modelsEntry);
  }

  if(request.method()!=='GET'){unexpected.push({path,method:request.method()});return route.fulfill({status:400,json:{error:'Preview must not execute a mutation.'}});}
  let value;
  if(path==='/api/auth/me')value={user};else if(path==='/api/workspaces')value=[work];else if(path==='/api/workspaces/'+work.id)value=work;
  else if(path.endsWith('/models'))value=models;
  else if(path==='/api/organisms'||path.endsWith('/chromosomes')||path.includes('/alphafold/'))value=[];
  else if(path.endsWith('/computation-policies'))value={policies:[],runs:[]};
  else{unexpected.push({path,method:request.method()});return route.fulfill({status:404,json:{error:'Undeclared preview fixture read.'}});}
  if(path==='/api/workspaces/'+work.id)return fulfillPublishedWorkspaceFixture(route,value);
  return route.fulfill({json:value});
 });
 const command=async label=>{await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill(label);await palette.getByRole('button',{name:label,exact:true}).click();};
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');
  const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill('Train model');
  await palette.getByRole('button',{name:'Train model',exact:true}).click();
  const pairs=[{function:'SIMULATED training one',dna:'ACGT'},{function:'SIMULATED training two',dna:'TGCA'}];
  const validationPairs=Array.from({length:1003},(_,i)=>({function:`SIMULATED validation ${i+1}`,dna:'ACGT',extra:{ordinal:i+1}}));
  const raw=JSON.stringify({steps:1,maxTokens:64,learningRate:.001,pairs,validationPairs}).replace(/}$/,',"unknown":9007199254740993,"duplicate":1,"duplicate":2}\n');
  const editor=page.locator('#training-config');await editor.fill(raw);
  const preview=page.locator('details[aria-label="Training dataset preview"]');
  await expect(preview.locator('[data-training-row]')).toHaveCount(0);
  await preview.locator('summary').click();await expect(preview).toContainText('1005 supplied rows checked; 0 invalid rows.');
  await expect(preview.locator('[data-training-row]')).toHaveCount(27);
  for(let i=0;i<40;i++)await preview.getByRole('button',{name:'Next validationPairs page',exact:true}).click();
  await expect(preview.locator('[data-training-row="validationPairs"]')).toHaveCount(3);
  await expect(preview.locator('[data-training-row="validationPairs"]').last()).toHaveAttribute('data-original-ordinal','1003');
  await preview.getByRole('button',{name:'Inspect validationPairs row 1003',exact:true}).click();
  const original=preview.getByRole('region',{name:'Original parsed training pair',exact:true});
  await expect(original).toContainText('SIMULATED validation 1003');await expect(original).toContainText('"ordinal": 1003');
  await expect(editor).toHaveValue(raw);
  const downloaded=page.waitForEvent('download');await page.getByRole('button',{name:'Export dataset',exact:true}).click();
  const download=await downloaded;expect(await readFile(await download.path(),'utf8')).toBe(raw);
  await command('Generate candidate');
  const chooser=page.getByRole('combobox',{name:'Trained model',exact:true});
  await expect(chooser.locator('option[value="SIMULATED-model-A"]')).toContainText('SIMULATED-model-A');
  await expect(chooser.locator('option[value="SIMULATED-model-B"]')).toContainText('SIMULATED-model-B');
  await chooser.selectOption('SIMULATED-model-B');
  const metadata=page.getByRole('region',{name:'Selected completed model metadata',exact:true});
  await expect(metadata).toContainText('SIMULATED-revision-B');await expect(metadata).toContainText('2'.repeat(64));
  await expect(metadata).toContainText('Validation pairs: 0');await expect(editor).toHaveValue(raw);
  await chooser.selectOption('SIMULATED-model-A');await expect(metadata).toContainText('SIMULATED-revision-A');
  await expect(metadata).not.toContainText('SIMULATED-revision-B');await expect(editor).toHaveValue(raw);
  await command('Train model');await editor.fill('{');await expect(preview).toContainText('No dataset rows evaluated.');await expect(preview.locator('[data-training-row]')).toHaveCount(0);
  expect(unexpected).toEqual([]);expect(errors).toEqual([]);expect(work.revision).toBe(0);expect(work.events).toEqual([]);

  // LAST: preserve every original no-computation/draft/export gate above, then
  // exercise the actual visible and accessible primary family entry.
  const entryBaseline=structuredClone(work);modelsEntryEnabled=true;
  const modelsEntryButton=page.getByRole('navigation',{name:'Workspace modes',exact:true}).getByRole('button',{name:'Models',exact:true});
  await expect(modelsEntryButton).toBeVisible();await expect(modelsEntryButton).toHaveText('Models');await modelsEntryButton.click();
  await expect.poll(()=>modelsEntry?.revision).toBe(entryBaseline.revision+1);
  await expect(page.locator('.tool-drawer > .tool-drawer-content section.optimization').getByRole('heading',{name:'Models',exact:true})).toBeVisible();
  expect(work.state).toEqual(applyAction(entryBaseline.state,modelsEntry));expect(work.events).toEqual([...entryBaseline.events,modelsEntry]);expect(work.state.sequence).toBe(entryBaseline.state.sequence);
  await testInfo.attach('actual-primary-models-entry',{body:JSON.stringify({event:modelsEntry,revision:work.revision}),contentType:'application/json'});
 }finally{await testInfo.attach('bounded-training-preview-diagnostics',{body:JSON.stringify({unexpected,errors}),contentType:'application/json'});}
});
