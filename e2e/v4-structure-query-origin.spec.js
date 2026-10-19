import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
import {parseImport} from '../shared/import-format.js';
import {parseStructureCoordinates} from '../shared/structure-coordinates.js';
import {createHash} from 'node:crypto';
import {recordStructureCorrespondence} from '../server/structure-correspondence.js';
import {decodeStructureObservation,verifyStructureObservation} from '../shared/structure-observation-codec.js';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Fixed provider transport; transcript assembly, translation, selection and
// structure correspondence use the production UI/worker/mapper, not injected output.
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
async function setup(page){
 const user={guest:false,id:'origin-user',name:'Origin tester'},sequence='ATGGGTGCTTAA'.repeat(2);
 const rows=['A','B'].flatMap((suffix,i)=>[['gene',`ID=g${suffix}`],['mRNA',`ID=tx${suffix};Parent=g${suffix}`],['exon',`Parent=tx${suffix}`],['CDS',`Parent=tx${suffix}`]].map(([type,attrs])=>['synthetic','fixture',type,i*12+1,i*12+12,'.','+',type==='CDS'?'0':'.',attrs].join('\t'))).join('\n');
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'synthetic',start:0,sequence,source:'Custom',tracks:[{id:'transcripts',kind:'gene',features:parseImport(rows,{format:'gff3',assembly:'custom'}).records}]}});
 state.view={...state.view,center:12,span:48,sceneLevel:'sequence',dockOpen:true};
 const work={id:'origin-document',owner:user.id,name:'Origin fixture',state,initial:structuredClone(state),events:[],revision:0,members:[user],structureEvidence:[]};
 const record={entryId:'AF-P12345-F1',uniprotAccession:'P12345',uniprotSequence:'MGA',uniprotStart:1,uniprotEnd:3,latestVersion:6,cifUrl:'https://alphafold.ebi.ac.uk/files/AF-P12345-F1-model_v6.cif'};
 const coordinateMap={...parseStructureCoordinates(cif),provenance:{sha256:'1'.repeat(64),fetchedAt:'2026-10-09T00:00:00Z',url:record.cifUrl}};
 const posts=[],unexpected=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:false,orfs:false,guides:false,primers:false}));});
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname,method=route.request().method(),post=method==='POST';let data;
  if(post)posts.push({path,body:route.request().postDataJSON()});
  if(path==='/api/auth/me')data={user};
  else if(path==='/api/workspaces')data=[work];
  else if(path===`/api/workspaces/${work.id}`)data=work;
  else if(path==='/api/organisms'||path.endsWith('/chromosomes')||path.endsWith('/models')||path==='/api/research/artifacts'||path.includes('/search')||path.endsWith('/alphafold/jobs')||path.endsWith('/alphafold/similarity'))data=[];
  else if(path==='/api/alphafold/config')data={configured:false};
  else if(path==='/api/alphafold/database/P12345')data=[record];
  else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};
  else if(path.endsWith('/structure-evidence')){
   if(post){const evidence={schema:'biolens-structure-evidence/1',id:'original-evidence',recordedAt:new Date().toISOString(),record,coordinateMap,coordinateMapHash:hash(coordinateMap),content:'parsed-coordinate-map-bundled',origin:{workspaceId:work.id,revision:work.revision,genome:state.genome,chrom:state.chrom,start0:0,sequenceHash:hash(state.sequence)},omissionReason:null};work.structureEvidence=[evidence];data={coordinateMap,evidence};}
   else data=work.structureEvidence;
  }else if(path===`/api/workspaces/${work.id}/structure-correspondences`){
   // Exercise the real persistence/verification helper, not an invented result.
   // This records an existing query; it does not submit provider computation.
   if(post)data=await recordStructureCorrespondence(work,route.request().postDataJSON(),async()=>{});
   else data=work.structureCorrespondences||[];
  }else if(path.endsWith('/events')&&post){const event={...route.request().postDataJSON(),revision:++work.revision,userId:user.id,time:Date.now()};work.events.push(event);work.state=applyAction(work.state,event);data={workspace:work,event};}
  else {unexpected.push(`${method} ${path}`);await route.fulfill({status:501,json:{error:'Unexpected fixture endpoint'}});return;}
  if(post&&!path.endsWith('/events')&&!path.endsWith('/structure-evidence')&&!path.endsWith('/structure-correspondences'))unexpected.push(`${method} ${path}`);
  await route.fulfill({json:data});
 });
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 return {work,posts,unexpected,errors,sequence};
}
async function selectTranscript(page,id){
 await page.locator('.studio-menu > summary').filter({hasText:/^Tools$/}).click();await page.getByRole('button',{name:'Automatic local context',exact:true}).click();
 const select=page.getByRole('combobox',{name:'Preferred transcript',exact:true});await expect(select).toBeVisible();
 const value=await select.locator('option').evaluateAll((options,id)=>options.find(option=>option.textContent.includes(`· ${id} ·`))?.value,id);expect(value).toBeTruthy();await select.selectOption(value);
 await page.getByRole('button',{name:'Close automatic context',exact:true}).click();
}
async function exportMapping(page){const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Export coordinates and correspondence',exact:true}).click();return JSON.parse(await fs.readFile(await(await pending).path(),'utf8'));}
for(const layout of ['Studio','Immersive'])test(`${layout}: structure export separates immutable evidence from newly selected same-protein transcript origin`,async({page})=>{
 const {work,posts,unexpected,errors,sequence}=await setup(page);
 await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();
 await selectTranscript(page,'txA');await page.getByRole('button',{name:'AlphaFold',exact:true}).click();
 await page.locator('#af-accession').fill('P12345');await page.getByRole('button',{name:'Look up AlphaFold database',exact:true}).click();
 const mapping=page.locator('.structure-residue-mapping');await expect(mapping).toContainText('Applicability: exact-sequence');
 await mapping.getByRole('button',{name:'Check actual structure coordinates',exact:true}).click();await expect(mapping).toContainText('Coordinate availability: sequence-validated');
 const a=await exportMapping(page);expect(a.queryContext.origin.transcriptId).toBe('txA');expect(a.queryContext.residues[0].bases.map(b=>b.working)).toEqual([0,1,2]);
 await page.getByRole('button',{name:'Close tool panel',exact:true}).click();await selectTranscript(page,'txB');await page.getByRole('button',{name:'AlphaFold',exact:true}).click();
 // The production visible residue correspondence proves the new worker result
 // reached the handoff; no artificial settle timer or injected context.
 await mapping.locator('summary').filter({hasText:'Residue-to-genome correspondence'}).click();
 await expect(mapping).toContainText('working [12, 13, 14]');
 await expect(mapping).toContainText('source [12, 13, 14]');
 const b=await exportMapping(page);expect(b.queryIdentityStatus).toBe('recorded-query-context');expect(b.queryWorkspaceId).toBe(work.id);
 expect(b.queryContext.protein).toBe(a.queryContext.protein);expect(b.queryContext.origin.transcriptId).toBe('txB');
 expect(b.queryContext.residues.slice(0,3).map(r=>r.bases.map(x=>x.working))).toEqual([[12,13,14],[15,16,17],[18,19,20]]);
 expect(b.queryContext.residues.slice(0,3).map(r=>r.bases.map(x=>x.source))).toEqual([[12,13,14],[15,16,17],[18,19,20]]);
 expect(b.coordinateMap).toEqual(a.coordinateMap);expect(b.evidence).toEqual(a.evidence);expect(b.coordinateMap.chains[0].missingLabelSeqIds).toEqual([2]);expect(b.mapping.mapped).toHaveLength(3);
 expect(posts.filter(p=>p.path.endsWith('/structure-evidence'))).toHaveLength(1);expect(work.events.filter(e=>e.type==='edit')).toHaveLength(0);expect(work.state.sequence).toBe(sequence);expect(unexpected).toEqual([]);expect(errors).toEqual([]);
 const observations=posts.filter(p=>p.path.endsWith('/structure-correspondences'));expect(observations).toHaveLength(1);
 await expect.poll(()=>work.structureCorrespondences?.length).toBe(1);await verifyStructureObservation(work.structureCorrespondences[0]);
 const original=decodeStructureObservation(work.structureCorrespondences[0]);
 expect(original.queryContext.origin.transcriptId).toBe('txA');expect(original.queryContext.residues[0].bases.map(base=>base.working)).toEqual([0,1,2]);
 expect(original.evidenceId).toBe(a.evidence.id);expect(original.coordinateMapHash).toBe(a.evidence.coordinateMapHash);
 expect(original.query.invocation.workspaceId).toBe(work.id);expect(original.queryContext.protein).toBe(a.queryContext.protein);
});
