import {test,expect} from '@playwright/test';

const sequence='ATGAAATAA';
const gff=[['gene','ID=g'],['mRNA','ID=tx;Parent=g'],['exon','Parent=tx'],['CDS','Parent=tx']].map(([type,attrs])=>['synthetic','fixture',type,1,9,'.','+',type==='CDS'?0:'.',attrs].join('\t')).join('\n');
const vcf='##fileformat=VCFv4.5\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tPhased\tUnphased\n'+
  'synthetic\t4\ta\tA\tG\t40\tPASS\t.\tGT:PS\t1|0:7\t0/1:.\n'+
  'synthetic\t5\tb\tA\tC\t20\tLowQual\t.\tGT:PS\t1|0:7\t0/1:.\n'+
  'synthetic\t6\tbad-reference\tC\tT\t10\tPASS\t.\tGT:PS\t0/1:.\t0/1:.\n';
async function importText(page,format,text){
  await page.locator('.studio-menu > summary').filter({hasText:/^File$/}).click();
  await page.getByRole('button',{name:'Import sequence, tracks or project',exact:true}).click();
  await page.getByLabel('Import format').selectOption(format);
  await page.getByLabel('Import content').fill(text);
  await page.getByRole('button',{name:'Preview import',exact:true}).click();
  await page.getByRole('button',{name:'Import previewed data',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Import into BioLens'})).toBeHidden();
}
async function openAutomatic(page){
  await page.locator('.studio-menu > summary').filter({hasText:/^Tools$/}).click();
  await page.getByRole('button',{name:'Automatic local context',exact:true}).click();
  return page.getByRole('region',{name:'Automatic local analysis'});
}
for(const layout of ['Studio','Immersive'])test(`${layout}: real VCF samples retain phased alternatives, reject REF mismatch and survive paused reload without DNA mutation`,async({page})=>{
  await page.request.post('/api/auth/guest',{data:{}});
  let work=await (await page.request.post('/api/workspaces',{data:{name:'VCF interpretation acceptance'}})).json();
  for(const [type,payload] of [['load',{genome:'custom',chrom:'synthetic',start:0,sequence,source:'SIMULATED',tracks:[]}],['view',{center:4.5,span:36,sceneLevel:'sequence',dockOpen:false}]]){
    const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});
    expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;
  }
  const read=async()=> (await page.request.get(`/api/workspaces/${work.id}`)).json(),errors=[],scientific=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(request.method()==='POST'&&/\/train$|\/generate$|\/research\/|\/optimize\/|\/alphafold\/(jobs|similarity)$/.test(new URL(request.url()).pathname))scientific.push(request.url());});
  await page.addInitScript(()=>localStorage.setItem('biolens:hints-dismissed','1'));
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();
  await importText(page,'gff3',gff);await importText(page,'vcf',vcf);
  const panel=await openAutomatic(page),sample=panel.getByRole('combobox',{name:/Imported variant sample/}),results=panel.getByRole('region',{name:'Imported variant consequences'});
  await expect(sample).toHaveValue('');
  await expect(results).toContainText('Choose an explicit imported sample');
  await sample.selectOption('Phased');
  const phased=results.locator('details').filter({has:page.locator('summary').filter({hasText:/^Explicitly phased haplotypes/})});
  await expect(phased.locator('summary').first()).toContainText('2');
  await phased.locator('summary').first().click();
  const first=phased.locator('details').filter({has:page.locator('summary').filter({hasText:/^Phase set 7, slot 1/})});
  await first.locator('summary').click();
  await expect(first).toContainText('AAA (K)');await expect(first).toContainText('GCA (A)');
  await expect(first).toContainText('amino-acid-changing');
  await results.locator('summary').filter({hasText:/^Unresolved records/}).click();
  await expect(results).toContainText('Reference allele mismatch; baseline is not rewritten.');
  await results.locator('summary').filter({hasText:'Original imported FILTER, quality and provenance'}).click();
  await expect(results).toContainText('FILTER LowQual');await expect(results).toContainText('QUAL 20');
  await sample.selectOption('Unphased');
  const separate=results.locator('details').filter({has:page.locator('summary').filter({hasText:/^Separate unphased alternatives/})});
  await expect(separate.locator('summary').first()).toContainText('4');
  await expect(phased.locator('summary').first()).toContainText('0');
  await separate.locator('summary').first().click();
  for(const interpretation of await separate.locator('details').all())await interpretation.locator('summary').first().click();
  await expect(separate).toContainText('GAA (E)');await expect(separate).toContainText('ACA (T)');
  await expect(separate).not.toContainText('GCA (A)');
  const refreshSummary=panel.locator('summary').filter({hasText:'Individual analysis refresh controls'});
  const refreshDetails=refreshSummary.locator('..');
  if(!await refreshDetails.evaluate(node=>node.open))await refreshSummary.click();
  await expect(refreshDetails).toHaveJSProperty('open',true);
  await panel.getByRole('button',{name:'Pause transcripts',exact:true}).click();
  await expect(results).toHaveCount(0);
  await page.reload();const resumed=await openAutomatic(page);
  await expect(resumed.getByRole('combobox',{name:/Imported variant sample/})).toHaveValue('Unphased');
  await expect(resumed.getByRole('region',{name:'Imported variant consequences'})).toHaveCount(0);
  const resumedSummary=resumed.locator('summary').filter({hasText:'Individual analysis refresh controls'});
  const resumedDetails=resumedSummary.locator('..');
  if(!await resumedDetails.evaluate(node=>node.open))await resumedSummary.click();
  await expect(resumedDetails).toHaveJSProperty('open',true);
  await resumed.getByRole('button',{name:'Resume transcripts',exact:true}).click();
  await expect(resumed.getByRole('region',{name:'Imported variant consequences'})).toContainText('Separate unphased alternatives · 4');
  const final=await read();expect(final.state.sequence).toBe(sequence);expect(final.state.reference).toBe(sequence);
  expect(final.events.filter(event=>event.type==='edit')).toHaveLength(0);
  expect(scientific).toEqual([]);expect(errors).toEqual([]);
});
