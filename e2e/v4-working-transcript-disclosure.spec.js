import {test,expect} from '@playwright/test';

// Actual editor/importer/local producer; synthetic annotation/DNA, not biology,
// live-provider, latency or physical accessibility certification. No result/pick
// injection, altered deadlines, warmup, retries or scientific cap changes.
const reference='ATG'+'AAA'.repeat(201)+'TAA',working='ATG'+'CCC'.repeat(201)+'TAA',chrom='SIMULATED-working';
const gff=['+','-'].flatMap(strand=>{
 const id=`SIMULATED-TX-${strand==='+'?'plus':'minus'}`;
 return [['gene',`ID=${id}-gene`],['mRNA',`ID=${id};Parent=${id}-gene;transcript_version=declared-v1`],['exon',`Parent=${id}`],['CDS',`Parent=${id}`]].map(([type,attributes])=>[chrom,'SIMULATED',type,1,609,'.',strand,type==='CDS'?0:'.',attributes].join('\t'));
}).join('\n');

for(const layout of ['Studio','Immersive'])test(`${layout}: complete working transcript mappings and codon changes remain keyboard inspectable beyond200`,async({page},testInfo)=>{
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();
 const created=await page.request.post('/api/workspaces',{data:{name:`SIMULATED working transcript ${layout}`}});expect(created.ok()).toBeTruthy();let work=await created.json();
 const read=async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok()).toBeTruthy();return response.json();};
 for(const [type,payload]of [['load',{genome:'custom',chrom,start:0,sequence:reference,source:'SIMULATED',tracks:[]}],['view',{center:304.5,span:609,sceneLevel:'sequence',dockOpen:true}]]){const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;}
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true,tracksOpen:false},immersive:{dockOpen:true,tracksOpen:false}}}));},{user:user.id,id:work.id,layout});
 const errors=[],scientific=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/\/train$|\/generate$|\/research\/|\/optimize\/|\/alphafold\/(jobs|similarity)$/.test(new URL(request.url()).pathname))scientific.push(request.url());});
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout.toLowerCase());
 await page.locator('.studio-menu > summary').filter({hasText:/^File$/}).click();await page.getByRole('button',{name:'Import sequence, tracks or project',exact:true}).click();await page.getByLabel('Import format').selectOption('gff3');await page.getByLabel('Import content').fill(gff);await page.getByRole('button',{name:'Preview import',exact:true}).click();await page.getByRole('button',{name:'Import previewed data',exact:true}).click();await expect(page.getByRole('dialog',{name:'Import into BioLens'})).toBeHidden();
 const imported=await read(),models=imported.state.tracks.flatMap(track=>(track.features||[]).map(feature=>feature.details?.transcriptModel).filter(Boolean));
 for(const strand of ['+','-'])expect(models.find(model=>model.id===`SIMULATED-TX-${strand==='+'?'plus':'minus'}`)).toMatchObject({strand,version:'declared-v1',status:'ready',geneticCode:1});
 const editor=page.locator('.studio-bottom-dock').getByRole('textbox',{name:'Edit DNA bases directly',exact:true});await expect(editor).toHaveValue(reference);await editor.fill(working);
 const review=page.getByRole('dialog',{name:'Review bulk DNA edit'});await expect(review).toBeVisible();await expect(review.getByRole('textbox',{name:'Reviewed replacement DNA'})).toBeVisible();await review.getByRole('button',{name:'Apply bulk edit',exact:true}).click();await expect(review).toBeHidden();await expect.poll(async()=>(await read()).state.sequence).toBe(working);await expect(page.locator('.save-state')).toContainText('all changes saved');
 const edited=await read();expect(edited.state.reference).toBe(reference);expect(edited.events.filter(event=>event.type==='edit')).toHaveLength(1);expect(edited.state.tracks).toEqual(imported.state.tracks);
 await page.locator('.studio-menu > summary').filter({hasText:/^Tools$/}).click();await page.getByRole('button',{name:'Automatic local context',exact:true}).click();const panel=page.getByRole('region',{name:'Automatic local analysis'}),choice=panel.getByRole('combobox',{name:'Preferred transcript'});
 const mappings=panel.locator('details').filter({has:page.locator(':scope > summary').filter({hasText:/^Codon and source-base mappings$/})}),changes=panel.locator('details').filter({has:page.locator(':scope > summary').filter({hasText:/^Codon consequences$/})});
 for(const section of [mappings,changes]){await section.locator(':scope > summary').focus();await section.locator(':scope > summary').press('Enter');await expect(section).toHaveAttribute('open','');}
 const evidence=[];
 for(const strand of ['+','-']){
  const id=`SIMULATED-TX-${strand==='+'?'plus':'minus'}`,option=choice.locator('option').filter({hasText:id});await expect(option).toHaveCount(1);await choice.selectOption(await option.getAttribute('value'));
  const context=panel.locator('details').filter({has:page.locator(':scope > summary').filter({hasText:/^Selected transcript context/})});await expect(context).toContainText(`${id} · ${strand} strand`);await expect(context).toContainText('203 mapped residues');await expect(context).toContainText('201 changed codons');
  const mappingRows=mappings.locator('ol > li'),changeRows=changes.locator('ul > li');await expect(mappingRows).toHaveCount(200);await expect(changeRows).toHaveCount(200);
  const nextMapping=mappings.getByRole('button',{name:'Next residue mappings',exact:true}),previousMapping=mappings.getByRole('button',{name:'Previous residue mappings',exact:true}),nextChange=changes.getByRole('button',{name:'Next draft codon changes',exact:true}),previousChange=changes.getByRole('button',{name:'Previous draft codon changes',exact:true});
  await expect(previousMapping).toBeDisabled();await expect(previousChange).toBeDisabled();await nextMapping.focus();await nextMapping.press('Enter');await expect(mappingRows).toHaveCount(3);await expect(changeRows).toHaveCount(200);await expect(mappings.locator('ol')).toHaveAttribute('start','201');
  await expect(mappingRows.last()).toHaveText(strand==='+'?'203: TAA → * · working [606, 607, 608] · source [606, 607, 608]':'203: CAT → H · working [2, 1, 0] · source [2, 1, 0]');await expect(mappings).toContainText('201–203 of 203 residue mappings');await expect(nextMapping).toBeDisabled();
  await nextChange.focus();await nextChange.press('Space');await expect(changeRows).toHaveCount(1);await expect(changeRows.first()).toHaveText(strand==='+'?'Residue 202: AAA (K) → CCC (P) · amino-acid-changing':'Residue 202: TTT (F) → GGG (G) · amino-acid-changing');await expect(changes).toContainText('201–201 of 201 draft codon changes');await expect(nextChange).toBeDisabled();
  evidence.push({id,strand,version:'declared-v1',lastMapping:await mappingRows.last().innerText(),lastChange:await changeRows.first().innerText()});
  await previousMapping.focus();await previousMapping.press('Space');await expect(mappingRows).toHaveCount(200);await expect(changeRows).toHaveCount(1);await previousChange.focus();await previousChange.press('Enter');await expect(changeRows).toHaveCount(200);await expect(previousMapping).toBeDisabled();await expect(previousChange).toBeDisabled();
 }
 const after=await read();expect(after.state).toEqual(edited.state);expect(after.events).toEqual(edited.events);expect(scientific).toEqual([]);expect(errors).toEqual([]);
 await testInfo.attach('actual-working-transcript-inspection',{body:JSON.stringify({layout,scope:'Real editor/import/local producer with synthetic DNA/annotation; native actionability only',workingRevision:edited.state.sequenceRevision,transcripts:models.map(({id,strand,version,sourceVersion})=>({id,strand,version,sourceVersion})),evidence},null,2),contentType:'application/json'});
});
