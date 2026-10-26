import {openExactPrecision} from './helpers/exact-precision.js';
import {test,expect} from '@playwright/test';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';

async function setup(page,layout,initialTracks=[]){
 const {user}=await(await page.request.post('/api/auth/guest',{data:{}})).json();
 let work=await(await page.request.post('/api/workspaces',{data:{name:`Transitions ${layout}`}})).json();
 async function command(type,payload){const current=await(await page.request.get(`/api/workspaces/${work.id}`)).json();const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:current.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;return work;}
 await command('load',{genome:'custom',chrom:'chrA',start:900000,sequence:'ACGT'.repeat(30),source:'SIMULATED',tracks:initialTracks});
 await command('view',{center:900040,span:120,sceneLevel:'sequence',dockOpen:false});
 await page.route('**/api/genome/*/search?**',route=>route.fulfill({json:[{name:'SIMULATED B',genome:'custom',chrom:'chrB',start:0,end:100,source:'SIMULATED',description:'Synthetic test source, not a public reference'}]}));
 await page.route('**/api/genome/hg38/chromosomes',route=>route.fulfill({json:[{name:'chr2',size:1000000}]}));
 await page.route('**/api/region?**',route=>{const q=new URL(route.request().url()).searchParams,start=Number(q.get('start')),end=Number(q.get('end'));return route.fulfill({json:{genome:q.get('genome'),chrom:q.get('chrom'),start,end,sequence:'A'.repeat(Math.min(100000,end-start)),source:'SIMULATED',tracks:[],warnings:[]}});});
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,id:work.id,layout});
 return {user,command,get work(){return work;},async read(){return (await page.request.get(`/api/workspaces/${work.id}`)).json();},async open(){await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');}};
}
for(const layout of ['studio','immersive']){
 test(`${layout}: issued undo completes on A without replacing newer selected workspace B`,async({page})=>{
  const f=await setup(page,layout),original=f.work.state.sequence;await f.command('edit',{start:0,end:1,sequence:'T'});
  const b=await(await page.request.post('/api/workspaces',{data:{name:'Undo destination B'}})).json();const loaded=await page.request.post(`/api/workspaces/${b.id}/events`,{data:{id:crypto.randomUUID(),revision:b.revision,type:'load',payload:{genome:'custom',chrom:'B',start:0,sequence:'GGGG',source:'SIMULATED'}}});expect(loaded.ok(),await loaded.text()).toBeTruthy();
  await f.open();await page.locator('.studio-menu > summary').filter({hasText:/^File$/}).click();await page.getByRole('button',{name:'Open workspace controls',exact:true}).click();const picker=page.getByLabel('Select workspace',{exact:true});await picker.focus();await expect(picker.locator(`option[value="${b.id}"]`)).toHaveCount(1);
  let release;const gate=new Promise(resolve=>{release=resolve;});let issued=false;await page.route(`**/api/workspaces/${f.work.id}/undo`,async route=>{issued=true;await gate;await route.continue();});
  await page.locator('.studio-menu > summary').filter({hasText:/^Edit$/}).click();await page.getByRole('button',{name:/^Undo my last change/}).click();await expect.poll(()=>issued).toBe(true);
  await picker.selectOption(b.id);await expect(picker).toHaveValue(b.id);const result=page.waitForResponse(response=>response.url().endsWith(`/workspaces/${f.work.id}/undo`));release();const response=await result;expect(response.ok(),await response.text()).toBeTruthy();
  await expect(picker).toHaveValue(b.id);await expect(page.locator('.studio-project-name')).toHaveText('Undo destination B');expect((await f.read()).state.sequence).toBe(original);expect((await(await page.request.get(`/api/workspaces/${b.id}`)).json()).state.sequence).toBe('GGGG');
 });
 test(`${layout}: latest workspace intent wins reversed GET and replay search cannot browse`,async({page})=>{
  const f=await setup(page,layout),b=await(await page.request.post('/api/workspaces',{data:{name:'Delayed B'}})).json(),c=await(await page.request.post('/api/workspaces',{data:{name:'Latest C'}})).json();
  for(const destination of [b,c]){const response=await page.request.post(`/api/workspaces/${destination.id}/events`,{data:{id:crypto.randomUUID(),revision:destination.revision,type:'load',payload:{genome:'custom',chrom:'sequence',start:0,sequence:'ACGT',source:'SIMULATED'}}});expect(response.ok(),await response.text()).toBeTruthy();}
  await f.open();await page.locator('.studio-menu > summary').filter({hasText:/^File$/}).click();await page.getByRole('button',{name:'Open workspace controls',exact:true}).click();
  const picker=page.getByLabel('Select workspace',{exact:true});await picker.focus();await expect(picker.locator(`option[value="${b.id}"]`)).toHaveCount(1);
  let releaseB;const gate=new Promise(resolve=>{releaseB=resolve;});let requestedB=false;
  await page.route(`**/api/workspaces/${b.id}`,async route=>{if(route.request().method()==='GET'){requestedB=true;await gate;}await route.continue();});
  await picker.selectOption(b.id);await expect.poll(()=>requestedB).toBe(true);await picker.selectOption(c.id);await expect(picker).toHaveValue(c.id);
  const late=page.waitForResponse(response=>response.request().method()==='GET'&&response.url().endsWith(`/workspaces/${b.id}`));releaseB();await late;
  await expect(picker).toHaveValue(c.id);await expect(page.locator('.studio-project-name')).toHaveText('Latest C');
  await picker.selectOption(f.work.id);await expect(picker).toHaveValue(f.work.id);
  await page.getByRole('button',{name:'Version history',exact:true}).click();await expect.poll(async()=>{const current=await f.read();return current.state.view.panel;}).toBe('history');
  const slider=page.getByLabel('History revision',{exact:true});await slider.focus();await slider.press('Home');await slider.press('ArrowRight');await expect(slider).toHaveValue('1');
  const before=await f.read(),search=page.getByLabel('Search genome',{exact:true});await search.fill('synthetic destination');const destination=page.getByRole('option').filter({hasText:'SIMULATED B'});await expect(destination).toBeVisible();await destination.click();
  await expect(page.getByText('Return to the current revision before navigating.',{exact:true})).toBeVisible();await expect(slider).toHaveValue('1');
  const after=await f.read();expect(after.events).toEqual(before.events);expect(after.state.sequence).toBe(before.state.sequence);expect(after.state.browseLocation).toEqual(before.state.browseLocation);
 });
 test(`${layout}: working return and analysis frame preserve fresh selection and explicit Gene honors source identity`,async({page})=>{
  // Saved synthetic source track, not catalog-add or an imported dataset.
  const f=await setup(page,layout,[{id:'synthetic-cross-locus',kind:'genes',label:'SIMULATED cross-locus fixture',source:'SIMULATED',enabled:true,features:[{id:'simulated-gene-B',name:'SIMULATED gene B',genome:'hg38',chrom:'chr2',start:900002,end:900010,source:'SIMULATED'}]}]),input={sequence:f.work.state.sequence,pattern:'AC'};
  // Recorded SIMULATED output only: no optimizer/scientific execution is run.
  const result={status:'completed',pattern:'AC',hits:[{start:0,end:2,strand:'+',sequence:'AC'}]},manifest=finishAnalysisRun(await createAnalysisRun({module:'motif',input,state:f.work.state,workspaceId:f.work.id,valueKind:'simulated',outputType:'interval'}),'completed',{output:result});
  await f.command('analysis',{kind:'motif',input,result,manifest});
  await f.open();const first=page.getByLabel('Selection first base',{exact:true}),last=page.getByLabel('Selection last base',{exact:true});
  async function choose(a,b){const select=page.getByRole('button',{name:'Select DNA in 3D',exact:true});if(await select.getAttribute('aria-pressed')!=='true')await select.click();await expect(select).toHaveAttribute('aria-pressed','true');await openExactPrecision(page);await first.fill(String(a));await last.fill(String(b));await page.getByRole('button',{name:'Select exact interval',exact:true}).click();await expect.poll(async()=>{const w=await f.read();return [w.state.selection?.start,w.state.selection?.end];}).toEqual([a-1,b]);}
  await choose(3,4);const search=page.getByLabel('Search genome',{exact:true});await search.fill('synthetic B');const destination=page.getByRole('option').filter({hasText:'SIMULATED B'});await expect(destination).toBeVisible();await destination.click();await expect.poll(async()=>(await f.read()).state.browseLocation?.chrom).toBe('chrB');
  await page.getByRole('button',{name:'Frame opened DNA',exact:true}).click();await expect.poll(async()=>(await f.read()).state.view.center).toBe(900060);await expect(first).toHaveValue('3');await expect(last).toHaveValue('4');
  await choose(9,10);await page.getByRole('button',{name:'Optimization studio',exact:true}).click();await page.locator('.saved-analyses button').filter({hasText:'Motif detection'}).click();await page.getByRole('button',{name:'Focus match 1',exact:true}).click();await expect(first).toHaveValue('9');await expect(last).toHaveValue('10');
  const tracks=page.getByRole('button',{name:'2D tracks',exact:true});if(await tracks.getAttribute('aria-pressed')!=='true')await tracks.click();await page.getByRole('button',{name:/^SIMULATED gene B:/}).click();
  const before=await f.read();expect(before.state.sequence).toBe(input.sequence);
  const inspector=page.locator('.inspector .inspection');await expect(inspector.locator('dd').nth(0)).toHaveText('hg38');await expect(inspector.locator('dd').nth(1)).toHaveText('chr2');
  const link=new URL(await inspector.getByRole('link',{name:'Open in UCSC',exact:true}).getAttribute('href'));expect(link.searchParams.get('db')).toBe('hg38');expect(link.searchParams.get('position')).toBe('chr2:900003-900010');
  expect(before.state.view.geneView).not.toBe(true,'Ordinary source pick must not frame or navigate');
  await page.getByRole('button',{name:'Gene',exact:true}).click();await expect.poll(async()=>{const w=await f.read();return [w.state.browseLocation?.chrom,w.state.view.geneView];}).toEqual(['chr2',true]);
  expect((await f.read()).state.sequence).toBe(input.sequence);
  // Reference browsing intentionally has no original custom project tracks.
  // Gene framing must retain the selected source record, not require picking
  // that absent custom track a second time or fabricate reference evidence.
  await expect(inspector.locator('h2')).toHaveText('SIMULATED gene B');await expect(inspector.locator('dd').nth(0)).toHaveText('hg38');await expect(inspector.locator('dd').nth(1)).toHaveText('chr2');await expect(inspector.locator('dd').nth(2)).toHaveText('900,003');await expect(inspector.locator('dd').nth(3)).toHaveText('900,010');
  const retainedLink=new URL(await inspector.getByRole('link',{name:'Open in UCSC',exact:true}).getAttribute('href'));expect(retainedLink.searchParams.get('db')).toBe('hg38');expect(retainedLink.searchParams.get('position')).toBe('chr2:900003-900010');await expect(inspector.getByRole('button',{name:'Open editable reference sequence',exact:true})).toBeEnabled();
  const retainedOriginal=await f.read(),sourceTrack=retainedOriginal.state.tracks.find(track=>track.id==='synthetic-cross-locus');expect(sourceTrack).toMatchObject({id:'synthetic-cross-locus',source:'SIMULATED'});expect(sourceTrack.features.find(feature=>feature.id==='simulated-gene-B')).toMatchObject({id:'simulated-gene-B',name:'SIMULATED gene B',genome:'hg38',chrom:'chr2',start:900002,end:900010,source:'SIMULATED'});expect(retainedOriginal.state.sequence).toBe(input.sequence);
  // This explicit editable reference copy must use real server-authoritative
  // UCSC DNA, not the synthetic browsing-only adapter above. request.get
  // bypasses page.route; the server revalidates the subsequent load itself.
  const trustedResponse=await page.request.get('/api/region?genome=hg38&chrom=chr2&start=900002&end=900010&tracks=false');expect(trustedResponse.ok(),await trustedResponse.text()).toBeTruthy();const verifiedActual=await trustedResponse.json();expect(verifiedActual).toMatchObject({genome:'hg38',chrom:'chr2',start:900002,end:900010,source:'UCSC'});expect(verifiedActual.sequence).toMatch(/^[ACGTN]{8}$/i);
  await page.route('**/api/region?**',route=>{const q=new URL(route.request().url()).searchParams;if(q.get('genome')==='hg38'&&q.get('chrom')==='chr2'&&q.get('start')==='900002'&&q.get('end')==='900010'&&q.get('tracks')==='false')return route.fulfill({json:verifiedActual});return route.fallback();});
  const created=page.waitForResponse(response=>response.request().method()==='POST'&&response.url().endsWith('/api/workspaces'));
  await inspector.getByRole('button',{name:'Open editable reference sequence',exact:true}).click();const copy=await(await created).json();
  await expect.poll(async()=>{const w=await(await page.request.get(`/api/workspaces/${copy.id}`)).json();return [w.state.genome,w.state.chrom,w.state.start,w.state.sequence,w.state.source];}).toEqual(['hg38','chr2',900002,verifiedActual.sequence,'UCSC']);
  expect((await f.read()).state.sequence).toBe(input.sequence,'Explicit feature sequence creates a copy instead of replacing the original construct');
 });
}
