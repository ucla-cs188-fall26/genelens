import {test,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {initialState,applyAction} from '../shared/model.js';
import {parseImport} from '../shared/import-format.js';
import {parseStructureCoordinates} from '../shared/structure-coordinates.js';
import {transcriptContext} from '../shared/transcript-consequences.js';
import {captureStructureQuery} from '../shared/structure-observation.js';
import {decodeStructureObservation,verifyStructureObservation} from '../shared/structure-observation-codec.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {archiveSupplement} from '../shared/archive-format.js';
import {archiveWorkspaceProjection} from '../shared/archive-catalog.js';
import {parseVcfImport} from '../shared/vcf-import.js';
import {createImportContext,partitionImportedRecords} from '../shared/import-source-context.js';
import {verifyVcfSourceDataset} from '../shared/vcf-source-dataset.js';
import publicRow from './helpers/public-reference-HG00096.json' with {type:'json'};

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const sites=(await fs.readFile(new URL('../problems/v4/ancestry-reference/runtime-bundle/GRCH37.sites',import.meta.url),'utf8')).trim().split(/\r?\n/).map(line=>{const [chrom,pos,ref,alt]=line.split(':');return {chrom,pos:Number(pos),ref,alt};});
const publicVcf='##fileformat=VCFv4.3\n##reference=GRCh37\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\t'+publicRow.sample+'\n'+sites.map((site,index)=>[site.chrom,site.pos,`public-marker-${index}`,site.ref,site.alt,100,'PASS','.','GT',['0/0','0/1','1/1'][publicRow.dosages[index]]].join('\t')).join('\n');

function simulatedDocument(work,residueCount){
 const sequence='ATGAAA'.repeat(residueCount/2),chrom='declared-simulation';
 const gff=['gene\tID=sim-gene','mRNA\tID=sim-transcript;Parent=sim-gene','exon\tParent=sim-transcript','CDS\tParent=sim-transcript'].map(row=>{const [type,attrs]=row.split('\t');return [chrom,'explicit-simulation',type,1,sequence.length,'.','+',type==='CDS'?'0':'.',attrs].join('\t');}).join('\n');
 const features=parseImport(gff,{format:'gff3',assembly:'custom',contigs:{[chrom]:sequence.length}}).records;
 const state=applyAction(initialState(),{id:'simulated-load',type:'load',payload:{genome:'custom',chrom,start:0,sequence,source:'SIMULATED',tracks:[{id:'declared-simulated-transcripts',kind:'gene',features}]}});
 state.view={...state.view,panel:'alphafold',center:6,span:72};
 const model={id:'sim-transcript',genome:'custom',chrom,strand:'+',exons:[{start:0,end:sequence.length}],cdsStart:0,cdsEnd:sequence.length};
 const artifacts=[0,1].map(index=>{
  const entryId=`AF-SIM00${index}-F1`,record={entryId,uniprotAccession:`SIM00${index}`,uniprotSequence:'MK'.repeat(residueCount/2),uniprotStart:1,uniprotEnd:residueCount,cifUrl:`https://example.invalid/explicit-simulation/${index}.cif`,source:'Explicit simulated coordinate artifact; not an AlphaFold prediction'};
  const polymer=Array.from({length:residueCount},(_,i)=>`A ${i+1} ${i%2?'LYS':'MET'}`).join('\n');
  const atoms=Array.from({length:residueCount},(_,i)=>`CA ${i%2?'LYS':'MET'} A ${i+1} X ${i+1} ${i+index} 2 3 1 1`).join('\n');
  const cif=`data_explicit_simulation\nloop_\n_pdbx_poly_seq_scheme.asym_id\n_pdbx_poly_seq_scheme.seq_id\n_pdbx_poly_seq_scheme.mon_id\n${polymer}\nloop_\n_atom_site.label_atom_id\n_atom_site.label_comp_id\n_atom_site.label_asym_id\n_atom_site.label_seq_id\n_atom_site.auth_asym_id\n_atom_site.auth_seq_id\n_atom_site.Cartn_x\n_atom_site.Cartn_y\n_atom_site.Cartn_z\n_atom_site.occupancy\n_atom_site.pdbx_PDB_model_num\n${atoms}\n`;
  const coordinateMap=parseStructureCoordinates(cif);coordinateMap.provenance={source:'Explicit simulated parsed mmCIF fixture',url:record.cifUrl,sha256:createHash('sha256').update(cif).digest('hex'),fetchedAt:new Date().toISOString()};
  return {schema:'biolens-structure-evidence/1',id:`simulated-artifact-${index}`,recordedAt:new Date().toISOString(),origin:{workspaceId:work.id,revision:0,assembly:'custom',contig:chrom,start0:0,sequenceHash:hash(sequence)},record,coordinateMap,coordinateMapHash:hash(coordinateMap),content:'parsed-coordinate-map-bundled',availability:'explicit-simulated-fixture',resolver:record.cifUrl,applicability:'Declared simulated artifact, not independently verified biological truth'};
 });
 return {work:{...work,name:'Explicit simulated structure with separate public genotypes',initial:structuredClone(state),state,events:[],revision:0,structureEvidence:artifacts},model,artifacts};
}
async function downloadJson(page,button){await expect(button).toHaveCount(1);await expect(button).toBeVisible();const [download]=await Promise.all([page.waitForEvent('download'),button.click()]);return JSON.parse(await fs.readFile(await download.path(),'utf8'));}
async function importArchive(page,bundle,userId,originalBuffer=null){
 const beforeResponse=await page.request.get('/api/workspaces');expect(beforeResponse.ok()).toBeTruthy();const beforeIds=new Set((await beforeResponse.json()).map(work=>work.id));
 await invokeWorkspaceCommand(page,'Import sequence, tracks or project');
 const dialog=page.getByRole('dialog',{name:'Import into BioLens',exact:true});await dialog.getByLabel('Import format').selectOption('project');await dialog.getByLabel('Choose import file').setInputFiles({name:'explicit-simulation-and-public-genotypes.json',mimeType:'application/json',buffer:originalBuffer??Buffer.from(JSON.stringify(bundle))});await expect(dialog.getByRole('button',{name:'Preview import',exact:true})).toBeEnabled();await dialog.getByRole('button',{name:'Preview import',exact:true}).click();await expect(dialog.getByRole('button',{name:'Import 1 project workspace',exact:true})).toBeEnabled();const response=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname==='/api/workspaces/import');await dialog.getByRole('button',{name:'Import 1 project workspace',exact:true}).click();const actual=await response;if(actual.status()!==201){let detail;try{detail=await actual.text();}catch(error){detail=error.message;}expect(actual.status(),detail).toBe(201);}await expect(actual.status()).toBe(201);await expect(dialog).toBeHidden();
 // Keep the real large browser POST intact, but read its persisted result via
 // APIRequestContext rather than Chrome's bounded inspector response cache.
 const afterResponse=await page.request.get('/api/workspaces');expect(afterResponse.ok()).toBeTruthy();const newWork=(await afterResponse.json()).filter(work=>!beforeIds.has(work.id));expect(newWork).toHaveLength(1);const importedResponse=await page.request.get(`/api/workspaces/${newWork[0].id}`);expect(importedResponse.ok()).toBeTruthy();const imported=await importedResponse.json();
 await expect.poll(()=>page.evaluate(user=>JSON.parse(localStorage.getItem(`biolens:resume:${user}`)||'null')?.workspaceId,userId)).toBe(imported.id);return imported;
}
async function exportArchive(page){const [download]=await Promise.all([page.waitForEvent('download'),invokeWorkspaceCommand(page,'Export workspace')]);const buffer=await fs.readFile(await download.path());return {bundle:JSON.parse(buffer.toString('utf8')),buffer};}
async function setup(page,layout,residueCount,{genotypes=false}={}){
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();const created=await page.request.post('/api/workspaces',{data:{name:'Structure archive browser fixture'}});expect(created.ok()).toBeTruthy();const base=await created.json(),fixture=simulatedDocument(base,residueCount);
 if(genotypes){
  // This real public hg19 row is a separate imported evidence dataset. It does
  // not describe the explicitly simulated custom DNA or coordinate artifacts.
  const response=await page.request.get('/api/genome/hg19/chromosomes');expect(response.ok()).toBeTruthy();const catalog=await response.json(),contigs=Object.fromEntries(catalog.map(c=>[c.name,c.size]));
  const name='Actual public HG00096 GRCh37 genotypes, unrelated to simulated DNA',options={format:'vcf',assembly:'hg19',contigs,name,reference:null};const parsed=parseVcfImport(publicVcf,options),context=await createImportContext({workspaceId:base.id,revision:0,...options,text:publicVcf});fixture.work.state.tracks.push(...partitionImportedRecords(parsed,context,'public-HG00096'));fixture.work.initial=structuredClone(fixture.work.state);
 }
 const archive=await createProjectArchive(fixture.work);await verifyProjectArchive(archive);
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');if(localStorage.getItem('biolens:resume:'+user)===null)localStorage.setItem('biolens:resume:'+user,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+user,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,id:base.id,layout});
 const traffic=[],errors=[];page.on('request',request=>{const path=new URL(request.url()).pathname;if(path.startsWith('/api/'))traffic.push({method:request.method(),path,body:request.method()==='POST'?request.postDataJSON():null});});page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');const imported=await importArchive(page,archive,user.id);expect(imported.state.source).toBe('SIMULATED');return {...fixture,user,work:imported,traffic,errors,read:async()=>(await(await page.request.get(`/api/workspaces/${imported.id}`)).json())};
}
async function event(page,work,type,payload){const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();return (await response.json()).workspace;}
async function seek(page,revision){const slider=page.getByRole('slider',{name:'History revision',exact:true});await expect(slider).toHaveCount(1);await expect(slider).toBeVisible();await slider.focus();await slider.press('Home');for(let i=0;i<revision;i++)await slider.press('ArrowRight');await expect(slider).toHaveValue(String(revision));}

for(const layout of ['studio','immersive']){
 test(`${layout}: real original structure observation persists after newer DNA and replays only after its actual observation cutoff`,async({page,browser,baseURL})=>{
  const f=await setup(page,layout,6),artifact=f.artifacts[0];
  await page.route('**/api/alphafold/database/SIM000',route=>route.fulfill({json:[artifact.record]}));
  await page.route(`**/api/workspaces/${f.work.id}/structure-evidence`,async route=>{if(route.request().method()!=='POST')return route.continue();const actual=await f.read(),stored=actual.structureEvidence.find(e=>e.id===artifact.id);expect(stored).toEqual(artifact);await route.fulfill({json:{evidence:stored,coordinateMap:stored.coordinateMap}});});
  let release,received;const gate=new Promise(resolve=>release=resolve),requestReceived=new Promise(resolve=>received=resolve);
  await page.route(`**/api/workspaces/${f.work.id}/structure-correspondences`,async route=>{if(route.request().method()!=='POST')return route.continue();received(route.request().postDataJSON());await gate;await route.continue();});
  try{
   // Opening the panel queues a real view event. Its ACK must be applied before
   // query capture; a visible panel alone does not establish that ordering.
   const panelResponse=page.waitForResponse(response=>{if(response.request().method()!=='POST'||new URL(response.url()).pathname!==`/api/workspaces/${f.work.id}/events`)return false;const body=response.request().postDataJSON();return body?.type==='view'&&body.payload?.panel==='alphafold';});
   await page.getByRole('button',{name:'AlphaFold',exact:true}).click();const panelActual=await panelResponse;expect(panelActual.ok()).toBeTruthy();const panelAck=await panelActual.json();expect(panelAck.event.type).toBe('view');expect(panelAck.event.payload.panel).toBe('alphafold');expect(panelAck.event.id).toBeTruthy();expect(panelAck.revision).toBe(panelAck.event.revision);
   await expect(page.locator('.save-state')).toContainText('all changes saved');const panelWork=await f.read();expect(panelWork.state.view.panel).toBe('alphafold');expect(panelWork.events.find(event=>event.id===panelAck.event.id)).toEqual(panelAck.event);expect(panelWork.revision).toBe(panelAck.revision);
   await page.locator('#af-accession').fill('SIM000');await page.getByRole('button',{name:'Look up AlphaFold database',exact:true}).click();const mapping=page.locator('.structure-residue-mapping');await expect(mapping).toContainText('Applicability: exact-sequence');await mapping.getByRole('button',{name:'Check actual structure coordinates',exact:true}).click();
   const request=await requestReceived,aRevision=request.query.invocation.workspaceRevision;expect(request.query.invocation.context.sequence).toBe(f.work.state.sequence);expect(request.evidenceId).toBe(artifact.id);expect(request.coordinateMapHash).toBe(artifact.coordinateMapHash);
   // Ordinary panel navigation is a real view event before query A. Use the
   // captured invocation, not the imported workspace's older revision token.
   const aWork=await f.read();expect(aWork.revision).toBe(aRevision);expect(aWork.state.sequence).toBe(f.work.state.sequence);expect(aWork.events.at(-1).time).toBeLessThanOrEqual(Date.now());const b=await event(page,aWork,'edit',{start:3,end:6,sequence:'CCC'});release();
   await expect.poll(async()=>((await f.read()).structureCorrespondences||[]).length).toBe(1);const persisted=await f.read(),stored=persisted.structureCorrespondences[0],original=await verifyStructureObservation(stored);expect(stored.schema).toBe('biolens-structure-correspondence/2');expect(original.queryOrigin.revision).toBe(aRevision);expect(original.observedRevision).toBe(b.revision);expect(aWork.events.at(-1).time).toBeLessThan(Date.parse(stored.recordedAt));expect(b.events.at(-1).time).toBeLessThan(Date.parse(stored.recordedAt));expect(original.queryContext.protein).toBe('MKMKMK');expect(original.mapping.mapped[1].codon).toBe('AAA');expect(original.evidenceId).toBe(artifact.id);expect(original.coordinateMapHash).toBe(artifact.coordinateMapHash);expect(persisted.state.sequence).toBe('ATGCCC'+f.work.state.sequence.slice(6));
   // A post-observation benign event C supplies an eligible real timestamp.
   const c=await event(page,persisted,'view',{panel:'alphafold'});expect(c.events.at(-1).time).toBeGreaterThan(Date.parse(stored.recordedAt));await page.reload();await page.getByRole('button',{name:'Version history',exact:true}).click();await expect(page.locator('.save-state')).toContainText('all changes saved');const historicalTraffic=f.traffic.length;
   await seek(page,aRevision);await expect(page.getByRole('region',{name:'Historical playback',exact:true})).toBeVisible();await expect(page.getByRole('region',{name:'Stored structure correspondence',exact:true})).toHaveCount(0);
   await seek(page,b.revision);await expect(page.getByRole('region',{name:'Stored structure correspondence',exact:true})).toHaveCount(0);
   await seek(page,c.revision);const section=page.getByRole('region',{name:'Stored structure correspondence',exact:true});await expect(section).toHaveCount(1);await expect(section).toContainText(`Original query revision ${aRevision}`);const exported=await downloadJson(page,section.getByRole('button',{name:'Export stored structure correspondence',exact:true}));expect(exported).toEqual(decodeStructureObservation(stored));
   const artifactArticle=page.locator('article').filter({has:page.getByRole('heading',{level:4,name:artifact.record.entryId,exact:true})});await expect(artifactArticle).toHaveCount(1);const coordinateExport=await downloadJson(page,artifactArticle.getByRole('button',{name:'Export stored structure evidence',exact:true}));expect(coordinateExport.coordinateMapHash).toBe(artifact.coordinateMapHash);expect(coordinateExport.coordinateMap).toEqual(artifact.coordinateMap);expect(f.traffic.slice(historicalTraffic).filter(r=>/alphafold|structure-evidence|structure-correspondences|protein-similarity/.test(r.path))).toEqual([]);expect((await f.read()).state.sequence).toBe(persisted.state.sequence);expect(f.errors).toEqual([]);
   const invitation=await page.request.post(`/api/workspaces/${f.work.id}/invite`,{data:{role:'viewer'}});expect(invitation.ok()).toBeTruthy();const invite=(await invitation.json()).invite,viewerContext=await browser.newContext({baseURL,viewport:{width:1440,height:1000}});
   try{
    const viewer=await viewerContext.newPage(),guest=await viewer.request.post('/api/auth/guest',{data:{}});expect(guest.ok()).toBeTruthy();const viewerUser=(await guest.json()).user,joined=await viewer.request.post('/api/join',{data:{invite}});expect(joined.ok()).toBeTruthy();await viewer.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');if(localStorage.getItem('biolens:resume:'+user)===null)localStorage.setItem('biolens:resume:'+user,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+user,JSON.stringify({layout}));},{user:viewerUser.id,id:f.work.id,layout});
    const viewerPosts=[];viewer.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname.startsWith('/api/'))viewerPosts.push(new URL(request.url()).pathname);});await viewer.route('**/api/alphafold/database/SIM000',route=>route.fulfill({json:[artifact.record]}));await viewer.route('**/api/alphafold/database/SIM000/structure?*',route=>route.fulfill({json:{coordinateMap:artifact.coordinateMap,provenance:artifact.coordinateMap.provenance}}));await viewer.goto('/');await expect(viewer.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await viewer.getByRole('button',{name:'AlphaFold',exact:true}).click();await viewer.locator('#af-accession').fill('SIM000');await viewer.getByRole('button',{name:'Look up AlphaFold database',exact:true}).click();await viewer.getByRole('button',{name:'Check actual structure coordinates',exact:true}).click();await expect(viewer.locator('.structure-residue-mapping')).toContainText('Live read-only inspection');await expect(viewer.getByRole('button',{name:'Export coordinates and correspondence',exact:true})).toBeVisible();expect(viewerPosts).toEqual([]);expect((await f.read()).structureCorrespondences).toEqual(persisted.structureCorrespondences);
   }finally{await viewerContext.close();}
  }finally{release();}
 });
 test(`${layout}: coherent large archive imports reloads and reexports both exact structure observations and all public genotype calls`,async({page})=>{
  test.setTimeout(180000);const f=await setup(page,layout,3000,{genotypes:true});
  for(const artifact of f.artifacts){const work=await f.read(),query=captureStructureQuery(work,transcriptContext(work.state,f.model));const response=await page.request.post(`/api/workspaces/${work.id}/structure-correspondences`,{data:{query,evidenceId:artifact.id,coordinateMapHash:artifact.coordinateMapHash}});expect(response.ok(),await response.text()).toBeTruthy();}
  await page.reload();const before=await f.read(),firstDownload=await exportArchive(page),archive=firstDownload.bundle;expect(firstDownload.buffer.length).toBeLessThanOrEqual(32000000);await verifyProjectArchive(archive);expect(archive.archive.schema).toBe('biolens-coherent-archive/3');expect(Buffer.byteLength(JSON.stringify(archive))).toBeGreaterThan(5000000);const originals=archiveSupplement(archive,'structureCorrespondences');expect(originals).toHaveLength(2);for(const stored of originals){const logical=await verifyStructureObservation(stored);expect(logical.mapping.mapped).toHaveLength(3000);expect(logical.queryContext.residues).toHaveLength(3000);}
  // Reimport the exact physical download, never a compact reserialization that
  // could hide an oversized or otherwise unusable exported file.
  const imported=await importArchive(page,archive,f.user.id,firstDownload.buffer);await page.reload();const secondDownload=await exportArchive(page),second=secondDownload.bundle;expect(secondDownload.buffer.length).toBeLessThanOrEqual(32000000);await verifyProjectArchive(second);expect(archiveSupplement(second,'structureEvidence')).toEqual(archiveSupplement(archive,'structureEvidence'));expect(archiveSupplement(second,'structureCorrespondences')).toEqual(originals);expect(second.workspace.state.sequence).toBe(before.state.sequence);expect(second.workspace.state.source).toBe('SIMULATED');
  const tracks=archiveWorkspaceProjection(second).state.tracks.filter(track=>track.vcfDataset);expect(tracks).toHaveLength(1);expect(tracks[0].vcfDataset.recordCount).toBe(23770);expect(tracks[0].vcfDataset.options.assembly).toBe('hg19');const text=await verifyVcfSourceDataset(tracks[0].vcfDataset);expect(text).toBe(publicVcf);const calls=parseVcfImport(text,{...tracks[0].vcfDataset.options,vcfStorage:'expanded',vcfVariantsOnly:true}).variants;expect(calls).toHaveLength(23770);expect(calls.map(call=>call.genotype.alleles.reduce((sum,allele)=>sum+allele,0))).toEqual(publicRow.dosages);expect(f.traffic.filter(r=>r.method==='POST'&&/\/api\/optimize\//.test(r.path))).toEqual([]);expect(imported.id).not.toBe(f.work.id);expect(f.errors).toEqual([]);
 });
}
