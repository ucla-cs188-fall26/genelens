import {test,expect} from '@playwright/test';
import {examples} from '../shared/examples.js';
import {trainingExample} from '../shared/training-example.js';
import {researchExamples} from '../shared/research-examples.js';
import {seedPopulationWorkspace} from './helpers/population-workspace.js';
import {installFileTextDelay,hold,pending,release} from './helpers/deferred-file-text.js';

const upload=(name,text)=>({name,mimeType:name.endsWith('.json')?'application/json':'text/plain',buffer:Buffer.from(text)});
async function setup(page,layout){
 const work=await seedPopulationWorkspace(page,layout);await installFileTextDelay(page);
 await page.addInitScript(id=>{localStorage.setItem('biolens:tool-draft:v1:'+JSON.stringify([id,'optimization','kind']),JSON.stringify({version:1,value:'ancestry'}));},work.id);
 const scientific=[],errors=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/\/optimize\/|\/research\/[^/]+(?:\/cancel)?$|\/train$|\/generate$|\/pretrained-generate$|\/structure-evidence$|\/alphafold\/(jobs|similarity)/.test(new URL(request.url()).pathname))scientific.push(new URL(request.url()).pathname);});
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');return {work,scientific,errors};
}
async function unchanged(page,fixture){const after=await(await page.request.get(`/api/workspaces/${fixture.work.id}`)).json();expect(after.state.sequence).toBe(fixture.work.state.sequence);expect(after.state.analyses).toEqual([]);expect(after.state.researchRuns).toEqual([]);expect(fixture.scientific).toEqual([]);expect(fixture.errors).toEqual([]);}

for(const layout of ['studio','immersive']){
 test(`${layout}: slow AlphaFold text cannot overwrite current DNA, manual sequence, or a newer actual file`,async({page})=>{
  const fixture=await setup(page,layout);await page.getByRole('button',{name:'AlphaFold',exact:true}).click();const panel=page.locator('.alphafold-panel'),file=panel.getByLabel('Upload FASTA / text'),editor=panel.locator('#af-sequence'),status=panel.getByRole('status').filter({hasText:/^Sequence:/});
  await hold(page,'old-af-current.fa');await file.setInputFiles(upload('old-af-current.fa','>old\nTTTTACGT'));await pending(page,'old-af-current.fa');await panel.getByRole('button',{name:'Use current edited DNA',exact:true}).click();await expect(editor).toHaveValue(fixture.work.state.sequence);await expect(status).toContainText('linked to current working DNA');await release(page,'old-af-current.fa');await expect(editor).toHaveValue(fixture.work.state.sequence);await expect(status).toContainText('linked to current working DNA');
  await hold(page,'old-af-manual.fa');await file.setInputFiles(upload('old-af-manual.fa','>older\nAACCGGTT'));await pending(page,'old-af-manual.fa');const manual='>manual exact raw\nACGTACGT\n ';await editor.fill(manual);await release(page,'old-af-manual.fa');await expect(editor).toHaveValue(manual);await expect(status).toContainText('user-supplied; retained');
  await hold(page,'old-af-newer.fa');await file.setInputFiles(upload('old-af-newer.fa','>oldest\nTTTTGGGG'));await pending(page,'old-af-newer.fa');const latest='>latest actual File\nGATTACAGATTACA\n';await file.setInputFiles(upload('latest-af.fa',latest));await expect(editor).toHaveValue(latest);await release(page,'old-af-newer.fa');await expect(editor).toHaveValue(latest);await expect(status).toContainText('user-supplied; retained');await unchanged(page,fixture);
 });

 test(`${layout}: Research, Training and Optimization preserve newer raw drafts and files without scientific submission`,async({page})=>{
  const fixture=await setup(page,layout);
  const families=[{name:'Research prototypes',id:'research',editor:'#research-input',example:researchExamples.rare},{name:'Inverse design lab',id:'training',editor:'#training-config',example:trainingExample},{name:'Optimization studio',id:'optimization',editor:'#solver-input',example:examples.ancestry}];
  for(const family of families){
   await page.getByRole('button',{name:family.name,exact:true}).click();const editor=page.locator(family.editor),panel=page.locator('section.optimization').filter({has:editor}),file=panel.locator('.inline-actions input[type="file"]');await expect(editor).toBeVisible();
   const manual=' \n'+JSON.stringify({...structuredClone(family.example),fixtureNote:'newer explicit manual draft'},null,2)+'\n ';
   const slow=family.id+'-slow-manual.json';await hold(page,slow);await file.setInputFiles(upload(slow,JSON.stringify({...family.example,fixtureNote:'older slow file'})));await pending(page,slow);await editor.fill(manual);await release(page,slow);await expect(editor).toHaveValue(manual);
   const older=family.id+'-slow-newer.json',latest=' \n'+JSON.stringify({...structuredClone(family.example),fixtureNote:'latest actual JSON file'},null,2)+'\n ';await hold(page,older);await file.setInputFiles(upload(older,JSON.stringify({...family.example,fixtureNote:'outdated file A'})));await pending(page,older);await file.setInputFiles(upload(family.id+'-latest.json',latest));await expect(editor).toHaveValue(latest);await release(page,older);await expect(editor).toHaveValue(latest);
   const errorFile=family.id+'-slow-invalid.json';await hold(page,errorFile);await file.setInputFiles(upload(errorFile,'{invalid old uploaded JSON}'));await pending(page,errorFile);await editor.fill(manual);const alerts=await page.getByRole('alert').allTextContents();await release(page,errorFile);await expect(editor).toHaveValue(manual);expect(await page.getByRole('alert').allTextContents()).toEqual(alerts);
  }
  // Same workspace/tool, but a historical datasource: old live files must not
  // populate replay fields or replace the owner's original live draft.
  const editor=page.locator('#solver-input'),panel=page.locator('section.optimization').filter({has:editor}),file=panel.locator('.inline-actions input[type="file"]'),live=await editor.inputValue();await hold(page,'optimization-before-replay.json');await file.setInputFiles(upload('optimization-before-replay.json',JSON.stringify({...examples.ancestry,fixtureNote:'late live import'})));await pending(page,'optimization-before-replay.json');await page.getByRole('button',{name:'Version history',exact:true}).click();await expect(page.locator('.save-state')).toContainText('all changes saved');const history=page.getByRole('slider',{name:'History revision',exact:true}).first();await history.focus();await history.press('ArrowLeft');await expect(page.getByRole('region',{name:'Historical playback',exact:true})).toBeVisible();await expect(editor).toHaveAttribute('readonly','');await expect(file).toBeDisabled();await release(page,'optimization-before-replay.json');await expect(editor).not.toHaveValue(/late live import/);
  await page.getByRole('region',{name:'Historical playback',exact:true}).getByRole('button',{name:'Return to live',exact:true}).click();await expect(page.getByRole('region',{name:'Historical playback',exact:true})).toBeHidden();await page.getByRole('button',{name:'Optimization studio',exact:true}).click();await expect(editor).toHaveValue(live);await unchanged(page,fixture);
 });

 test(`${layout}: ancestry panel imports keep the newest validated declared panel and suppress stale invalid-panel errors`,async({page})=>{
  const fixture=await setup(page,layout);await page.getByRole('button',{name:'Optimization studio',exact:true}).click();const editor=page.locator('#solver-input'),panel=page.locator('section.optimization').filter({has:editor}),file=panel.getByLabel('Import reference frequency panel');
  const declared={schema:'biolens-ancestry-panel/1',id:'latest-panel-B',version:'1',assembly:'custom',source:'Declared synthetic browser frequency fixture, not a validated population model',markerPolicy:'Synthetic independent marker fixture',markers:[{id:'m1',chrom:fixture.work.state.chrom,start:0,reference:'A',alternate:'G'}],populations:[{name:'Declared A',frequencies:{m1:.2}},{name:'Declared B',frequencies:{m1:.8}}]};
  await hold(page,'ancestry-old-panel-A.json');await file.setInputFiles(upload('ancestry-old-panel-A.json',JSON.stringify({...declared,id:'older-panel-A'})));await pending(page,'ancestry-old-panel-A.json');await file.setInputFiles(upload('ancestry-latest-panel-B.json',JSON.stringify(declared)));await expect(panel).toContainText('latest-panel-B v1');await release(page,'ancestry-old-panel-A.json');await expect(panel).toContainText('latest-panel-B v1');await expect(panel).not.toContainText('older-panel-A v1');
  await hold(page,'ancestry-old-invalid.json');await file.setInputFiles(upload('ancestry-old-invalid.json',JSON.stringify({...declared,version:{invalid:true}})));await pending(page,'ancestry-old-invalid.json');await file.setInputFiles(upload('ancestry-new-valid-C.json',JSON.stringify({...declared,id:'latest-panel-C'})));await expect(panel).toContainText('latest-panel-C v1');const alerts=await page.getByRole('alert').allTextContents();await release(page,'ancestry-old-invalid.json');await expect(panel).toContainText('latest-panel-C v1');expect(await page.getByRole('alert').allTextContents()).toEqual(alerts);await unchanged(page,fixture);
 });
}
