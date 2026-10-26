import {test,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
for(const layout of ['studio','immersive'])test(`${layout}: Inspector opens verified editable reference in a separate workspace from populated working DNA`,async({page})=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED Inspector source intent'}}));
 const original='ACGT'.repeat(30),feature={id:'foreign-reference',name:'SIMULATED declared reference feature',genome:'hg38',chrom:'chr2',start:900002,end:900010,source:'SIMULATED'};
 for(const [type,payload]of [['load',{genome:'custom',chrom:'working-source',start:900000,sequence:original,source:'SIMULATED',tracks:[{id:'source-records',kind:'genes',source:'SIMULATED',features:[feature]}]}],['view',{center:900040,span:120,sceneLevel:'sequence',dockOpen:false}]])work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;
 // Actual server/provider read verifies the public reference bytes. The source
 // feature above is declared synthetic; it is not a biological annotation claim.
 const reference=await json(await page.request.get('/api/region?genome=hg38&chrom=chr2&start=900002&end=900010&tracks=false'));
 expect(reference).toMatchObject({genome:'hg38',chrom:'chr2',start:900002,end:900010,source:'UCSC'});expect(reference.sequence).toMatch(/^[ACGTN]{8}$/i);
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,id:work.id,layout});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 await invokeWorkspaceCommand(page,'Accessible feature list');const records=page.getByRole('dialog',{name:'Genomic evidence records',exact:true});await records.getByRole('button',{name:'SIMULATED declared reference feature · 900003–900010',exact:true}).click();await expect(records).toBeHidden();
 const inspector=page.locator('.inspector.open'),open=inspector.getByRole('button',{name:'Open editable reference sequence',exact:true});await expect(open).toBeEnabled();await expect(inspector).toContainText('Opens reference DNA for editing.');
 const created=page.waitForResponse(response=>response.request().method()==='POST'&&new URL(response.url()).pathname==='/api/workspaces');await open.click();const copy=await json(await created);expect(copy.id).not.toBe(work.id);
 await expect.poll(async()=>{const current=await json(await page.request.get(`/api/workspaces/${copy.id}`));return {genome:current.state.genome,chrom:current.state.chrom,start:current.state.start,sequence:current.state.sequence,source:current.state.source};}).toEqual({genome:'hg38',chrom:'chr2',start:900002,sequence:reference.sequence,source:'UCSC'});
 await invokeWorkspaceCommand(page,'Open workspace controls');await expect(page.getByRole('combobox',{name:'Select workspace',exact:true})).toHaveValue(copy.id);
 const retained=await json(await page.request.get(`/api/workspaces/${work.id}`));expect(retained.state.sequence).toBe(original);expect(retained.state.tracks[0].features[0]).toMatchObject(feature);expect(retained.events.filter(event=>event.type==='edit')).toEqual([]);expect(errors).toEqual([]);
});
