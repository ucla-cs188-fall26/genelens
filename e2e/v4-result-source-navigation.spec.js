import {test,expect} from '@playwright/test';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
import {researchExamples} from '../shared/research-examples.js';

// Stored completed research result, not a solver correctness test. Real server
// document/browse events; only external reference transport is synthetic.
for(const layout of ['Studio','Immersive'])test(`${layout}: explicit result source browses another locus without replacing edited construct`,async({page})=>{
 const {user}=await(await page.request.post('/api/auth/guest',{data:{}})).json();let work=await(await page.request.post('/api/workspaces',{data:{name:'Result source ownership'}})).json();
 const send=async(type,payload)=>{const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;};
 await send('load',{genome:'custom',chrom:'construct-A',start:0,sequence:'ACGT'.repeat(30),source:'SIMULATED',tracks:[]});
 await send('edit',{start:1,end:2,sequence:'T'});await send('annotation',{kind:'highlight',start:5,end:9,label:'Keep construct note',color:'#f6bd60'});
 const input=structuredClone(researchExamples.rare);input.cases=[{id:'explicit-other-locus',anchor:{assembly:'hg38',contig:'chr7',coordinateDomain:'reference',start0:2000,end0:2040}}];
 const result={status:'completed',metrics:{expected_benefit:0},monthly:[],groups:[],allocations:[],method:'Stored UI fixture, not executed solver'};
 const manifest=finishAnalysisRun(await createAnalysisRun({module:'rare',input,state:work.state,workspaceId:work.id,scope:'scenario'}),'completed',{output:result});
 await send('research',{kind:'rare',input,result,manifest});const before=structuredClone(work.state),beforeEvents=work.events.length;
 const reads=[],scientific=[];page.on('request',request=>{const path=new URL(request.url()).pathname;if(request.method()==='POST'&&/\/(optimize|train|generate|pretrained-generate|similarity|research\/rare)/.test(path))scientific.push(path);});
 await page.route('**/api/organisms',route=>route.fulfill({json:[{id:'hg38',name:'Synthetic reference transport fixture'}]}));
 await page.route('**/api/genome/hg38/**',route=>{const url=new URL(route.request().url());if(url.pathname.endsWith('/chromosomes'))return route.fulfill({json:[{name:'chr7',size:100000}]});if(url.pathname.endsWith('/tracks'))return route.fulfill({json:[]});if(url.pathname.endsWith('/chromosome-overview'))return route.fulfill({json:{genome:'hg38',chrom:'chr7',genes:[],bins:[]}});return route.fulfill({status:400,json:{error:'Unexpected synthetic reference endpoint'}});});
 await page.route('**/api/region?*',route=>{const url=new URL(route.request().url()),start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));reads.push({genome:url.searchParams.get('genome'),chrom:url.searchParams.get('chrom'),start,end});return route.fulfill({json:{genome:'hg38',chrom:'chr7',start,end,sequence:'C'.repeat(end-start),source:'Synthetic reference fixture',tracks:[],warnings:[]}});});
 await page.addInitScript(({userId,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase()}));},{userId:user.id,id:work.id,layout});
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await expect(page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true})).toHaveAttribute('aria-pressed','true');
 const toolsMenu=page.locator('.studio-menu').filter({has:page.locator('summary').filter({hasText:/^Tools$/})});await toolsMenu.locator('summary').click();await toolsMenu.getByRole('button',{name:'Research prototypes',exact:true}).click();
 await page.locator('.saved-analyses').getByRole('button',{name:/Rare-disease reanalysis.*completed/}).click();await page.getByRole('button',{name:'Focus source anchor: explicit-other-locus',exact:true}).click();
 await expect.poll(async()=>{const saved=await(await page.request.get(`/api/workspaces/${work.id}`)).json();return saved.state.browseLocation?.chrom;}).toBe('chr7');
 const saved=await(await page.request.get(`/api/workspaces/${work.id}`)).json();expect(saved.state.sequence).toBe(before.sequence);expect(saved.state.annotations).toEqual(before.annotations);expect(saved.state.genome).toBe('custom');expect(saved.state.chrom).toBe('construct-A');expect(saved.state.sequenceRevision).toEqual(before.sequenceRevision);expect(saved.events.slice(beforeEvents).every(event=>['browse','view','selection'].includes(event.type))).toBe(true);expect(scientific).toEqual([]);
 await expect.poll(()=>reads.some(row=>row.chrom==='chr7'&&row.start<=2000&&row.end>=2040)).toBe(true);
});
