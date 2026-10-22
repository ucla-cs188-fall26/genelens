import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
import {parseStructureCoordinates} from '../shared/structure-coordinates.js';

// Controlled HTTP provider metadata and synthetic mmCIF, real application,
// local transcript worker, mapping/export functions and native keyboard UI.
// Not live provider, biological identity, server durability or latency evidence.
for(const layout of ['Studio','Immersive'])test(`${layout}: live structure inventories expose every original residue through keyboard paging`,async({page},testInfo)=>{
 const user={id:'structure-inventory-user',name:'Synthetic structure inspector',guest:false};
 const sequence='GCT'.repeat(129),protein='A'.repeat(129),entryId='SIMULATED-RESIDUE-INVENTORY';
 const gene={id:'synthetic-cds',name:'SIMULATED CDS',start:0,end:387,strand:'+',details:{name:'SIMULATED-TX',genome:'custom',chrom:'synthetic-protein',exonStarts:[0],exonEnds:[387],cdsStart:0,cdsEnd:387,transl_table:1}};
 const track={id:'synthetic-transcripts',kind:'genes',label:'SIMULATED transcript source',source:'SIMULATED',sourceVersion:'synthetic-v1',features:[gene]};
 const state=applyAction(initialState(),{id:'synthetic-load',type:'load',payload:{genome:'custom',chrom:'synthetic-protein',start:0,sequence,source:'SIMULATED',tracks:[track]}});
 state.view={...state.view,center:193.5,span:387,sceneLevel:'sequence',dockOpen:false};
 const work={id:'structure-inventory-work',owner:user.id,state,initial:structuredClone(state),events:[],revision:0,members:[user],structureEvidence:[],structureCorrespondences:[]};
 const original=structuredClone(work),requests=[],errors=[];
 const scheme='data_synthetic\nloop_\n_pdbx_poly_seq_scheme.asym_id\n_pdbx_poly_seq_scheme.entity_id\n_pdbx_poly_seq_scheme.seq_id\n_pdbx_poly_seq_scheme.mon_id\n_pdbx_poly_seq_scheme.auth_seq_num\n_pdbx_poly_seq_scheme.pdb_strand_id\n_pdbx_poly_seq_scheme.pdb_ins_code\n'+Array.from({length:129},(_,i)=>`A 1 ${i+1} ALA ${i===100?'9001':i+1} X ${i===100?'B':'.'}`).join('\n')+'\n';
 const atoms='loop_\n_atom_site.id\n_atom_site.label_atom_id\n_atom_site.type_symbol\n_atom_site.label_alt_id\n_atom_site.label_comp_id\n_atom_site.label_asym_id\n_atom_site.label_entity_id\n_atom_site.label_seq_id\n_atom_site.auth_asym_id\n_atom_site.auth_seq_id\n_atom_site.pdbx_PDB_ins_code\n_atom_site.Cartn_x\n_atom_site.Cartn_y\n_atom_site.Cartn_z\n_atom_site.occupancy\n_atom_site.pdbx_PDB_model_num\n1 CA C A ALA A 1 101 X 9001 B 1 2 3 1 2\n';
 const coordinateMap=parseStructureCoordinates(scheme+atoms),record={entryId,uniprotAccession:'P69905',uniprotDescription:'SIMULATED correspondence inventory',uniprotStart:1,uniprotEnd:129,uniprotSequence:protein,coordinateMap};
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(({userId,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:layout:'+userId,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:false,orfs:false,guides:false,primers:false}));},{userId:user.id,layout});
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname,method=route.request().method();requests.push({path,method,...(method==='POST'?{body:route.request().postDataJSON()}:{})});let data=[];
  if(path==='/api/auth/me')data={user};else if(path==='/api/organisms')data=[];else if(path==='/api/workspaces')data=[work];else if(path===`/api/workspaces/${work.id}`)data=work;
  else if(path==='/api/alphafold/config')data={configured:false,submissionReady:false,capabilityStatus:'missing',cancellationSupported:false};
  else if(path==='/api/alphafold/database/P69905')data=[record];
  else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};
  else if(path.endsWith('/events')){const body=route.request().postDataJSON(),event={...body,revision:++work.revision,userId:user.id,time:Date.now()};work.events.push(event);work.state=applyAction(work.state,event);data={workspace:work,event};}
  await route.fulfill({json:data});
 });
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout.toLowerCase());await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 await page.getByRole('button',{name:'AlphaFold',exact:true}).click();await expect(page.getByRole('heading',{name:'AlphaFold',exact:true})).toBeVisible();
 await page.locator('#af-accession').fill('P69905');await page.getByRole('button',{name:'Look up AlphaFold database',exact:true}).click();
 const inventory=page.locator('.structure-residue-mapping');await expect(inventory).toContainText('Applicability: exact-sequence');await expect(inventory).toContainText('Coordinate availability: sequence-validated');
 const coordinates=inventory.locator('details').filter({has:page.locator('summary').filter({hasText:/^Coordinate presence by query residue$/})}),genomic=inventory.locator('details').filter({has:page.locator('summary').filter({hasText:/^Residue-to-genome correspondence$/})});
 for(const disclosure of [coordinates,genomic]){const summary=disclosure.locator(':scope > summary');await summary.focus();await summary.press('Space');await expect(disclosure).toHaveAttribute('open','');}
 await expect(coordinates.locator('li')).toHaveCount(100);await expect(genomic.locator('li')).toHaveCount(100);await expect(inventory.getByRole('region',{name:'Residue inventory paging',exact:true})).toContainText('Showing mappings 1–100 of 129 · 29 not shown on this page');
 const exportRun=async()=>{const waiting=page.waitForEvent('download');await inventory.getByRole('button',{name:'Export coordinates and correspondence',exact:true}).click();return JSON.parse(await readFile(await(await waiting).path(),'utf8'));};
 const before=await exportRun(),next=inventory.getByRole('button',{name:'Next residue mappings',exact:true});await next.focus();await next.press('Enter');
 await expect(coordinates.locator('li')).toHaveCount(29);await expect(genomic.locator('li')).toHaveCount(29);await expect(genomic.locator('ol')).toHaveAttribute('start','101');
 await expect(coordinates.locator('li').first()).toHaveText('Query 101: available · chain A, label 101, author 9001B, available, models [2], altlocs [A]');await expect(coordinates.locator('li').last()).toContainText('Query 129: missing');
 await expect(genomic.locator('li').first()).toContainText('Residue 101 A (GCT) · working [300, 301, 302] · source [300, 301, 302]');await expect(genomic.locator('li').last()).toContainText('Residue 129 A');await expect(next).toBeDisabled();
 await expect(inventory.getByRole('region',{name:'Residue inventory paging',exact:true})).toContainText('Showing mappings 101–129 of 129 · 100 not shown on this page');
 const after=await exportRun();expect(after).toEqual(before);expect(after.mapping.mapped).toHaveLength(129);expect(after.queryContext.protein).toBe(protein);expect(after.coordinateMap).toEqual(JSON.parse(JSON.stringify(coordinateMap)));expect(after.mapping.mapped[100].coordinates.chains[0]).toMatchObject({labelAsymId:'A',labelSeqId:101,authSeqId:'9001',insertionCode:'B',models:[2],alternateLocations:['A']});
 const previous=inventory.getByRole('button',{name:'Previous residue mappings',exact:true});await previous.focus();await previous.press('Space');await expect(coordinates.locator('li')).toHaveCount(100);await expect(genomic.locator('li')).toHaveCount(100);await expect(previous).toBeDisabled();
 expect(work.state.sequence).toBe(original.state.sequence);expect(work.state.reference).toBe(original.state.reference);expect(work.state.tracks).toEqual(original.state.tracks);expect(work.state.annotations).toEqual(original.state.annotations);expect(work.structureEvidence).toEqual([]);expect(work.structureCorrespondences).toEqual([]);expect(work.events.every(event=>event.type==='view')).toBe(true);expect(requests.filter(request=>request.method==='POST'&&!request.path.endsWith('/events'))).toEqual([]);expect(requests.filter(request=>request.path==='/api/alphafold/database/P69905'&&request.method==='GET')).toHaveLength(1);expect(requests.filter(request=>request.path.endsWith('/structure')||request.path.endsWith('/structure-correspondences')||request.path.endsWith('/structure-evidence')&&request.method!=='GET')).toEqual([]);expect(errors).toEqual([]);
 await testInfo.attach('synthetic-structure-inventory',{body:JSON.stringify({layout,entryId,originalResidues:129,visiblePages:[100,29],requests,errors},null,2),contentType:'application/json'});
});
