import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {seedPopulationWorkspace} from './helpers/population-workspace.js';

for(const layout of ['studio','immersive'])test(`${layout}: lowercase scientific input automatically renders both-strand motif results without rewriting its export`,async({page})=>{
 let work=await seedPopulationWorkspace(page,layout);
 const sequence='ACGTTACG',input={sequence:sequence.toLowerCase(),pattern:'ACG'},errors=[],submissions=[];
 // Explicit simulated construct; actual solver, ledger, analysis event and renderers.
 // No prediction response, mapping or persistence is intercepted or fabricated.
 for(const [type,payload] of [['load',{genome:'custom',chrom:'case-fixture',start:0,sequence,source:'SIMULATED',tracks:[]}],['view',{center:4,span:16,sceneLevel:'sequence',dockOpen:true}]]){
  const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});
  expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;
 }
 page.on('pageerror',error=>errors.push(error.message));
 page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname==='/api/optimize/motif')submissions.push(request.postDataJSON());});
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
 await page.getByRole('button',{name:'Optimization studio',exact:true}).click();
 await page.getByRole('button',{name:'Motif detection',exact:true}).click();
 await page.locator('#solver-input').fill(JSON.stringify(input));
 const pending=page.waitForResponse(response=>response.request().method()==='POST'&&new URL(response.url()).pathname==='/api/optimize/motif');
 await page.getByRole('button',{name:'Run optimization',exact:true}).click();
 const response=await pending;expect(response.ok(),await response.text()).toBeTruthy();const actual=await response.json();
 expect(actual.hits.map(hit=>hit.strand).sort()).toEqual(['+','+','-']);
 const download=page.waitForEvent('download');await page.getByRole('button',{name:'Export solution',exact:true}).click();
 const exported=JSON.parse(await fs.readFile(await(await download).path(),'utf8'));
 expect(exported.input).toEqual(input);expect(exported.manifest.inputs).toEqual(input);expect(exported.result).toEqual(actual);
 expect(exported.manifest.scope).toBe('sequence');expect(exported.manifest.source).toMatchObject({assembly:'custom',contig:'case-fixture',start0:0,sequence});
 expect(submissions).toHaveLength(1);expect(submissions[0].sequence).toBe(input.sequence);
 const label=`motif · run ${exported.manifest.id.slice(0,8)}`;
 // Assert normal displayed evidence, not an adapter called by this test. Neither
 // Annotate matches nor Focus nor a separate Display command has been clicked.
 const row=page.getByRole('group',{name:label,exact:true});
 await expect(row.locator('.track-feature')).toHaveCount(actual.hits.length);
 for(const hit of actual.hits){
  expect(hit.sequence).toBe(hit.strand==='-'?'ACG':sequence.slice(hit.start,hit.end));
  await expect(row.getByRole('button',{name:`ACG: ${hit.start+1}–${hit.end}`,exact:true})).toHaveCount(1);
 }
 // Scientific counts now live in the readable, collapsible layer legend,
 // not an obsolete spatial span. Opening details changes presentation only.
 const layerBrowser=page.getByRole('group',{name:'3D evidence layer browser',exact:true});
 await layerBrowser.locator('summary').filter({hasText:'Evidence legend details'}).click();
 const legend=layerBrowser.getByRole('region',{name:/^Evidence legend /}).filter({has:page.getByText(label,{exact:true})});
 await expect(legend).toHaveCount(1);await expect(legend).toBeVisible();
 await expect(legend.locator('p')).toContainText(`${label} · ${actual.hits.length} observed records / ${actual.hits.length} displayed records or summaries`);
 await expect(page.getByRole('button',{name:'Annotate matches (up to 100)',exact:true})).toBeEnabled();
 await expect.poll(async()=>{const saved=await(await page.request.get(`/api/workspaces/${work.id}`)).json();return saved.events.some(event=>event.type==='analysis'&&event.payload.manifest?.id===exported.manifest.id);}).toBe(true);
 const stored=await(await page.request.get(`/api/workspaces/${work.id}`)).json();
 const event=stored.events.find(event=>event.type==='analysis'&&event.payload.manifest?.id===exported.manifest.id);
 expect(event.payload.manifest.inputs).toEqual(input);expect(event.payload.result).toEqual(actual);
 expect(stored.state.sequence).toBe(sequence);expect(stored.events.filter(event=>event.type==='annotation')).toHaveLength(0);
 expect(errors).toEqual([]);
});
