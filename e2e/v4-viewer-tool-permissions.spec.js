import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {examples} from '../shared/examples.js';
import {createAnalysisRun,finishRemoteAnalysisRun,inputHash} from '../shared/analysis-run.js';
import {testAF3ProviderConfiguration,testAF3Capabilities} from '../tests/helpers/alphafold-provider-fixture.js';
async function json(response){expect(response.ok(),await response.text()).toBeTruthy();return response.json();}

for(const layout of ['studio','immersive'])test(`${layout}: live viewer tool inspection preserves drafts and results without mutation POSTs`,async({page,browser,baseURL})=>{
 await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:`Viewer live tools ${layout}`}}));
 async function command(type,payload){work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;}
 await command('load',{genome:'custom',chrom:'viewer-tools',start:0,sequence:'ACGT'.repeat(60),source:'SIMULATED',tracks:[]});
 const input=structuredClone(examples.ancestry),manifest=await createAnalysisRun({module:'ancestry',input,workspaceId:work.id,scope:'scenario',outputType:'table'});
 const result=await json(await page.request.post('/api/optimize/ancestry',{data:{...input,computation:{workspaceId:work.id,requestId:manifest.id,trigger:'user'}}}));
 await command('analysis',{kind:'ancestry',input,result,manifest:finishRemoteAnalysisRun(manifest,'completed',result)});
 const policy=await json(await page.request.post(`/api/workspaces/${work.id}/computation-policies`,{data:{name:'Owner ancestry policy',action:'optimization',provider:'local-optimizer',inputHash:await inputHash({kind:'ancestry',input}),maxRuns:1,maxConcurrent:1,expiresAt:Date.now()+3600000}}));
 const invitation=await json(await page.request.post(`/api/workspaces/${work.id}/invite`,{data:{role:'viewer'}})),context=await browser.newContext({baseURL,viewport:{width:1440,height:1000}}),client=await context.newPage();
 try{
  const {user}=await json(await client.request.post('/api/auth/guest',{data:{}}));await json(await client.request.post('/api/join',{data:{invite:invitation.invite}}));
  const raw=' \n'+JSON.stringify({...input,note:'Viewer local draft'},null,2)+'\n ';
  await client.addInitScript(({user,id,layout,raw})=>{
   localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));
   const save=(panel,field,value)=>localStorage.setItem('biolens:tool-draft:v2:'+JSON.stringify([user,id,panel,field]),JSON.stringify({version:2,value}));save('optimization','kind','ancestry');save('optimization:tool:ancestry','input',raw);save('optimization','ownership:ancestry',{dataset:true});
  },{user:user.id,id:work.id,layout,raw});
  const capabilities=testAF3Capabilities();capabilities.cancellation.supported=true;
  await client.route('**/api/alphafold/config',route=>route.fulfill({json:{...testAF3ProviderConfiguration('viewer-readonly-fixture',capabilities),cancellationSupported:true,legacyCancellationSupported:true}}));
  await client.route('**/api/alphafold/database/P04637',route=>route.fulfill({json:[{entryId:'AF-P04637-F1',accession:'P04637',uniprotAccession:'P04637',uniprotDescription:'Viewer public lookup',uniprotStart:1,uniprotEnd:2,latestVersion:6,cifUrl:'https://alphafold.ebi.ac.uk/files/AF-P04637-F1-model_v6.cif'}]}));
  await client.route('**/api/alphafold/database/P04637/structure?*',route=>route.fulfill({json:{coordinateMap:{status:'unavailable',reason:'Fixture has no coordinates',chains:[],provenance:{sha256:'fixture',fetchedAt:'2026-10-13T00:00:00Z'}}}}));
  const posts=[],errors=[];client.on('request',request=>{if(request.method()==='POST')posts.push(new URL(request.url()).pathname);});client.on('pageerror',error=>errors.push(error.message));
  const before=await json(await page.request.get(`/api/workspaces/${work.id}`));await client.goto('/');await expect(client.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  await client.getByRole('button',{name:'Optimization studio',exact:true}).click();const editor=client.locator('#solver-input'),optimization=client.locator('section.optimization').filter({has:editor});await expect(client.getByRole('status',{name:'Live project permissions',exact:true})).toContainText('Read-only shared project');await expect(editor).toHaveValue(raw);await expect(optimization.getByRole('button',{name:'Run optimization',exact:true})).toBeDisabled();
  await optimization.locator('.computation-policy > summary').click();
  // Policies are actor-private, not a shared-document result. A viewer must
  // not see or revoke the owner's policy; forced-callback unit cases separately
  // exercise disabled revocation of a viewer's own formerly editable policy.
  const viewerPolicies=await json(await client.request.get(`/api/workspaces/${work.id}/computation-policies`));expect(viewerPolicies.policies).toEqual([]);
  await expect(optimization.getByRole('button',{name:'Revoke Owner ancestry policy',exact:true})).toHaveCount(0);
  await expect(optimization.getByRole('button',{name:'Authorize this bounded input',exact:true})).toBeDisabled();
  const exportInput=optimization.getByRole('button',{name:'Export input',exact:true});await expect(exportInput).toBeVisible();
  const [downloaded]=await Promise.all([client.waitForEvent('download'),exportInput.click()]);expect(await fs.readFile(await downloaded.path(),'utf8')).toBe(raw);
  await optimization.locator('.saved-analyses > button').filter({hasText:'Ancestry estimation'}).click();await expect(optimization.locator('.ancestry-row')).toHaveCount(2);await expect(optimization).toContainText('relative likelihood');await expect(optimization).not.toContainText(/Run unknown|outcome-unconfirmed/);
  await client.getByRole('button',{name:'Research prototypes',exact:true}).click();await expect(client.getByRole('status',{name:'Live project permissions',exact:true})).toContainText('Inspection and exports remain available');await expect(client.getByRole('button',{name:'Run research model',exact:true})).toBeDisabled();
  await client.getByRole('navigation',{name:'Workspace modes',exact:true}).getByRole('button',{name:'Models',exact:true}).click();await expect(client.getByRole('status',{name:'Live project permissions',exact:true})).toContainText('Read-only shared project');const modelTasks=client.getByRole('group',{name:'Model task',exact:true});for(const [task,action] of [['Use pretrained','Run pretrained model'],['Train','Start supervised fine-tuning'],['Generate','Generate DNA']]){await modelTasks.getByRole('button',{name:task,exact:true}).click();await expect(modelTasks.getByRole('button',{name:task,exact:true})).toHaveAttribute('aria-pressed','true');await expect(client.getByRole('button',{name:action,exact:true})).toBeVisible();await expect(client.getByRole('button',{name:action,exact:true})).toBeDisabled();}
  await client.getByRole('button',{name:'AlphaFold',exact:true}).click();await expect(client.getByRole('status',{name:'Live project permissions',exact:true})).toContainText('Read-only shared project');await client.locator('#af-accession').fill('P04637');await client.getByRole('button',{name:'Look up AlphaFold database',exact:true}).click();await expect(client.getByRole('heading',{name:'Viewer public lookup',exact:true})).toBeVisible();
  const coordinates=client.waitForResponse(response=>new URL(response.url()).pathname==='/api/alphafold/database/P04637/structure');await client.getByRole('button',{name:'Check actual structure coordinates',exact:true}).click();expect((await coordinates).request().method()).toBe('GET');
  const proteinTasks=client.getByRole('group',{name:'Protein task',exact:true});for(const [task,action] of [['Similarity search','Find similar proteins'],['New prediction','Submit AlphaFold3 job']]){await proteinTasks.getByRole('button',{name:task,exact:true}).click();await expect(proteinTasks.getByRole('button',{name:task,exact:true})).toHaveAttribute('aria-pressed','true');await expect(client.getByRole('button',{name:action,exact:true})).toBeVisible();await expect(client.getByRole('button',{name:action,exact:true})).toBeDisabled();}await expect(client.getByRole('button',{name:'Open DNA in sequence editor',exact:true})).toBeEnabled();
  await client.getByRole('button',{name:'Optimization studio',exact:true}).click();await expect(optimization.locator('.ancestry-row')).toHaveCount(2);await expect(optimization.getByRole('button',{name:'Run optimization',exact:true})).toBeDisabled();
  const after=await json(await page.request.get(`/api/workspaces/${work.id}`));expect(after.revision).toBe(before.revision);expect(after.state.sequence).toBe(before.state.sequence);expect(after.state.analyses).toEqual(before.state.analyses);expect(posts).toEqual([]);expect(errors).toEqual([]);const policies=await json(await page.request.get(`/api/workspaces/${work.id}/computation-policies`));expect(policies.policies.find(item=>item.id===policy.id).enabled).toBe(true);
 }finally{await context.close();}
});
