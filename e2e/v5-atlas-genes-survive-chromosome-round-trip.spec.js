import {test,expect} from '@playwright/test';
import {ownedReferenceLoadingFixture} from './helpers/owned-reference-loading-fixture.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';
import {sendChromosomeOverviewJSON} from '../server/workspace-json-publication.js';
import {serializedWorkspaceResponse} from '../tests/helpers/serialized-workspace-response.js';

// Actual native workspace/server and owned overview loader; gene responses are SIMULATED.
// Immersive hides the scale footer behind a toggle; the retained atlas is App-level, not layout-specific.
for(const layout of ['studio'])test(`${layout}: genome atlas keeps loaded genes after visiting chromosome view and reads each chromosome once`,async({page})=>{
 const f=await ownedReferenceLoadingFixture(page,layout),original=await f.read();
 const viewed=await page.request.post(`/api/workspaces/${f.work.id}/events`,{data:{id:crypto.randomUUID(),revision:original.revision,type:'view',payload:{...original.state.view,center:1000000,span:2000000,sceneLevel:'genome',dockOpen:false,camera:null}}});expect(viewed.ok(),await viewed.text()).toBe(true);
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{actor:f.user.id,id:f.work.id,layout});
 const reads=[];
 await page.route('**/api/genome/hg38/chromosome-overview*',async route=>{
  const chrom=new URL(route.request().url()).searchParams.get('chrom');reads.push(chrom);
  const gene={id:`SIMULATED-${chrom}`,name:`SIMULATED ${chrom} gene`,start:400000,end:600000,strand:'+'};
  const response=serializedWorkspaceResponse({});sendChromosomeOverviewJSON(response,{genome:'hg38',chrom,size:2000000,track:{id:'ncbiRefSeqCurated',label:'SIMULATED genes'},genes:[gene],bins:[],geneCount:1,truncated:false,sourceVersion:'SIMULATED-v1',versionStatus:'consistent',warnings:[]});
  await route.fulfill({headers:Object.fromEntries(response.headers),body:response.wireBody});
 });
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);
 await expect(page.locator('.scene canvas').first()).toHaveAttribute('data-interaction-ready','true');
 const rod=chrom=>page.getByRole('button',{name:`Select ${chrom}`,exact:true});
 await expect(rod('chr1')).toContainText('1 gene regions');await expect(rod('chr2')).toContainText('1 gene regions');
 expect(reads.sort()).toEqual(['chr1','chr2']);await expectWorkspaceSaved(page,layout);
 const footer=page.locator('.view-footer:visible');
 await footer.getByRole('button',{name:'Chromosome',exact:true}).click();await expect(rod('chr1')).toHaveCount(0);
 await expect.poll(async()=>(await f.read()).state.view.sceneLevel).toBe('chromosome');await expectWorkspaceSaved(page,layout);
 await footer.getByRole('button',{name:'Genome',exact:true}).click();
 // Loaded genes are present on the first returned frame, not refetched.
 await expect(rod('chr1')).toContainText('1 gene regions',{timeout:2000});await expect(rod('chr2')).toContainText('1 gene regions',{timeout:2000});
 await expect(rod('chr1')).not.toContainText('Loading genes');
 expect(reads.sort()).toEqual(['chr1','chr2']);
 expect(f.errors).toEqual([]);expect(f.unintended).toEqual([]);
});
