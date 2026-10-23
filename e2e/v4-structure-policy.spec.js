import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
import {parseImport} from '../shared/import-format.js';
import {parseStructureCoordinates} from '../shared/structure-coordinates.js';
import {inputHash} from '../shared/analysis-run.js';
import {parseGappedProteinHsps} from '../shared/protein-alignment.js';
import {testAF3ProviderConfiguration} from '../tests/helpers/alphafold-provider-fixture.js';

const cif=`data_fixture
loop_
_pdbx_poly_seq_scheme.asym_id
_pdbx_poly_seq_scheme.seq_id
_pdbx_poly_seq_scheme.mon_id
A 1 MET
A 2 GLY
A 3 ALA
loop_
_atom_site.label_atom_id
_atom_site.label_comp_id
_atom_site.label_asym_id
_atom_site.label_seq_id
_atom_site.auth_asym_id
_atom_site.auth_seq_id
_atom_site.Cartn_x
_atom_site.Cartn_y
_atom_site.Cartn_z
_atom_site.occupancy
_atom_site.pdbx_PDB_model_num
CA MET A 1 X 10 1 2 3 1 1
CA ALA A 3 X 12 4 5 6 1 1
`;
async function fixture(page,{verifiedAccession=null,similarityJobs=[]}={}){
  const user={guest:false,id:'structure-user',name:'Structure tester'};
  const rows=[['gene','ID=g'],['mRNA','ID=tx;Parent=g'],['exon','Parent=tx'],['CDS','Parent=tx']].map(([type,attrs])=>['synthetic','fixture',type,1,12,'.','+',type==='CDS'?0:'.',attrs].join('\t')).join('\n');
  const features=parseImport(rows,{format:'gff3',assembly:'custom'}).records;
  if(verifiedAccession)for(const feature of features){const model=feature.details?.transcriptModel;if(model)Object.assign(model,{accession:verifiedAccession,verifiedAccession:true,accessionProvenance:{source:'explicit synthetic fixture',verification:'declared synthetic identity'}});}
  const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'synthetic',start:0,sequence:'ATGGGTGCTTAA',source:'Custom',tracks:[{id:'transcripts',source:'User import',kind:'gene',features}]}});
  state.view={...state.view,center:6,span:36,sceneLevel:'sequence',dockOpen:true};
  const work={id:'structure-document',owner:user.id,name:'Structure fixture',state,initial:structuredClone(state),events:[],revision:0,members:[user],structureEvidence:[]};
  const record={entryId:'AF-P12345-F1',uniprotAccession:'P12345',uniprotSequence:'MGA',uniprotStart:1,uniprotEnd:3,latestVersion:6,cifUrl:'https://alphafold.ebi.ac.uk/files/AF-P12345-F1-model_v6.cif'};
  const coordinateMap={...parseStructureCoordinates(cif),provenance:{sha256:'1'.repeat(64),fetchedAt:'2026-10-09T00:00:00Z',url:record.cifUrl}};
  const policies=[],requests=[],errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>localStorage.setItem('biolens:hints-dismissed','1'));
  await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname,post=route.request().method()==='POST';let data=work;
    if(post)requests.push({path,body:route.request().postDataJSON()});
    if(path==='/api/auth/me')data={user};
    else if(path==='/api/organisms'||path.endsWith('/chromosomes'))data=[];
    else if(path==='/api/workspaces')data=[work];
    else if(path==='/api/alphafold/config')data={...testAF3ProviderConfiguration('fixture-af3'),cancellationSupported:false,legacyCancellationSupported:false};
    else if(path.endsWith('/alphafold/similarity'))data=similarityJobs;
    else if(path.endsWith('/models'))data=[{id:'completed-fixture-model',status:'complete',createdAt:'2026-10-09T00:00:00Z',metrics:{steps:1,trainableParameters:8,trainLoss:1,validationLoss:null,losses:[1]},files:[]}];
    else if(path==='/api/research/artifacts'||path==='/api/guides')data=[];
    else if(path==='/api/alphafold/database/P12345')data=[record];
    else if(path.endsWith('/structure-evidence')){
      if(post){const evidence={id:'coordinates-1',record,coordinateMap,coordinateMapHash:'2'.repeat(64),content:'parsed-coordinate-map-bundled',origin:{revision:work.revision,genome:'custom',chrom:'synthetic',start0:0,sequenceHash:'3'.repeat(64)},omissionReason:null};work.structureEvidence=[evidence];data={coordinateMap,evidence};}
      else data=work.structureEvidence;
    }else if(path.endsWith('/computation-policies')){
      if(post){data={...route.request().postDataJSON(),id:'policy-'+(policies.length+1),enabled:true,activation:{status:'dispatched',requestId:'exact-once-request',jobId:'prepared-job'}};policies.push(data);}
      else data={policies,runs:[]};
    }else if(path.endsWith('/events')){const body=route.request().postDataJSON(),event={...body,revision:++work.revision,userId:user.id,time:Date.now()};work.events.push(event);work.state=applyAction(work.state,event);data={workspace:work,event};}
    else if(path.endsWith('/models')||path.includes('/alphafold/jobs')||path.includes('/alphafold/similarity')||path.includes('/search'))data=[];
    await route.fulfill({json:data});
  });
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  return {work,requests,policies,errors};
}
for(const mode of ['Studio','Immersive'])test(`${mode}: automatic policy arming sends one immutable consented input and never resubmits on panel/reload`,async({page})=>{
  const {requests,policies,errors}=await fixture(page);
  async function command(name){
    await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');
    const dialog=page.getByRole('dialog',{name:'Command palette',exact:true});await expect(dialog).toBeVisible();
    await dialog.getByRole('searchbox',{name:'Search commands',exact:true}).fill(name);
    await dialog.getByRole('button',{name,exact:true}).click();await expect(dialog).toHaveCount(0);
  }
  await command(`Switch to ${mode}`);await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',mode.toLowerCase());
  await command('New structure prediction');
  await page.locator('#af-sequence').fill('GATTACA');
  const policy=page.locator('.computation-policy').filter({has:page.locator('[aria-label="alphafold3 authorization"]')});
  await policy.locator('summary').click();
  await policy.getByRole('textbox',{name:'Policy name',exact:true}).fill('One deliberate fixture run');
  await policy.getByRole('checkbox',{name:/Automatically execute this exact prepared input ONCE/}).check();
  await expect(policy.getByRole('button',{name:'Arm one immediate automatic run'})).toBeDisabled();
  await page.getByRole('checkbox',{name:/I agree to send these sequences/}).check();
  await policy.getByRole('button',{name:'Arm one immediate automatic run'}).click();
  await expect.poll(()=>policies.length).toBe(1);
  const declaration=testAF3ProviderConfiguration('fixture-af3');
  expect(policies[0]).toMatchObject({mode:'automatic-exact-once',maxRuns:1,confirmAutomatic:true,consent:true,input:{input:{sequence:'GATTACA'},providerIdentity:declaration.providerIdentity,providerContractHash:declaration.providerContractHash}});
  expect(policies[0].inputHash).toBe(await inputHash(policies[0].input));
  expect(policies[0].inputHash).toMatch(/^[a-f0-9]{64}$/);
  await expect(policy).toContainText('automatic activation dispatched');
  await page.getByRole('button',{name:'Close tool panel'}).click();
  const otherMode=mode==='Studio'?'Immersive':'Studio';await command(`Switch to ${otherMode}`);await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',otherMode.toLowerCase());
  await page.reload();await command('New structure prediction');
  await policy.locator('summary').click();await expect(policy).toContainText('automatic activation dispatched');
  expect(requests.filter(request=>request.path.endsWith('/computation-policies'))).toHaveLength(1);
  expect(requests.filter(request=>request.path.endsWith('/alphafold/jobs'))).toHaveLength(0);
  expect(errors).toEqual([]);
});

for(const mode of ['Studio','Immersive'])test(`${mode}: delayed automatic accession lookup cannot replace the newer explicitly selected alignment`,async({page})=>{
  const hsp=parseGappedProteinHsps('Score = 20 bits\nQuery 1 MGA 3\nSbjct 1 MGS 3\n')[0];
  const {errors,requests}=await fixture(page,{verifiedAccession:'P12345',similarityJobs:[{id:'retained-alignment-job',status:'FINISHED',sequence:'MGA',hits:[{accession:'P23456',alignments:[hsp]}]}]});
  let release,started=0,completed=0;const gate=new Promise(resolve=>release=resolve);
  await page.route('**/api/alphafold/database/*',async route=>{
    const accession=new URL(route.request().url()).pathname.split('/').at(-1);
    if(accession==='P12345'){started++;await gate;completed++;}
    await route.fulfill({json:[{entryId:`AF-${accession}-F1`,uniprotAccession:accession,uniprotSequence:accession==='P12345'?'MGA':'MGS',uniprotStart:1,uniprotEnd:3,uniprotDescription:accession==='P12345'?'Older automatic record':'Latest explicitly aligned record'}]});
  });
  try{
    await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:mode,exact:true}).click();
    await page.getByRole('button',{name:'AlphaFold',exact:true}).click();
    await expect.poll(()=>started).toBe(1);
    await page.getByRole('button',{name:'Map explicit alignment 1 to P23456',exact:true}).click();
    await expect(page.getByRole('heading',{name:'Latest explicitly aligned record',exact:true})).toBeVisible();
    const mapping=page.locator('.structure-residue-mapping');
    await expect(mapping).toContainText('Applicability: related-via-explicit-alignment');
    await expect(mapping).toContainText('Alignment job retained-alignment-job');
    const lateResponse=page.waitForResponse(response=>response.url().endsWith('/alphafold/database/P12345'));
    release();await expect.poll(()=>completed).toBe(1);
    // Wait for the late HTTP response to actually settle and render, not merely
    // for the fixture to start fulfilling it.
    await (await lateResponse).finished();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await expect(page.getByRole('heading',{name:'Older automatic record',exact:true})).toHaveCount(0);
    await expect(page.locator('#af-accession')).toHaveValue('P23456');
    await expect(mapping).toContainText('Applicability: related-via-explicit-alignment');
    await expect(mapping).toContainText('Alignment job retained-alignment-job');
    expect(requests.filter(request=>request.path.endsWith('/alphafold/jobs')||request.path.endsWith('/alphafold/similarity'))).toHaveLength(0);
    expect(errors).toEqual([]);
  }finally{release();}
});

const additionalPolicies=[
  {action:'optimization',provider:'local-optimizer',panel:'Optimization studio'},
  {action:'research',provider:'local-research',panel:'Research prototypes'},
  {action:'generation',provider:'local-generation',panel:'Inverse design lab'},
  {action:'protein-similarity',provider:'embl-ebi-blastp',panel:'AlphaFold'},
];
for(const mode of ['Studio','Immersive'])for(const scenario of additionalPolicies)test(`${mode}: ${scenario.action} automatic policy captures exact prepared input only after consented arming`,async({page})=>{
  const {requests,policies,work,errors}=await fixture(page),original=work.state.sequence;
  const layouts=page.getByRole('group',{name:'Workspace layout'});
  await layouts.getByRole('button',{name:mode,exact:true}).click();
  await page.getByRole('button',{name:scenario.panel,exact:true}).click();
  let expected;
  if(scenario.action==='optimization'){
    await page.getByRole('button',{name:'Motif detection',exact:true}).click();
    expected={kind:'motif',input:{sequence:'GAATTC',pattern:'GAATTC'}};
    await page.locator('#solver-input').fill(JSON.stringify(expected.input));
  }else if(scenario.action==='research'){
    expected={kind:'rare',input:JSON.parse(await page.locator('#research-input').inputValue())};
  }else if(scenario.action==='generation'){
    await page.getByRole('combobox',{name:'Trained model',exact:true}).selectOption('completed-fixture-model');
    await page.getByRole('textbox',{name:'Desired function',exact:true}).fill('Synthetic acceptance candidate');
    await page.getByRole('spinbutton',{name:'Generation temperature',exact:true}).fill('0.3');
    expected={modelId:'completed-fixture-model',function:'Synthetic acceptance candidate',maxTokens:100,temperature:0.3};
  }else{
    await page.locator('#af-protein').fill('MGA');await page.locator('#af-email').fill('scientist@example.org');
    expected={sequence:'MGA',email:'scientist@example.org'};
  }
  const policy=page.locator('.computation-policy').filter({has:page.locator(`[aria-label="${scenario.action} authorization"]`)});
  await policy.locator('summary').click();
  await policy.getByRole('textbox',{name:'Policy name',exact:true}).fill(`${scenario.action} exact input`);
  await policy.getByRole('checkbox',{name:/Automatically execute this exact prepared input ONCE/}).check();
  await expect(policy.getByRole('button',{name:'Arm one immediate automatic run'})).toBeDisabled();
  // AUT17 permits deterministic candidate preparation; it creates no job and
  // invokes no optimizer/provider. Keep it separately bounded and inspectable.
  const guidePreparations=requests.filter(request=>request.path==='/api/guides');
  expect(guidePreparations).toHaveLength(scenario.action==='optimization'?1:0);
  if(guidePreparations.length)expect(guidePreparations[0].body).toMatchObject({sequence:original,chrom:'synthetic',offset:0});
  expect(requests.filter(request=>!request.path.endsWith('/events')&&request.path!=='/api/guides')).toEqual([]);
  const consent=page.getByRole('checkbox',{name:scenario.action==='protein-similarity'?/Send this protein sequence and email/:new RegExp(`Authorize local ${scenario.action} computation`)});
  await consent.check();await policy.getByRole('button',{name:'Arm one immediate automatic run'}).click();
  await expect.poll(()=>policies.length).toBe(1);
  expect(policies[0]).toMatchObject({action:scenario.action,provider:scenario.provider,mode:'automatic-exact-once',confirmAutomatic:true,consent:true,maxRuns:1,input:expected,inputHash:await inputHash(expected)});
  await page.getByRole('button',{name:'Close tool panel'}).click();
  await layouts.getByRole('button',{name:mode==='Studio'?'Immersive':'Studio',exact:true}).click();
  await page.reload();await page.getByRole('button',{name:scenario.panel,exact:true}).click();
  await policy.locator('summary').click();await expect(policy).toContainText('automatic activation dispatched');
  expect(requests.filter(request=>!request.path.endsWith('/events')&&request.path!=='/api/guides')).toHaveLength(1);
  expect(requests.filter(request=>request.path==='/api/guides')).toHaveLength(guidePreparations.length);
  expect(work.state.sequence).toBe(original);expect(errors).toEqual([]);
});

for(const mode of ['Studio','Immersive'])test(`${mode}: same-origin structure evidence survives reload, exports missing coordinates, and rejects changed protein correspondence`,async({page})=>{
  const {work,requests,errors}=await fixture(page);
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:mode,exact:true}).click();
  await page.getByRole('button',{name:'AlphaFold',exact:true}).click();
  await page.locator('#af-accession').fill('P12345');await page.getByRole('button',{name:'Look up AlphaFold database'}).click();
  const mapping=page.locator('.structure-residue-mapping');
  await expect(mapping).toContainText('Applicability: exact-sequence');
  await mapping.getByRole('button',{name:'Check actual structure coordinates'}).click();
  await expect(mapping).toContainText('Coordinate availability: sequence-validated');
  await mapping.locator('summary').filter({hasText:'Coordinate presence by query residue'}).click();
  await expect(mapping).toContainText('Query 2: missing');
  const download=page.waitForEvent('download');await mapping.getByRole('button',{name:'Export coordinates and correspondence'}).click();
  const exported=JSON.parse(await fs.readFile(await (await download).path(),'utf8'));
  expect(exported.coordinateMap.chains[0].missingLabelSeqIds).toEqual([2]);
  expect(exported.evidence.content).toBe('parsed-coordinate-map-bundled');
  expect(exported.coordinateMap.provenance.sha256).toBe('1'.repeat(64));
  expect(exported.mapping.mapped).toHaveLength(3);
  await page.reload();await page.getByRole('button',{name:'AlphaFold',exact:true}).click();
  await expect(mapping).toContainText('Recorded evidence: parsed-coordinate-map-bundled');
  const input=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
  if(!await input.isVisible())await page.getByRole('button',{name:'Toggle sequence dock'}).click();
  await input.fill('ATGGGTTCTTAA');
  await expect.poll(()=>work.state.sequence).toBe('ATGGGTTCTTAA');
  await expect(mapping).not.toContainText('Applicability: exact-sequence');
  await expect(mapping).toContainText('Applicability: reference-only');
  await expect(mapping.locator('summary').filter({hasText:'Residue-to-genome correspondence'})).toHaveCount(0);
  expect(requests.filter(request=>request.path.endsWith('/structure-evidence'))).toHaveLength(1);
  expect(work.structureEvidence[0].record.uniprotSequence).toBe('MGA');expect(errors).toEqual([]);
});
