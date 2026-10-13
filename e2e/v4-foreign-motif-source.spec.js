import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {seedPopulationWorkspace,populationFixtureSequence} from './helpers/population-workspace.js';

async function exported(page){const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Export solution',exact:true}).click();return JSON.parse(await fs.readFile(await(await pending).path(),'utf8'));}
for(const layout of ['studio','immersive'])test(`${layout}: foreign motif template stays detached while an exact explicit working template links legitimately`,async({page})=>{
 const work=await seedPopulationWorkspace(page,layout),errors=[],submissions=[];
 const read=async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname==='/api/optimize/motif')submissions.push(request.postDataJSON());});
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
 await page.getByRole('button',{name:'Optimization studio',exact:true}).click();await page.getByRole('button',{name:'Motif detection',exact:true}).click();
 async function run(input){
  await page.locator('#solver-input').fill(JSON.stringify(input));await expect(page.getByRole('button',{name:'Run optimization',exact:true})).toBeEnabled();
  const pending=page.waitForResponse(response=>response.request().method()==='POST'&&new URL(response.url()).pathname==='/api/optimize/motif');await page.getByRole('button',{name:'Run optimization',exact:true}).click();const response=await pending;expect(response.ok(),await response.text()).toBeTruthy();const actual=await response.json();expect(actual.hits.length).toBeGreaterThan(0);
  await expect(page.getByRole('button',{name:'Export solution',exact:true})).toBeVisible();const result=await exported(page);await expect.poll(async()=>(await read()).events.some(event=>event.type==='analysis'&&event.payload.manifest?.id===result.manifest.id)).toBe(true);return result;
 }
 // Both templates are declared synthetic test DNA, not real sample genotypes or
 // provider sequences. The foreign sequence is deliberately unlike the saved
 // working construct; scientific execution/persistence/downloads are real.
 const foreign={sequence:'GAATTCGAATTC',pattern:'GAATTC'},detached=await run(foreign);
 expect(detached.input).toEqual(foreign);expect(detached.manifest.inputs).toEqual(foreign);expect(detached.manifest.source).toBeNull();expect(detached.manifest.scope).toBe('scenario');expect(detached.manifest.status).toBe('completed');
 expect(submissions[0].sequence).toBe(foreign.sequence);await expect(page.getByRole('button',{name:'Annotate matches (up to 100)',exact:true})).toBeDisabled();await expect(page.getByRole('button',{name:/^Focus match \d+$/})).toHaveCount(0);
 const durable=await read();expect(durable.state.sequence).toBe(populationFixtureSequence);expect(durable.state.annotations).toEqual(work.state.annotations);expect(durable.events.some(event=>event.type==='annotation')).toBe(false);
 const ledgerResponse=await page.request.get(`/api/workspaces/${work.id}/computation-runs/${detached.manifest.id}`);expect(ledgerResponse.ok()).toBeTruthy();const ledger=await ledgerResponse.json();expect(ledger.input.input).toEqual(foreign);
 // Merely editing a new draft must not rewrite the executed foreign input or its
 // immutable export into a source-linked result.
 const matching={sequence:populationFixtureSequence,pattern:populationFixtureSequence.slice(0,4)};await page.locator('#solver-input').fill(JSON.stringify(matching));const immutable=await exported(page);expect(immutable.manifest).toEqual(detached.manifest);expect(immutable.input).toEqual(foreign);expect(immutable.result).toEqual(detached.result);
 const linked=await run(matching);expect(linked.input).toEqual(matching);expect(linked.manifest.scope).toBe('sequence');expect(linked.manifest.source).toMatchObject({assembly:work.state.genome,contig:work.state.chrom,start0:work.state.start,sequence:populationFixtureSequence});expect(linked.manifest.id).not.toBe(detached.manifest.id);
 await expect(page.getByRole('button',{name:'Annotate matches (up to 100)',exact:true})).toBeEnabled();await expect(page.getByRole('button',{name:'Focus match 1',exact:true})).toBeVisible();await page.getByRole('button',{name:'Focus match 1',exact:true}).click();
 const final=await read();expect(final.state.sequence).toBe(populationFixtureSequence);expect(final.state.annotations).toEqual(work.state.annotations);expect(submissions).toHaveLength(2);expect(submissions[1].sequence).toBe(populationFixtureSequence);expect(errors).toEqual([]);
});
