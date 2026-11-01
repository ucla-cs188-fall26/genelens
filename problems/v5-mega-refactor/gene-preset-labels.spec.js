import {sendChromosomeOverviewJSON} from '../../server/workspace-json-publication.js';
import {serializedWorkspaceResponse} from '../../tests/helpers/serialized-workspace-response.js';
import {test,expect} from '@playwright/test';
import {ownedReferenceLoadingFixture} from '../../e2e/helpers/owned-reference-loading-fixture.js';
import {fulfillEvidenceFixture} from '../../e2e/helpers/evidence-progress-fixture.js';

// Real native workspace/read/ACK and provider decoder. Custom-load strips track DTOs,
// so use the supported reference provider path rather than inventing a track grant. External annotation is
// explicitly SIMULATED; this is rendering/availability evidence, not live biology.
for(const layout of ['studio','immersive'])test(`${layout}: Gene preset captures remaining transcript-name and coordinate prose`,async({page},testInfo)=>{
 const f=await ownedReferenceLoadingFixture(page,layout);let delivered=0;
 await page.route('**/api/genome/hg38/tracks*',route=>route.fulfill({json:[{id:'ncbiRefSeqCurated',sourceTrack:'ncbiRefSeqCurated',assembly:'hg38',source:'UCSC',label:'SIMULATED exon reference',compatibility:{state:'available',renderer:'gene'}}]}));
 await page.route('**/api/track?*',async route=>{
  await fulfillEvidenceFixture(route,{id:'ncbiRefSeqCurated',sourceTrack:'ncbiRefSeqCurated',catalogId:'ncbiRefSeqCurated',kind:'genes',source:'UCSC',assembly:'hg38',chrom:'chr1',features:[{id:'reference-exon-probe',name:'SIMULATED exon reference',start:1020,end:1100,strand:'+',details:{name:'SIMULATED-TX',genome:'hg38',chrom:'chr1',strand:'+',txStart:1020,txEnd:1100,exonStarts:'1020,1060,',exonEnds:'1040,1100,',cdsStart:1030,cdsEnd:1090}}],status:'ready',sourceVersion:'controlled-reference-v1',versionStatus:'verified',completeness:{complete:true,returned:1},fetchedAt:'2026-10-31T00:00:00Z'});delivered++;
 });
 await page.route('**/api/genome/hg38/chromosome-overview?*',route=>{const chrom=new URL(route.request().url()).searchParams.get('chrom'),response=serializedWorkspaceResponse({});sendChromosomeOverviewJSON(response,{genome:'hg38',chrom,size:2000000,genes:[],bins:[],truncated:false,source:'SIMULATED'});return route.fulfill({headers:Object.fromEntries(response.headers),body:response.wireBody});});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);
 const main=page.locator('main.main'),canvas=page.locator('.scene canvas').first();
 await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect.poll(()=>delivered).toBeGreaterThan(0);
 await expect(main).toHaveAttribute('data-transcript-source','owned');
 await expect(main).toHaveAttribute('data-transcript-preparation','ready');
 const inspect=()=>canvas.evaluate(node=>{
  const own=(v,k)=>v&&typeof v==='object'?Object.getOwnPropertyDescriptor(v,k)?.value:undefined;
  let fiber=own(node,Object.getOwnPropertyNames(node).find(k=>k.startsWith('__reactFiber$'))),scene;
  for(let depth=0;fiber&&depth<80;depth++,fiber=own(fiber,'return'))for(let hook=own(fiber,'memoizedState'),i=0;hook&&i<256;i++,hook=own(hook,'next')){const current=own(own(hook,'memoizedState'),'current');if(own(current,'gl')?.domElement===node&&own(current,'scene')?.isScene)scene=own(current,'scene');}
  const boxes=[];scene?.traverse(object=>{if(!object.isInstancedMesh||object.geometry?.type!=='BoxGeometry'||object.userData?.genomicTarget!=='evidence')return;let visible=true;for(let p=object;p;p=p.parent)if(!p.visible)visible=false;boxes.push({visible,count:object.count,color:object.material?.color?.getHexString?.()});});
  return {sceneFound:!!scene,boxes};
 });
 await expect.poll(async()=>{const s=await inspect();return s.boxes.filter(b=>b.visible&&['66dfb1','bdddd4'].includes(b.color)).reduce((n,b)=>n+b.count,0);}).toBe(4);
 await page.locator('.view-footer:visible').getByRole('button',{name:'Gene',exact:true}).click();
 await expect.poll(async()=>(await f.read()).state.view.geneView).toBe(true);
 await expect(main).toHaveAttribute('data-transcript-preparation','ready');
 const caption=page.locator('button.transcript-name-label').filter({hasText:'SIMULATED exon reference'});await expect(caption).toBeVisible();
 const worldProse=()=>page.locator('.scene').evaluate(node=>[...node.querySelectorAll('span')].filter(span=>/^Gene span /.test(span.textContent||'')&&!span.closest('.scene-view-information')).length);
 expect(await worldProse()).toBe(0);
 const information=page.locator('.scene-view-information');await information.locator('summary').click();
 await expect(information).toContainText('Gene span 1,021\u20131,100 bp');
 const prose=await page.locator('.scene').evaluate(node=>[...node.querySelectorAll('span')].filter(span=>/^Gene span /.test(span.textContent||'')).map(span=>({text:span.textContent,rect:span.getBoundingClientRect().toJSON(),display:getComputedStyle(span).display,visibility:getComputedStyle(span).visibility})));
 await testInfo.attach('gene-preset-label-review',{body:JSON.stringify({layout,prose,mesh:await inspect(),view:(await f.read()).state.view,errors:f.errors}),contentType:'application/json'});
 await page.screenshot({path:testInfo.outputPath(`gene-preset-${layout}.png`)});expect(f.errors).toEqual([]);expect(f.unintended).toEqual([]);
});
