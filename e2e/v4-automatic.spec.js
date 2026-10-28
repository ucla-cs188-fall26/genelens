import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';
import {JASPAR_PRESET} from '../shared/jaspar-core-preset.js';

async function fixture(page,{delayEdit=false,sequence='GAATTC'+'C'.repeat(54)}={}) {
  const user={guest:false,id:'automatic-user',name:'Automatic tester',color:'#66dfb1'};
  const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'local-context',start:0,sequence,source:'Custom',tracks:[]}});
  state.view={...state.view,span:60,center:30,sceneLevel:'sequence',dockOpen:true};
  const work={id:'automatic-document',owner:user.id,name:'Automatic document',state,initial:structuredClone(state),events:[],revision:0,members:[user]};
  const errors=[],scientificRequests=[];let release;
  const gate=delayEdit?new Promise(resolve=>release=resolve):Promise.resolve();
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    localStorage.setItem('biolens:hints-dismissed','1');
    if(!localStorage.getItem('biolens:automatic-local:v1'))localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:true,collection:'restriction-v1',orfs:false,guides:false,primers:false}));
  });
  await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname;let data=work;
    if(route.request().method()==='POST'&&/train|generate|optimiz|research|predict|submit/.test(path))scientificRequests.push(path);
    if(path==='/api/auth/me')data={user};
    else if(path==='/api/organisms')data=[];
    else if(path==='/api/workspaces')data=[work];
    else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};
    else if(path.endsWith('/events')){
      const body=route.request().postDataJSON();if(body.type==='edit')await gate;
      const event={...body,revision:++work.revision,userId:user.id,time:Date.now()};work.events.push(event);work.state=applyAction(work.state,event);data={workspace:work,event};
    } else if(path.endsWith('/models')||path.includes('/alphafold/')||path.includes('/search'))data=[];
    await route.fulfill({json:data});
  });
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  return {work,errors,scientificRequests,release};
}
const panel=page=>page.getByRole('region',{name:'Automatic local analysis'});
async function openAutomatic(page){await page.locator('.studio-menu > summary').filter({hasText:/^Tools$/}).click();await page.getByRole('button',{name:'Automatic local context',exact:true}).click();await expect(panel(page)).toBeVisible();}

for(const layout of ['Studio','Immersive'])test(`${layout}: imported motif provenance and connected overlap groups preserve individual prediction scores`,async({page})=>{
  const sequence='AAAANAAA',collection={id:'synthetic-overlaps',version:'release-7',taxon:'Synthetic test only',source:'Declared browser fixture, not measured binding',motifs:['Pone','Ptwo'].map((id,index)=>({id,version:String(index+3),pfm:{A:[9,9],C:[0,0],G:[0,0],T:[0,0]},threshold:2}))};
  const {work,errors,scientificRequests}=await fixture(page,{sequence});
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();await openAutomatic(page);
  const context=panel(page);await context.locator('summary').filter({hasText:'Import versioned profile collection'}).click();
  await context.getByLabel('Profile collection file').setInputFiles({name:'synthetic-overlaps.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(collection))});
  const provenance=context.getByRole('region',{name:'Active motif collection provenance',exact:true});await expect(provenance).toContainText('Collection synthetic-overlaps · version release-7 · taxon Synthetic test only');await expect(provenance).toContainText(collection.source);await expect(provenance).toContainText('biolens-profile-dp-2');await expect(provenance).toContainText('Whole working sequence and immutable baseline');
  await expect(context.getByText(/Motifs · 10 sites/)).toBeVisible();
  const groups=context.getByRole('region',{name:'Grouped motif predictions',exact:true});await expect(groups).toContainText('10 listed model/position predictions in 2 connected overlap groups.');await expect(groups).toContainText('20 evaluated profile/position/strand tests.');
  await expect(groups.locator('summary').filter({hasText:'Overlap Working project custom local-context bases 1–4 · 6 predictions · 2 profiles'})).toHaveCount(1);await expect(groups.locator('summary').filter({hasText:'Overlap Working project custom local-context bases 6–8 · 4 predictions · 2 profiles'})).toHaveCount(1);
  await expect(groups.getByRole('button',{name:/^Pone: /})).toHaveCount(5);await expect(groups.getByRole('button',{name:/^Ptwo: /})).toHaveCount(5);
  await expect(groups.getByRole('button',{name:/^Pone: Working project custom local-context bases 1–2/})).toContainText('scored profile · profile version 3 · log2-odds 3.78');
  const originalRow=groups.locator('li').first(),nativeCoordinates=originalRow.locator(':scope > details.analysis-native-coordinates');await nativeCoordinates.locator('summary').click();await expect(nativeCoordinates).toContainText('Sequence-local zero-based, end-exclusive [0, 2); original source offset 0.');const evidence=originalRow.locator(':scope > details').filter({has:page.locator('summary').filter({hasText:/^Original prediction scores and provenance$/})});await expect(groups.locator('pre')).toHaveCount(0);await evidence.locator('summary').click();
  const raw=JSON.parse(await evidence.locator('pre').textContent());expect(raw.name).toBe('Pone');expect(raw.profileVersion).toBe('3');expect(raw.type).toBe('profile-log-odds');expect(raw.strand).toBe('+');expect(raw.score).toBeCloseTo(2*Math.log2(.925/.25),10);expect(raw.pValue).toBeCloseTo(.0625,10);expect(raw.adjustedPValue).toBe(1);expect(raw.strandScores).toHaveLength(1);expect(raw.strandScores[0].score).toBe(raw.score);
  await evidence.locator('summary').click();await expect(evidence.locator('pre')).toHaveCount(0);await evidence.locator('summary').click();await expect.poll(async()=>JSON.parse(await evidence.locator('pre').textContent())).toEqual(raw);
  expect(work.state.sequence).toBe(sequence);expect(work.events.filter(event=>['edit','analysis','research','annotation'].includes(event.type))).toEqual([]);expect(scientificRequests).toEqual([]);expect(errors).toEqual([]);
});

for(const layout of ['Studio','Immersive'])test(`${layout}: JASPAR profile removal and re-enable restore exact model scope and scientific output`,async({page})=>{
  // Real worker and pinned profiles; only workspace transport is the shared fixture.
  const sequence='CCACGTGC'+'C'.repeat(52),profileIds=JASPAR_PRESET.map(model=>model.id).sort();
  await page.addInitScript(profileIds=>{
    localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:true,collection:'jaspar-core-vertebrates-2026',profileIds,orfs:false,guides:false,primers:false}));
    window.profileObservations=[];const Original=Worker;
    window.Worker=class extends Original{constructor(...args){super(...args);this.addEventListener('message',({data})=>{const result=data.result;if(!result?.motifs)return;window.profileObservations.push({owner:result.owner,source:result.source,ids:result.motifs.collection.motifs.map(model=>model.id).sort(),coverage:result.motifs.coverage,hits:result.motifs.hits,comparison:result.motifs.comparison});if(window.profileObservations.length>40)window.profileObservations.shift();});}};
  },profileIds);
  const {work,errors,scientificRequests}=await fixture(page,{sequence});
  const scientificPosts=[];page.on('request',request=>{if(request.method()==='POST'&&!new URL(request.url()).pathname.endsWith('/events'))scientificPosts.push(new URL(request.url()).pathname);});
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();await openAutomatic(page);
  const context=panel(page),profiles=context.locator('details').filter({has:page.locator('summary').filter({hasText:/^Choose regulatory profiles/})});
  await profiles.locator('summary').click();await profiles.getByRole('textbox',{name:'Find JASPAR profiles'}).fill('MA0147.4');
  const myc=profiles.getByRole('checkbox',{name:/MA0147\.4/});await expect(myc).toBeChecked();
  async function scope(ids){
    const windows=JASPAR_PRESET.filter(model=>ids.includes(model.id)).reduce((sum,model)=>sum+sequence.length-model.width+1,0);
    await expect.poll(()=>page.evaluate(({sequence,ids,windows})=>{const detail={expectedSequence:sequence,requestedAt:performance.now()};window.dispatchEvent(new CustomEvent('biolens:local-analysis-snapshot',{detail}));const s=detail.snapshot;return s?.status==='ready'&&s.sequenceMatchesExpected&&s.owner==='automatic-document'&&s.domain==='project'&&s.revision==='seed'&&s.motifs?.status==='ready'&&s.motifs.complete&&s.motifs.windows===windows&&s.motifs.evaluated===windows&&s.motifs.skipped===0&&JSON.stringify([...s.motifs.profileIds].sort())===JSON.stringify(ids);},{sequence,ids,windows})).toBe(true);
    await expect(context).toContainText(`${ids.length} selected models evaluated`);
    const result=await page.evaluate(ids=>window.profileObservations.findLast(result=>JSON.stringify(result.ids)===JSON.stringify(ids)),ids);
    expect(result).toBeTruthy();expect(result.source.sequence).toBe(sequence);expect(result.coverage.windows).toBe(windows);return result;
  }
  const original=await scope(profileIds);expect(original.hits.some(hit=>hit.name==='MA0147.4'&&hit.start===0)).toBe(true);
  await myc.uncheck();const reduced=await scope(profileIds.filter(id=>id!=='MA0147.4'));
  expect(reduced.hits.some(hit=>hit.name==='MA0147.4')).toBe(false);
  expect(reduced.hits).toEqual(original.hits.filter(hit=>hit.name!=='MA0147.4'));
  await myc.check();const restored=await scope(profileIds);
  expect(restored.hits).toEqual(original.hits);expect(restored.comparison).toEqual(original.comparison);
  expect(work.state.sequence).toBe(sequence);expect(work.events.filter(event=>['edit','load','analysis'].includes(event.type))).toEqual([]);
  expect(scientificPosts).toEqual([]);expect(scientificRequests).toEqual([]);expect(errors).toEqual([]);
});

for(const layout of ['Studio','Immersive'])test(`${layout}: one paused motif layer runs only on explicit request and never replays after reload`,async({page})=>{
  const {work,errors,scientificRequests}=await fixture(page);
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();
  const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
  if(!await editor.isVisible())await page.getByRole('button',{name:'Toggle sequence dock'}).click();
  await openAutomatic(page);
  const context=panel(page);
  await expect(context.getByText(/Motifs · 1 sites/)).toBeVisible();
  const refreshSummary=context.locator('summary').filter({hasText:'Individual analysis refresh controls'});
  const refreshDetails=refreshSummary.locator('..');
  if(!await refreshDetails.evaluate(node=>node.open))await refreshSummary.click();
  await expect(refreshDetails).toHaveJSProperty('open',true);
  const motifs=context.getByRole('group',{name:'motifs',exact:true});
  await motifs.getByRole('button',{name:'Pause motifs',exact:true}).click();
  await editor.fill('GACTTC'+'C'.repeat(54));
  await expect.poll(()=>work.state.sequence.slice(0,6)).toBe('GACTTC');
  await expect(motifs.getByRole('status')).toHaveText('paused-stale');
  await expect(page.locator('.scene')).not.toContainText('Automatic motifs · predictions');
  await expect(context.locator('summary').filter({hasText:'Paused result snapshots (not active overlays)'})).toBeVisible();
  await motifs.getByRole('button',{name:'Run motifs now',exact:true}).click();
  await expect(motifs.getByRole('status')).toHaveText('ready');
  await expect(context.getByText(/Motifs · 0 sites/)).toBeVisible();
  await expect(motifs.getByRole('button',{name:'Resume motifs',exact:true})).toBeVisible();
  await editor.fill('GAATTC'+'C'.repeat(54));
  await expect(motifs.getByRole('status')).toHaveText('paused-stale');
  await expect(page.locator('.scene')).not.toContainText('Automatic motifs · predictions');
  await page.reload();await openAutomatic(page);
  if(!await refreshDetails.evaluate(node=>node.open))await refreshSummary.click();
  await expect(refreshDetails).toHaveJSProperty('open',true);
  await expect(motifs.getByRole('button',{name:'Resume motifs',exact:true})).toBeVisible();
  await expect(motifs.getByRole('status')).toHaveText('paused-stale');
  await expect(context.getByText(/Motifs · 1 sites/)).toHaveCount(0);
  await expect(page.locator('.scene')).not.toContainText('Automatic motifs · predictions');
  expect(scientificRequests).toEqual([]);expect(errors).toEqual([]);
});

test('automatic motif scan breaks and restores after native edits, survives layouts, submits no scientific jobs',async({page})=>{
  const {work,errors,scientificRequests}=await fixture(page);
  await openAutomatic(page);
  await expect(panel(page).getByText(/Motifs · 1 sites/)).toBeVisible();
  const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
  await editor.fill('GACTTC'+'C'.repeat(54));
  await expect.poll(()=>work.state.sequence.slice(0,6)).toBe('GACTTC');
  await expect(panel(page).getByText(/Motifs · 0 sites/)).toBeVisible();
  await expect(panel(page).getByText(/1 lost/)).toBeVisible();
  await editor.fill('GAATTC'+'C'.repeat(54));
  await expect(panel(page).getByText(/Motifs · 1 sites/)).toBeVisible();
  const events=work.events.filter(event=>event.type==='edit').length;
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:'Immersive',exact:true}).click();
  await expect(panel(page).getByText(/Motifs · 1 sites/)).toBeVisible();
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:'Studio',exact:true}).click();
  expect(work.events.filter(event=>event.type==='edit')).toHaveLength(events);
  await panel(page).getByRole('combobox',{name:/Motif collection/}).selectOption('');
  await expect(panel(page).getByText(/Motifs · 1 sites/)).toHaveCount(0);
  await expect(page.locator('.scene')).not.toContainText('Automatic motifs · predictions');
  expect(scientificRequests).toEqual([]);expect(errors).toEqual([]);
});

test('local draft motif consequences appear while durable edit acknowledgment is blocked',async({page})=>{
  const {work,errors,release}=await fixture(page,{delayEdit:true});
  try {
    await openAutomatic(page);await expect(panel(page).getByText(/Motifs · 1 sites/)).toBeVisible();
    await page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true}).fill('GACTTC'+'C'.repeat(54));
    await expect(panel(page).getByText(/Intended local draft/)).toBeVisible();
    await expect(panel(page).getByText(/Motifs · 0 sites/)).toBeVisible();
    expect(work.state.sequence.slice(0,6)).toBe('GAATTC');
  } finally {release();}
  await expect.poll(()=>work.state.sequence.slice(0,6)).toBe('GACTTC');expect(errors).toEqual([]);
});

for(const layout of ['Studio','Immersive'])test(`${layout}: configurable guides and genetic-code/circular ORFs refresh without scientific submission`,async({page})=>{
  const {work,errors,scientificRequests}=await fixture(page);
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();
  const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
  if(!await editor.isVisible())await page.getByRole('button',{name:'Toggle sequence dock'}).click();
  await editor.fill('A'.repeat(20)+'AGG');
  await expect.poll(()=>work.state.sequence).toBe('A'.repeat(20)+'AGG');
  await openAutomatic(page);
  const context=panel(page);
  await context.getByRole('checkbox',{name:'Local guide candidates',exact:true}).check();
  await expect(context.getByText(/Guide candidates · 1/)).toBeVisible();
  await context.getByLabel('PAM pattern',{exact:true}).fill('TTTV');
  await expect(context.getByText(/Guide candidates · 0/)).toBeVisible();
  await context.getByRole('combobox',{name:/Nuclease preset/}).selectOption('lbcas12a');
  await editor.fill('TTTA'+'C'.repeat(20));
  await expect(context.getByText(/Guide candidates · 1/)).toBeVisible();
  await context.getByRole('checkbox',{name:'Local guide candidates',exact:true}).uncheck();
  await editor.fill('ATGTGATAA');
  await context.getByRole('checkbox',{name:'ORF candidates',exact:true}).check();
  await context.getByLabel('Minimum ORF bases',{exact:true}).fill('3');
  await context.getByRole('combobox',{name:/Strands/}).selectOption('+');
  await context.getByRole('combobox',{name:/Reading frames/}).selectOption('1');
  const orfs=context.locator('details').filter({has:page.locator('summary').filter({hasText:/^ORF candidates/})});
  await orfs.locator('summary').click();
  await expect(orfs.getByRole('button',{name:/orf:\+:0: \[0, 6\)/})).toBeVisible();
  await context.getByRole('combobox',{name:/Genetic code/}).selectOption('2');
  await expect(orfs.getByRole('button',{name:/orf:\+:0: \[0, 9\)/})).toBeVisible();
  await editor.fill('TAACCCATG');
  await context.getByRole('checkbox',{name:/Interpret supplied template as circular/}).check();
  await expect(orfs.getByRole('button',{name:/wraps origin: \[6, 9\) \+ \[0, 3\)/})).toBeVisible();
  const otherLayout=layout==='Studio'?'Immersive':'Studio';
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:otherLayout,exact:true}).click();
  await expect(orfs).not.toHaveAttribute('open','');
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();
  await expect(orfs).toHaveAttribute('open','');
  await expect(orfs.getByRole('button',{name:/wraps origin: \[6, 9\) \+ \[0, 3\)/})).toBeVisible();
  expect(scientificRequests).toEqual([]);expect(errors).toEqual([]);
});
