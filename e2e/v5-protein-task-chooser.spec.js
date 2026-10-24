import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';

// Prospective actual App/commands/chooser; controlled SIMULATED database result.
// No provider, inference, consent grant, server mutation or synthetic UI event.
for(const layout of ['studio','immersive'])test(`${layout}: protein tasks reveal exact original fields and retain preparation through an explicit record handoff`,async({page},testInfo)=>{
 const user={id:'SIMULATED-chooser-'+layout,name:'SIMULATED chooser owner',guest:false};
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-chooser',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}});
 const work={id:'SIMULATED-chooser-'+layout,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},state,initial:structuredClone(state),revision:0,events:[]},original=structuredClone(work);
 const requests=[],writes=[],errors=[],unknown=[],rectangles=[];let overflow=false,configReads=0,evidenceReads=0,databaseReads=0;
 const keep=(rows,value)=>{if(rows.length>=64)overflow=true;else rows.push(value);};
 await page.addInitScript(({actor,id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));
  localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{actor:user.id,id:work.id,layout});
 page.on('pageerror',error=>keep(errors,error.message.slice(0,2000)));
 page.on('request',request=>{if(request.method()!=='POST')return;const body=request.postData()||'';if(body.length>4096)overflow=true;keep(writes,{path:new URL(request.url()).pathname,bytes:body.length});});
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname,base='/api/workspaces/'+work.id;keep(requests,{method:request.method(),path});
  if(request.method()!=='GET')return route.fulfill({status:400,json:{error:'No mutation authorized by chooser preparation'}});
  let value;
  if(path==='/api/auth/me')value={user};else if(path==='/api/workspaces')value=[work];else if(path===base)value=work;
  else if([base+'/models',base+'/alphafold/jobs',base+'/alphafold/similarity'].includes(path))value=[];
  else if(path===base+'/computation-policies')value={policies:[],runs:[]};
  else if(path===base+'/structure-evidence'){evidenceReads++;value=[];}
  else if(path==='/api/alphafold/config'){configReads++;value={configured:false,submissionReady:false,reason:'SIMULATED offline chooser; no provider configured'};}
  else if(path==='/api/alphafold/database/SIMULATED-P1'){databaseReads++;value=[{entryId:'SIMULATED-result',uniprotDescription:'SIMULATED existing result',uniprotSequence:'MPEPTIDE'}];}
  else if(path==='/api/organisms'||path.endsWith('/chromosomes'))value=[];
  else{keep(unknown,path);return route.fulfill({status:404,json:{error:'Undeclared chooser read'}});}
  return route.fulfill({json:value});
 });
 const command=async label=>{
  await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');
  const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill(label);await palette.getByRole('button',{name:label,exact:true}).click();
 };
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  await command('New structure prediction');
  const panel=page.locator('.alphafold-panel'),choices=panel.getByRole('group',{name:'Protein task',exact:true}),raw=panel.locator('#af-partners'),main=panel.locator('#af-sequence');
  for(const label of ['Existing structure','Similarity search','New prediction'])await expect(choices.getByRole('button',{name:label,exact:true})).toBeVisible();
  await expect(choices.getByRole('button',{name:'New prediction',exact:true})).toHaveAttribute('aria-pressed','true');await expect(main).toBeFocused();
  await expect(panel.locator('[data-protein-task-source="predict"]')).toBeVisible();await expect(panel.locator('[data-protein-task-source="predict"]')).toContainText('Linked working DNA');await expect(panel.locator('[data-protein-task-source="predict"]')).toContainText('source: SIMULATED');
  await expect(panel.locator('.studio-input')).toBeHidden();await expect(panel.locator('.studio-grid > :visible')).toHaveCount(1);
  await expect.poll(()=>configReads).toBe(1);await expect.poll(()=>evidenceReads).toBe(1);expect(databaseReads).toBe(0);
  const initialCounts={configReads,evidenceReads},location=page.locator('[data-current-location]'),locationBefore=await location.innerText();
  const bytes='[{"type":"rna","sequence":"ACGU","unknown":9007199254740993}]';await raw.fill(bytes);const originalRaw=await raw.elementHandle();
  await raw.press('Home');await raw.press('ArrowRight');await raw.press('ArrowRight');const caret=await raw.evaluate(node=>({start:node.selectionStart,end:node.selectionEnd}));
  await command('Protein similarity search');await expect(panel.locator('#af-protein')).toBeFocused();
  await expect(panel.locator('[data-protein-task-source="similarity"]')).toBeVisible();await expect(panel.locator('[data-protein-task-source="similarity"]')).toContainText('origin not recorded');
  await expect(choices.getByRole('button',{name:'Similarity search',exact:true})).toHaveAttribute('aria-pressed','true');await expect(main).toBeHidden();await expect(raw).toHaveValue(bytes);
  await command('Existing structure');await expect(panel.locator('#af-accession')).toBeFocused();
  await expect(choices.getByRole('button',{name:'Existing structure',exact:true})).toHaveAttribute('aria-pressed','true');await expect(panel.locator('#af-protein')).toBeHidden();
  await panel.locator('#af-accession').fill('SIMULATED-P1');await panel.getByRole('button',{name:'Look up AlphaFold database',exact:true}).click();
  await expect(panel.locator('[data-protein-task-source="existing"]')).toContainText('User-entered accession');
  await expect(panel.getByRole('heading',{name:'SIMULATED existing result',exact:true})).toBeVisible();expect(databaseReads).toBe(1);
  const beforeHandoff={configReads,evidenceReads,databaseReads},protein=panel.locator('#af-protein'),originalProtein=await protein.elementHandle();
  await panel.getByRole('button',{name:'Use protein for similarity search',exact:true}).click();
  await expect(protein).toBeVisible();await expect(protein).toBeFocused();await expect(protein).toHaveValue('MPEPTIDE');expect(await protein.evaluate((node,old)=>node===old,originalProtein)).toBe(true);
  await expect(choices.getByRole('button',{name:'Similarity search',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(panel.locator('[data-protein-task-source="similarity"]')).toContainText('Origin not recorded');
  expect({configReads,evidenceReads,databaseReads}).toEqual(beforeHandoff);expect(writes).toEqual([]);
  await command('New structure prediction');await expect(main).toBeFocused();await expect(raw).toHaveValue(bytes);
  expect(await raw.evaluate((node,old)=>node===old,originalRaw)).toBe(true);expect(await raw.evaluate(node=>({start:node.selectionStart,end:node.selectionEnd}))).toEqual(caret);
  await expect(panel.locator('#af3-transmission-consent')).not.toBeChecked();await expect(panel.locator('#af3-transmission-consent')).toBeDisabled();
  await expect(panel.getByLabel('Send this protein sequence and email to EMBL-EBI for BLAST.',{exact:true})).not.toBeChecked();
  await expect(panel.locator('.studio-input')).toBeHidden();await expect(panel.locator('.studio-grid > :visible')).toHaveCount(1);
  keep(rectangles,{phase:'prediction-return',input:await panel.locator('.studio-input').boundingBox(),output:await panel.locator('.studio-output').boundingBox()});expect(rectangles[0].input).toBe(null);expect(rectangles[0].output.height).toBeGreaterThan(0);
  const monitoring=panel.locator('.job-monitoring-compact'),monitorSummary=monitoring.locator(':scope > summary'),taskBounds=await choices.boundingBox(),scopeBounds=await panel.locator('[data-protein-task-source="predict"]').boundingBox(),monitorBounds=await monitorSummary.boundingBox();
  expect(taskBounds).not.toBe(null);expect(scopeBounds).not.toBe(null);expect(monitorBounds).not.toBe(null);expect(taskBounds.y).toBeLessThan(scopeBounds.y);expect(scopeBounds.y).toBeLessThan(monitorBounds.y);
  keep(rectangles,{phase:'task-first-hierarchy',task:taskBounds,scope:scopeBounds,monitor:monitorBounds});
  await expect(monitoring).not.toHaveAttribute('open','');
  await testInfo.attach('chooser-prediction-visible-layout',{body:await page.screenshot({path:testInfo.outputPath('chooser-prediction-visible-layout.png')}),contentType:'image/png'});
  await monitorSummary.focus();await monitorSummary.press('Space');await expect(monitoring).toHaveAttribute('open','');await expect(monitoring.getByRole('button',{name:'Stop monitoring',exact:true})).toBeVisible();await expect(monitoring.getByRole('button',{name:'Resume monitoring',exact:true})).toBeVisible();
  await monitorSummary.press('Space');await expect(monitoring).not.toHaveAttribute('open','');await monitorSummary.press('Space');
  await monitoring.getByRole('button',{name:'Stop monitoring',exact:true}).click();await expect(monitorSummary).toContainText('Paused by you; jobs continue');await expect(monitoring).toHaveAttribute('open','');
  await expect(monitoring.getByRole('button',{name:'Stop monitoring',exact:true})).toBeVisible();await expect(monitoring.getByRole('button',{name:'Stop monitoring',exact:true})).toBeDisabled();await expect(monitoring.getByRole('button',{name:'Resume monitoring',exact:true})).toBeVisible();
  await monitorSummary.focus();await monitorSummary.press('Space');await expect(monitoring).toHaveAttribute('open','');
  await testInfo.attach('chooser-critical-monitoring-layout',{body:await page.screenshot({path:testInfo.outputPath('chooser-critical-monitoring-layout.png')}),contentType:'image/png'});
  await expect(location).toHaveText(locationBefore);expect({configReads,evidenceReads}).toEqual(initialCounts);expect(databaseReads).toBe(1);
  expect(writes).toEqual([]);expect(unknown).toEqual([]);expect(errors).toEqual([]);expect(overflow).toBe(false);expect(work).toEqual(original);
 }finally{await testInfo.attach('bounded-protein-task-diagnostics',{body:JSON.stringify({requests,writes,unknown,errors,overflow,configReads,evidenceReads,databaseReads,rectangles}),contentType:'application/json'});}
});
