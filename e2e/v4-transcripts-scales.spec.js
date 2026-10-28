import {test,expect} from '@playwright/test';

const sequence='ATGGCCCCCC'+'AATAA'+'G'.repeat(45);
async function fixture(page,tracks=[],dna=sequence){
  await page.request.post('/api/auth/guest',{data:{}});
  let work=await (await page.request.post('/api/workspaces',{data:{name:'Synthetic transcript and scale acceptance'}})).json();
  for(const [type,payload] of [['load',{genome:'custom',chrom:'synthetic',start:0,sequence:dna,tracks,source:'SIMULATED'}],['view',{center:dna.length/2,span:dna.length,sceneLevel:'sequence',dockOpen:false}]]){
    const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});
    expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;
  }
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>localStorage.setItem('biolens:hints-dismissed','1'));
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  return {errors,read:async()=> (await page.request.get(`/api/workspaces/${work.id}`)).json()};
}
async function layout(page,name){await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name,exact:true}).click();}
async function automatic(page){
  await page.locator('.studio-menu > summary').filter({hasText:/^Tools$/}).click();
  await page.getByRole('button',{name:'Automatic local context',exact:true}).click();
  return page.getByRole('region',{name:'Automatic local analysis'});
}
function annotation(format){
  const rows=[];
  const row=(type,start,end,phase,attributes)=>rows.push(['synthetic','synthetic-fixture',type,start+1,end,'.','+',phase,attributes].join('\t'));
  if(format==='gff3')row('gene',0,15,'.','ID=gene');
  for(const [id,first,second,phase] of [['txA',4,10,2],['txB',3,9,0]]){
    const attrs=format==='gff3'?`ID=${id};Parent=gene;Name=${id}`:`gene_id "gene"; transcript_id "${id}"; transcript_name "${id}";`;
    const part=format==='gff3'?`Parent=${id}`:`gene_id "gene"; transcript_id "${id}";`;
    row(format==='gff3'?'mRNA':'transcript',0,15,'.',attrs);
    row('exon',0,first,'.',part);row('exon',second,15,'.',part);
    row('CDS',0,first,0,part);row('CDS',second,format==='gtf'?12:15,phase,part);
    if(format==='gtf')row('stop_codon',12,15,0,part);
  }
  return rows.join('\n')+'\n';
}

for(const mode of ['Studio','Immersive'])for(const format of ['gff3','gtf'])test(`${mode}: staged ${format} keeps split codons and independent preferred isoforms`,async({page})=>{
  const {read,errors}=await fixture(page);await layout(page,mode);
  await page.locator('.studio-menu > summary').filter({hasText:/^File$/}).click();
  await page.getByRole('button',{name:'Import sequence, tracks or project',exact:true}).click();
  await page.getByLabel('Import format').selectOption(format);
  await page.getByLabel('Import content').fill(annotation(format));
  await page.getByRole('button',{name:'Preview import',exact:true}).click();
  await expect(page.getByRole('button',{name:'Import previewed data',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'Import previewed data',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Import into BioLens'})).toBeHidden();
  const saved=await read(),imported=saved.state.tracks.find(track=>track.source==='User import');
  expect(saved.state.sequence).toBe(sequence);
  const models=imported.features.map(feature=>feature.details?.transcriptModel).filter(Boolean);
  expect(models.map(model=>model.id).sort()).toEqual(['txA','txB']);
  expect(models.every(model=>model.status==='ready')).toBe(true);
  expect(models.find(model=>model.id==='txA').cdsSegments[1].phase).toBe(2);
  expect(imported.features.some(feature=>feature.details?.featureType==='CDS')).toBe(true);
  const panel=await automatic(page);
  const preferred=panel.getByRole('combobox',{name:/Preferred transcript/});
  const option=preferred.locator('option').filter({hasText:/^txA /});
  await preferred.selectOption(await option.getAttribute('value'));
  const context=panel.locator('details').filter({has:page.locator('summary').filter({hasText:/^Selected transcript context/})});
  await expect(context.locator('code')).toHaveText(format==='gtf'?'ME':'ME*');
  await expect(panel.getByText('Consequences across 2 loaded isoforms',{exact:true})).toBeVisible();
  await preferred.selectOption(await preferred.locator('option').filter({hasText:/^txB /}).getAttribute('value'));
  await expect(context.locator('code')).toHaveText(format==='gtf'?'MQ':'MQ*');
  await layout(page,mode==='Studio'?'Immersive':'Studio');
  await expect(context.locator('code')).toHaveText(format==='gtf'?'MQ':'MQ*');
  await page.reload();
  const resumed=await automatic(page);
  await expect(resumed.getByRole('combobox',{name:/Preferred transcript/}).locator('option:checked')).toContainText('txB');
  expect((await read()).state.sequence).toBe(sequence);expect(errors).toEqual([]);
});

for(const mode of ['Studio','Immersive'])test(`${mode}: spliced transcript primers retain UTRs and select separate exon segments`,async({page})=>{
  const dna='A'.repeat(40)+'G'.repeat(20)+'C'.repeat(40);
  const {read,errors}=await fixture(page,[],dna);await layout(page,mode);
  await page.locator('.studio-menu > summary').filter({hasText:/^File$/}).click();
  await page.getByRole('button',{name:'Import sequence, tracks or project',exact:true}).click();
  await page.getByLabel('Import format').selectOption('gff3');
  const rows=[['gene',1,100,'.','ID=g'],['mRNA',1,100,'.','ID=tx;Parent=g'],['exon',1,40,'.','Parent=tx'],['exon',61,100,'.','Parent=tx'],['CDS',11,40,0,'Parent=tx'],['CDS',61,90,0,'Parent=tx']];
  await page.getByLabel('Import content').fill(rows.map(([type,start,end,phase,attrs])=>['synthetic','fixture',type,start,end,'.','+',phase,attrs].join('\t')).join('\n'));
  await page.getByRole('button',{name:'Preview import',exact:true}).click();
  await page.getByRole('button',{name:'Import previewed data',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Import into BioLens'})).toBeHidden();
  await page.locator('.studio-menu > summary').filter({hasText:/^Edit$/}).click();
  await page.getByRole('button',{name:'Edit DNA directly',exact:true}).click();
  const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
  await editor.focus();await editor.evaluate(node=>node.setSelectionRange(35,65));await editor.press('Shift');
  const panel=await automatic(page);
  await panel.locator('summary').filter({hasText:'Individual analysis refresh controls'}).click();
  await panel.getByRole('group',{name:'transcripts',exact:true}).getByRole('button',{name:'Pause transcripts',exact:true}).click();
  await panel.getByRole('checkbox',{name:'Primer geometry around exact selection',exact:true}).check();
  await panel.getByRole('combobox',{name:/Primer template/}).selectOption('transcript');
  await panel.getByRole('spinbutton',{name:'Primer length',exact:true}).fill('15');
  const primers=panel.locator('details').filter({has:page.locator('summary').filter({hasText:/^Primer geometry/})});
  await expect(primers.locator('summary').first()).toContainText('ready');
  const pair=primers.locator('details').filter({has:page.locator('summary').filter({hasText:/^transcript-primer:tx:0:45 /})});
  await pair.locator('summary').click();
  await expect(pair.getByText('A'.repeat(15),{exact:true})).toBeVisible();
  const segments=pair.getByRole('button',{name:/^Spliced amplicon segment:/});
  await expect(segments).toHaveCount(2);
  await expect(segments.nth(0)).toContainText('Working project custom synthetic bases 1–40');
  await expect(segments.nth(1)).toContainText('Working project custom synthetic bases 61–80');
  for(const range of ['[0, 40)','[60, 80)']){const native=pair.locator('details.analysis-native-coordinates').filter({hasText:'Sequence-local zero-based, end-exclusive '+range});await expect(native).toHaveCount(1);await native.locator('summary').click();await expect(native).toContainText(range);}
  await expect(pair.getByRole('button',{name:/Working project custom synthetic bases 1–80/})).toHaveCount(0);
  await segments.nth(0).click();
  await expect(page.getByRole('article',{name:'Anchored feature details',exact:true})).toContainText('Spliced amplicon segment');
  await segments.nth(1).click();
  await expect(page.getByRole('article',{name:'Anchored feature details',exact:true})).toContainText('Spliced amplicon segment');
  expect((await read()).state.sequence).toBe(dna);expect(errors).toEqual([]);
});

function signal(id,units){return {id,label:id,source:'User import',type:'bigWig',kind:'signal',units,features:[{id:id+'-negative',start:0,end:10,value:-3},{id:id+'-zero',start:10,end:20,value:0},{id:id+'-positive',start:20,end:30,value:7}]};}
for(const mode of ['Studio','Immersive'])test(`${mode}: explicit shared signal scales persist without rewriting original measurements`,async({page})=>{
  const tracks=[signal('Measured A','counts per million'),signal('Measured B','counts per million'),signal('Unknown units',null)];
  const {read,errors}=await fixture(page,tracks);await layout(page,mode);
  const summary=page.locator('summary').filter({hasText:/^Evidence sources and coverage/});
  if(!await summary.isVisible())await page.getByRole('button',{name:'Toggle navigation'}).click();
  await summary.click();
  await page.locator('summary').filter({hasText:'Shared scales for comparable signal tracks'}).click();
  const group=page.getByRole('group',{name:'Shared signal scale · counts per million',exact:true});
  await expect(group.getByRole('checkbox',{name:'Unknown units'})).toHaveCount(0);
  await expect(group.getByRole('button',{name:'Lock selected tracks together'})).toBeDisabled();
  await group.getByRole('checkbox',{name:'Measured A',exact:true}).check();
  await group.getByRole('checkbox',{name:'Measured B',exact:true}).check();
  await group.getByRole('spinbutton',{name:'Shared minimum'}).fill('-2');
  await group.getByRole('spinbutton',{name:'Shared maximum'}).fill('5');
  await group.getByRole('button',{name:'Lock selected tracks together'}).click();
  await expect.poll(async()=> (await read()).state.tracks.filter(track=>track.id!=='Unknown units').map(track=>track.scaleLock)).toEqual([[-2,5],[-2,5]]);
  await layout(page,mode==='Studio'?'Immersive':'Studio');await page.reload();
  const saved=(await read()).state;
  expect(saved.tracks.filter(track=>track.id!=='Unknown units').map(track=>track.scaleLock)).toEqual([[-2,5],[-2,5]]);
  expect(saved.tracks.find(track=>track.id==='Unknown units').scaleLock).toBeUndefined();
  for(const original of tracks)expect(saved.tracks.find(track=>track.id===original.id).features).toEqual(original.features);
  if(!await summary.isVisible())await page.getByRole('button',{name:'Toggle navigation'}).click();
  await summary.click();
  await page.locator('summary').filter({hasText:'Shared scales for comparable signal tracks'}).click();
  await group.getByRole('checkbox',{name:'Measured A',exact:true}).check();
  await group.getByRole('checkbox',{name:'Measured B',exact:true}).check();
  await expect(group.getByRole('spinbutton',{name:'Shared minimum'})).toHaveValue('-2');
  await expect(group.getByRole('spinbutton',{name:'Shared maximum'})).toHaveValue('5');
  await group.getByRole('button',{name:'Reset selected tracks to automatic'}).click();
  await expect.poll(async()=> (await read()).state.tracks.filter(track=>track.id!=='Unknown units').map(track=>track.scaleLock)).toEqual([null,null]);
  expect(errors).toEqual([]);
});
