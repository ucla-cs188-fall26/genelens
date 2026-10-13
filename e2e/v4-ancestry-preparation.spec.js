import {test,expect} from '@playwright/test';

const sequence='A'.repeat(24);
const rows=[
  [1,'eligible-heterozygous','G','PASS','0/1','0/0'],
  [5,'eligible-homozygous','C','PASS','1|1','0|1'],
  [9,'wrong-alt','T','PASS','0/1','0/1'],
  [13,'low-quality','G','LowQual','0/1','0/1'],
  [17,'missing-allele','G','PASS','0/.','0/1'],
  [21,'conflict-a','G','PASS','0/1','0/0'],
  [21,'conflict-b','G','PASS','1/1','0/0'],
];
const vcf='##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tPerson\tOther\n'+rows.map(([pos,id,alt,filter,person,other])=>['ancestry-fixture',pos,id,'A',alt,50,filter,'.','GT',person,other].join('\t')).join('\n');
const panel={schema:'biolens-ancestry-panel/1',id:'synthetic-browser-panel',version:'fixture-1',assembly:'custom',source:'Synthetic browser regression, not a population dataset',markerPolicy:'Synthetic independent-marker test assumptions',markers:Array.from({length:6},(_,i)=>({id:`m${i+1}`,chrom:'ancestry-fixture',start:i*4,reference:'A',alternate:i===1?'C':'G'})),populations:[{name:'Synthetic A',frequencies:{m1:.2,m2:.3,m3:.4,m4:.5,m5:.6,m6:.7}},{name:'Synthetic B',frequencies:{m1:.8,m2:.7,m3:.6,m4:.5,m5:.4,m6:.3}}]};

async function openTool(page){
  await page.getByRole('button',{name:'Optimization studio',exact:true}).click();
  const tool=page.locator('section.optimization').filter({has:page.locator('#solver-input')});
  await tool.locator('.tool-strip').getByRole('button',{name:'Ancestry estimation',exact:true}).click();
  await expect(tool.getByRole('group',{name:'Recognized genotype data',exact:true})).toBeVisible();
  return tool;
}
async function importPanel(tool,value){
  await tool.getByRole('group',{name:'Recognized genotype data',exact:true}).locator('input[type=file]').setInputFiles({name:'declared-panel.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))});
}

for(const layout of ['Studio','Immersive'])test(`${layout}: recognizes imported genotypes, prepares allele-aware ancestry likelihood with QC and persists reviewed inputs without submitting`,async({page})=>{
  const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();
  let work=await(await page.request.post('/api/workspaces',{data:{name:`${layout} ancestry recognition fixture`}})).json();
  const loaded=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'ancestry-fixture',start:0,sequence,source:'SIMULATED',tracks:[]}}});expect(loaded.ok(),await loaded.text()).toBeTruthy();work=(await loaded.json()).workspace;
  await page.addInitScript(({userId,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},{userId:user.id,id:work.id,layout});
  const errors=[],scientific=[],mutations=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(request.method()!=='POST')return;const path=new URL(request.url()).pathname;if(/\/optimize\/|\/research\/|\/train$|\/generate$|\/alphafold\/(jobs|similarity)$/.test(path))scientific.push(path);if(path===`/api/workspaces/${work.id}/events`)mutations.push(request.postDataJSON());});
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  await page.locator('.studio-menu > summary').filter({hasText:/^File$/}).click();await page.getByRole('button',{name:'Import sequence, tracks or project',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Import into BioLens',exact:true});await dialog.getByLabel('Import format').selectOption('vcf');await dialog.getByLabel('Import content').fill(vcf);await dialog.getByRole('button',{name:'Preview import',exact:true}).click();
  const importedResponse=page.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/import-tracks')&&response.request().method()==='POST');
  await dialog.getByRole('button',{name:'Import previewed data',exact:true}).click();const response=await importedResponse;expect(response.ok(),await response.text()).toBeTruthy();await expect(dialog).toBeHidden();
  const imported=await(await page.request.get(`/api/workspaces/${work.id}`)).json();
  const originalRecords=imported.state.tracks.flatMap(track=>track.features.flatMap(feature=>feature.details?.variantRecords||[]));expect(originalRecords).toHaveLength(14);
  let tool=await openTool(page);const data=tool.getByRole('group',{name:'Recognized genotype data',exact:true});
  await expect(data).toContainText('14 enabled imported genotype records; 2 samples recognized.');await expect(data.getByRole('combobox',{name:'Genotype sample',exact:true})).toHaveValue('');
  await importPanel(tool,panel);await expect(data).toContainText('Choose an imported sample explicitly.');await expect(data.getByRole('button',{name:'Use recognized genotypes and panel',exact:true})).toBeDisabled();
  await data.getByRole('combobox',{name:'Genotype sample',exact:true}).selectOption('Person');await expect(data).toContainText('2 matched markers; 4 excluded records.');
  await data.getByText('Genotype quality review',{exact:true}).click();await expect(data).toContainText('Literal REF/ALT orientation differs from panel.');await expect(data).toContainText('Only VCF PASS records are eligible');await expect(data).toContainText('Requires a complete diploid biallelic genotype.');await expect(data).toContainText('Conflicting imported genotype');
  await data.getByRole('button',{name:'Use recognized genotypes and panel',exact:true}).click();
  const editor=tool.locator('#solver-input');let prepared=JSON.parse(await editor.inputValue());expect(prepared.variants).toEqual([{id:'m1',dosage:1},{id:'m2',dosage:2}]);
  expect(prepared.populations).toEqual([{name:'Synthetic A',frequencies:{m1:.2,m2:.3}},{name:'Synthetic B',frequencies:{m1:.8,m2:.7}}]);
  expect(prepared.provenance.panel).toEqual({id:panel.id,version:panel.version,assembly:panel.assembly,source:panel.source,markerPolicy:panel.markerPolicy});expect(prepared.provenance.sample).toBe('Person');
  expect(prepared.provenance.qc).toEqual({sampleRecords:7,matchedMarkers:2,panelMarkers:6,excludedRecords:4,conflictingMarkers:['m6']});
  for(const marker of prepared.provenance.markers){const original=originalRecords.find(record=>record.genotype.sample==='Person'&&record.start===marker.start);expect(marker.sourceVersion).toBe(original.sourceVersion);expect(marker.referenceCheck).toBe('match');expect(marker.reference).toBe('A');}
  await expect(tool.getByText(/^Field ownership:/)).toContainText('user-supplied');expect(scientific).toEqual([]);
  // A changed dataset prepares a new model but cannot overwrite the reviewed draft.
  await data.getByRole('combobox',{name:'Genotype sample',exact:true}).selectOption('Other');await expect(data).toContainText('4 matched markers; 2 excluded records.');await expect(editor).toHaveValue(JSON.stringify(prepared,null,2));
  await data.getByRole('button',{name:'Use recognized genotypes and panel',exact:true}).click();prepared=JSON.parse(await editor.inputValue());expect(prepared.provenance.sample).toBe('Other');expect(prepared.variants).toEqual([{id:'m1',dosage:0},{id:'m2',dosage:1},{id:'m5',dosage:1},{id:'m6',dosage:0}]);
  await importPanel(tool,{...panel,assembly:'hg38'});await expect(data).toContainText('No eligible allele-aligned panel markers were recognized.');await expect(data.getByRole('button',{name:'Use recognized genotypes and panel',exact:true})).toBeDisabled();await expect(editor).toHaveValue(JSON.stringify(prepared,null,2));await importPanel(tool,panel);await expect(data).toContainText('4 matched markers; 2 excluded records.');
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout==='Studio'?'Immersive':'Studio',exact:true}).click();await expect(editor).toHaveValue(JSON.stringify(prepared,null,2));
  await page.reload();tool=await openTool(page);await expect(tool.getByRole('combobox',{name:'Genotype sample',exact:true})).toHaveValue('Other');await expect(tool).toContainText(`${panel.id} v${panel.version}`);await expect(tool.locator('#solver-input')).toHaveValue(JSON.stringify(prepared,null,2));
  const final=await(await page.request.get(`/api/workspaces/${work.id}`)).json();expect(final.state.sequence).toBe(sequence);expect(final.state.reference).toBe(sequence);expect(final.events.filter(event=>['edit','analysis','research'].includes(event.type))).toEqual([]);expect(mutations.filter(event=>['edit','analysis','research'].includes(event.type))).toEqual([]);expect(scientific).toEqual([]);expect(errors).toEqual([]);
});
