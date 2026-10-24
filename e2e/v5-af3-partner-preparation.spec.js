import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';

// Actual App/command/parent/partner form and native offline download only.
// Controlled recorded/local fixture: no provider, consent grant or job execution.
for(const layout of ['studio','immersive'])test(`${layout}: explicit partner fields mirror raw JSON losslessly and export only on deliberate action`,async({page},testInfo)=>{
 const user={id:'SIMULATED-partner-native-'+layout,name:'SIMULATED partner owner',guest:false},sequence='ACGT'.repeat(24);
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-partners',start:0,sequence,source:'SIMULATED',tracks:[]}}),work={id:'SIMULATED-partners-'+layout,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},state,initial:structuredClone(state),revision:0,events:[]},original=structuredClone(work);
 const requests=[],writes=[],unknown=[],errors=[];let overflow=false,configReads=0,evidenceReads=0;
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
  if(request.method()!=='GET')return route.fulfill({status:400,json:{error:'No mutation authorized by local partner preparation'}});
  let value;
  if(path==='/api/auth/me')value={user};else if(path==='/api/workspaces')value=[work];else if(path===base)value=work;
  else if([base+'/models',base+'/alphafold/jobs',base+'/alphafold/similarity'].includes(path))value=[];
  else if(path===base+'/computation-policies')value={policies:[],runs:[]};
  else if(path===base+'/structure-evidence'){evidenceReads++;value=[];}
  else if(path==='/api/alphafold/config'){configReads++;value={configured:false,submissionReady:false,capabilityStatus:'missing',providerIdentity:null,providerContractHash:null,manifest:null,cancellationSupported:false,legacyCancellationSupported:false,reason:'SIMULATED offline preparation; no provider configured'};}
  else if(path==='/api/organisms'||path.endsWith('/chromosomes'))value=[];
  else{keep(unknown,path);return route.fulfill({status:404,json:{error:'Undeclared partner fixture read'}});}
  return route.fulfill({json:value});
 });
 let mirror='';
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');
  const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill('New structure prediction');await palette.getByRole('button',{name:'New structure prediction',exact:true}).click();
  const readiness=page.getByRole('status',{name:'AF3 new submission readiness',exact:true});await expect(readiness).toContainText('No backend configured');expect(configReads).toBe(1);await expect.poll(()=>evidenceReads).toBe(1);
  const taskChoice=page.getByRole('group',{name:'Protein task',exact:true});await expect(taskChoice.getByRole('button',{name:'New prediction',exact:true})).toHaveAttribute('aria-pressed','true');await expect(page.locator('#af-sequence')).toBeFocused();await expect(page.locator('.alphafold-panel .studio-input')).toBeHidden();
  await expect(page.locator('[data-protein-task-source="predict"]')).toBeVisible();await expect(page.locator('[data-protein-task-source="predict"]')).toContainText('Linked working DNA');
  const readsBefore={configReads,evidenceReads},location=page.locator('[data-current-location]'),locationBefore=await location.innerText(),advanced=page.locator('#af-partners'),consent=page.locator('#af3-transmission-consent'),searchConsent=page.getByLabel('Send this protein sequence and email to EMBL-EBI for BLAST.',{exact:true});
  await expect(consent).not.toBeChecked();await expect(consent).toBeDisabled();await expect(searchConsent).not.toBeChecked();await expect(page.getByRole('button',{name:'Submit AlphaFold3 job',exact:true})).toBeDisabled();
  await page.locator('#af-name').fill('SIMULATED partner export');await page.locator('#af-seed').fill('7');
  const raw='[{"type":"dna","id":null,"sequence":"ac gt","unknown":{"n":9007199254740993,"z":-0,"e":1e+02},"dup":1,"dup":2},{"type":"rna","sequence":"ac gu"}]';await advanced.fill(raw);
  const first=page.getByLabel('Partner 1 sequence',{exact:true}),firstNode=await first.elementHandle();await first.fill('>dna-partner\nac ga');expect(await first.evaluate((node,original)=>node===original,firstNode)).toBe(true);
  await expect(advanced).toHaveValue(raw.replace('"sequence":"ac gt"','"sequence":'+JSON.stringify('>dna-partner\nac ga')));
  await page.getByRole('combobox',{name:'New partner chain type',exact:true}).selectOption('protein');await page.getByRole('button',{name:'Add partner chain',exact:true}).click();
  await page.getByLabel('Partner 3 sequence',{exact:true}).fill('>protein\nmpeptide');await page.getByLabel('Partner 3 ID',{exact:true}).fill('ZZ');const proteinNode=await page.getByLabel('Partner 3 sequence',{exact:true}).elementHandle();
  await page.getByRole('button',{name:'Move partner 3 up',exact:true}).click();expect(await page.getByLabel('Partner 2 sequence',{exact:true}).evaluate((node,original)=>node===original,proteinNode)).toBe(true);
  await page.getByRole('combobox',{name:'New partner chain type',exact:true}).selectOption('dna');await page.getByRole('button',{name:'Add partner chain',exact:true}).click();await page.getByLabel('Partner 4 sequence',{exact:true}).fill('ACGT');await page.getByRole('button',{name:'Remove partner 4',exact:true}).click();
  mirror=await advanced.inputValue();if(mirror.length>4096)overflow=true;expect(mirror).toContain('"unknown":{"n":9007199254740993,"z":-0,"e":1e+02},"dup":1,"dup":2');const partners=JSON.parse(mirror);expect(partners.map(row=>row.type)).toEqual(['dna','protein','rna']);expect(partners[0].id).toBe(null);expect(partners[1].id).toBe('ZZ');expect(Object.hasOwn(partners[2],'id')).toBe(false);
  await expect(consent).not.toBeChecked();await expect(searchConsent).not.toBeChecked();expect({configReads,evidenceReads}).toEqual(readsBefore);expect(writes).toEqual([]);
  const download=page.waitForEvent('download');await page.getByRole('button',{name:'Export AlphaFold3 JSON',exact:true}).click();const exported=JSON.parse(await readFile(await (await download).path(),'utf8'));
  expect(exported).toEqual({name:'SIMULATED partner export',modelSeeds:[7],sequences:[{dna:{id:'A',sequence}},{dna:{id:'B',sequence:'ACGA'}},{protein:{id:'ZZ',sequence:'MPEPTIDE'}},{rna:{id:'D',sequence:'ACGU'}}],dialect:'alphafold3',version:1});
  await expect(advanced).toHaveValue(mirror);await expect(page.locator('#af-sequence')).toHaveValue(sequence);await expect(location).toHaveText(locationBefore);await expect(consent).not.toBeChecked();await expect(searchConsent).not.toBeChecked();expect({configReads,evidenceReads}).toEqual(readsBefore);
  expect(writes).toEqual([]);expect(unknown).toEqual([]);expect(errors).toEqual([]);expect(overflow).toBe(false);expect(work).toEqual(original);
 }finally{await testInfo.attach('bounded-partner-preparation-diagnostics',{body:JSON.stringify({requests,writes,unknown,errors,overflow,configReads,evidenceReads,mirrorCodeUnits:mirror.length,mirrorTruncated:mirror.length>4096,mirrorExcerpt:mirror.slice(0,4096)}),contentType:'application/json'});}
});
