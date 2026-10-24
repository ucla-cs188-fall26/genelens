import {test,expect} from '@playwright/test';
import {researchExamples,researchProjects} from '../shared/research-examples.js';
import {seedPopulationWorkspace,populationFixtureSequence} from './helpers/population-workspace.js';
test('research prototypes run real Python models and expose benchmark artifacts',async({page},testInfo)=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await expect(page.locator('.save-state')).toContainText('all changes saved');
 await page.getByRole('button',{name:'Research prototypes',exact:true}).click();
 for(const [kind,name] of researchProjects){
  await page.getByRole('button',{name,exact:true}).click();
  const input=structuredClone(researchExamples[kind]);
  if(kind==='rare'){input.policy='greedy';input.config.months=2;}
  if(kind==='nanopore')input.config.duration=30;
  await page.locator('#research-input').fill(JSON.stringify(input));
  const response=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/research/'+kind)&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Run research model',exact:true}).click();
  const resolved=await response;
  expect(resolved.status(),await resolved.text()).toBe(200);
  await expect(page.locator('.solver-status')).toBeVisible();
  await expect(page.locator('.research-metrics')).not.toBeEmpty();
  await expect(page.getByRole('button',{name:'Run research model',exact:true})).toBeEnabled();
  await page.screenshot({path:testInfo.outputPath('research-'+kind+'.png'),fullPage:true});
 }
 expect(errors).toEqual([]);
 const artifacts=await page.request.get('/api/research/artifacts');
 expect(artifacts.ok()).toBeTruthy();
 const files=await artifacts.json();expect(files.some(f=>f.name==='nanopore_benchmarks.csv')).toBeTruthy();
});
test('population CRISPR design renders selected guide Cas9 complexes',async({page},testInfo)=>{
 const work=await seedPopulationWorkspace(page);
 await page.goto('/');
 await expect(page.locator('.save-state')).toContainText('all changes saved');
 await page.getByRole('button',{name:'Optimization studio',exact:true}).click();
 await page.getByRole('button',{name:'Population-aware CRISPR',exact:true}).click();
 const beforeExample=await page.locator('#solver-input').inputValue();
 await page.getByRole('button',{name:'Replace with example',exact:true}).click();
 const exampleReview=page.getByRole('region',{name:'Example replacement review',exact:true});
 await expect(exampleReview).toBeVisible();
 await expect(page.locator('#solver-input')).toHaveValue(beforeExample);
 await exampleReview.getByRole('button',{name:'Confirm replacement',exact:true}).click();
 await expect(page.getByText(/Declared synthetic population example/)).toBeVisible();
 const syntheticResponse=page.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/optimize/population-crispr')&&response.request().method()==='POST');
 await page.getByRole('button',{name:'Run optimization',exact:true}).click();
 expect((await syntheticResponse).ok()).toBeTruthy();
 await expect(page.locator('.solver-status')).toBeVisible();
 const showGuides=page.getByRole('button',{name:'View selected CRISPR guides in 3D',exact:true});
 await expect(showGuides).toBeDisabled();
 await expect(page.getByText(/example guide coordinates are synthetic/)).toBeVisible();
 await page.getByRole('button',{name:'Relink context fields',exact:true}).click();
 await expect.poll(async()=>JSON.parse(await page.locator('#solver-input').inputValue()).candidates?.every(guide=>guide.id?.startsWith('g')&&guide.sequence&&Number.isFinite(guide.position)&&guide.pam&&guide.strand)).toBeTruthy();
 const input=JSON.parse(await page.locator('#solver-input').inputValue());
 expect(input.candidates.length).toBeGreaterThan(0);
 expect(input.candidates.every(guide=>guide.sequence&&Number.isFinite(guide.position)&&guide.pam&&guide.strand)).toBeTruthy();
 await expect(page.getByRole('button',{name:'Run optimization',exact:true})).toBeDisabled();
 // Explicitly supplied simulated sequence cohort, not inferred personal data.
 input.individuals=[{id:'declared-simulated-sequence',sequence:populationFixtureSequence,start:0,chrom:work.state.chrom}];
 input.provenance={kind:'declared-sequence-cohort',source:'Browser synthetic DNA fixture and explicitly supplied simulated sequence; no real-person inference'};
 await page.locator('#solver-input').fill(JSON.stringify(input));
 await expect(page.getByRole('button',{name:'Run optimization',exact:true})).toBeEnabled();
 const linkedResponse=page.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/optimize/population-crispr')&&response.request().method()==='POST');
 await page.getByRole('button',{name:'Run optimization',exact:true}).click();
 expect((await linkedResponse).ok()).toBeTruthy();
 await expect(showGuides).toBeEnabled();
 await showGuides.click();
 await expect(page.locator('.scene canvas')).toBeVisible();
 await expect(page.locator('.save-state')).toContainText('all changes saved');
 await page.waitForTimeout(1200);
 const bounds=await page.locator('.scene canvas').boundingBox();
 let actualComplex=false,complexPoint;
 const raycastEvidence = new Set();
 for(const dy of [-70,-90,-50,-110,-30,0]){
  for(const dx of [-80,-60,-40,-20,0,20,40,60,80]){
   await page.mouse.move(bounds.x+bounds.width/2+dx,bounds.y+bounds.height/2+dy);
   await page.waitForTimeout(350); // Explicit hover stillness delay is 300 ms.
   const tooltip=await page.locator('.molecule-tooltip').textContent({timeout:150}).catch(()=>'');
   if(tooltip)raycastEvidence.add(tooltip);
   if(tooltip.includes('SpCas9 guide complex')&&tooltip.includes('Declared guide and PAM intervals match the displayed sequence')){actualComplex=true;complexPoint={x:bounds.x+bounds.width/2+dx,y:bounds.y+bounds.height/2+dy};break;}
  }
  if(actualComplex)break;
 }
 if(!actualComplex)console.log('Cas9 raycast evidence',JSON.stringify([...raycastEvidence]));
 expect(actualComplex,'A rendered Cas9 complex must expose a matching sequence/PAM through actual raycasting').toBeTruthy();
 await page.mouse.click(complexPoint.x,complexPoint.y);
 await expect(page.getByRole('article',{name:'Anchored feature details',exact:true})).toContainText('CRISPR guide');
 await page.screenshot({path:testInfo.outputPath('population-crispr-3d.png'),fullPage:true});
});
