import {test,expect} from '@playwright/test';
import {researchExamples,researchProjects} from '../shared/research-examples.js';
test('research prototypes run real Python models and expose benchmark artifacts',async({page})=>{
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
  const response=page.waitForResponse(r=>r.url().endsWith('/api/research/'+kind)&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Run research model',exact:true}).click();
  const resolved=await response;
  expect(resolved.status(),await resolved.text()).toBe(200);
  await expect(page.locator('.solver-status')).toBeVisible();
  await expect(page.locator('.research-metrics')).not.toBeEmpty();
  await expect(page.getByRole('button',{name:'Run research model',exact:true})).toBeEnabled();
  await page.screenshot({path:'artifacts/research-'+kind+'.png',fullPage:true});
 }
 expect(errors).toEqual([]);
 const artifacts=await page.request.get('/api/research/artifacts');
 expect(artifacts.ok()).toBeTruthy();
 const files=await artifacts.json();expect(files.some(f=>f.name==='nanopore_benchmarks.csv')).toBeTruthy();
});
test('population CRISPR design renders selected guide Cas9 complexes',async({page})=>{
 await page.goto('/');
 await expect(page.locator('.save-state')).toContainText('all changes saved');
 await page.getByRole('button',{name:'Optimization studio',exact:true}).click();
 await page.getByRole('button',{name:'Population-aware CRISPR',exact:true}).click();
 await page.getByRole('button',{name:'Run optimization',exact:true}).click();
 await expect(page.locator('.solver-status')).toBeVisible();
 await page.getByRole('button',{name:'View selected CRISPR guides in 3D',exact:true}).click();
 await expect(page.locator('.scene canvas')).toBeVisible();
 await expect(page.locator('.save-state')).toContainText('all changes saved');
 await page.waitForTimeout(1200);
 await page.screenshot({path:'artifacts/population-crispr-3d.png',fullPage:true});
});
