import {test,expect} from '@playwright/test';

const sequence='AAA';
const valid=()=>({id:'numeric-compatible',version:2026,taxon:9606,label:'Compatible numeric metadata',source:'Synthetic UI validation fixture',motifs:[{id:'P1',version:3,name:'Synthetic A profile',sourceUrl:'https://example.invalid/P1',pfm:{A:[9],C:[0],G:[0],T:[0]},threshold:1}]});
const invalidCases=[
  ['collection version',value=>{value.version={};},/scalar version and taxon/],
  ['collection taxon',value=>{value.taxon=[];},/scalar version and taxon/],
  ['collection label',value=>{value.label={};},/Collection label must be a nonempty string/],
  ['collection source',value=>{value.source='  ';},/Collection source must be a nonempty string/],
  ['profile version',value=>{value.motifs[0].version={};},/scalar version/],
  ['profile identifier',value=>{value.motifs[0].id=['P1'];},/string identifier/],
  ['profile name',value=>{value.motifs[0].name={};},/Profile name must be a nonempty string/],
  ['profile source',value=>{value.motifs[0].sourceUrl=[];},/Profile source URL must be a nonempty string/],
  ['duplicate profile identifiers',value=>{value.motifs.push({...value.motifs[0],version:4});},/identifiers must be distinct/],
  ['null PFM count',value=>{value.motifs[0].pfm.C[0]=null;},/Invalid PFM counts/],
  ['boolean PFM count',value=>{value.motifs[0].pfm.C[0]=true;},/Invalid PFM counts/],
  ['blank PFM count',value=>{value.motifs[0].pfm.C[0]=' ';},/Invalid PFM counts/],
  ['structured PFM count',value=>{value.motifs[0].pfm.C[0]=[];},/Invalid PFM counts/],
];

for(const layout of ['Studio','Immersive'])test(`${layout}: malformed motif metadata is rejected before scanning and a compatible numeric import restores usable results`,async({page})=>{
  const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();
  let work=await(await page.request.post('/api/workspaces',{data:{name:`${layout} motif import validation`}})).json();
  const loaded=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'metadata-fixture',start:0,sequence,source:'SIMULATED',tracks:[]}}});expect(loaded.ok(),await loaded.text()).toBeTruthy();work=(await loaded.json()).workspace;
  await page.addInitScript(({userId,id,layout})=>{
    localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:v2:${encodeURIComponent(userId)}:${encodeURIComponent(id)}`,JSON.stringify({schema:'biolens-workspace-layout/2',actorId:userId,workspaceId:id,legacyChoice:'kept',layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:true,collection:'restriction-v1',orfs:false,guides:false,primers:false}));
    window.motifImportRequests=[];const Original=Worker;window.Worker=class extends Original{postMessage(data,...args){if(data?.input?.settings)window.motifImportRequests.push({collection:data.input.settings.collection,importedId:data.input.settings.importedCollection?.id});return super.postMessage(data,...args);}};
  },{userId:user.id,id:work.id,layout});
  const errors=[],scientific=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/\/optimize\/|\/research\/|\/train$|\/generate$|\/alphafold\/(jobs|similarity)$/.test(new URL(request.url()).pathname))scientific.push(request.url());});
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await page.locator('.studio-menu > summary').filter({hasText:/^Tools$/}).click();await page.getByRole('button',{name:'Automatic local context',exact:true}).click();
  const context=page.getByRole('region',{name:'Automatic local analysis',exact:true}),choice=context.getByRole('combobox',{name:'Motif collection',exact:true});await expect(context.getByText(/Motifs · 0 sites/)).toBeVisible();await expect(choice).toHaveValue('restriction-v1');
  await context.locator('summary').filter({hasText:'Import versioned profile collection'}).click();const upload=context.getByLabel('Profile collection file'),before=await page.evaluate(()=>window.motifImportRequests.length);
  for(const [label,alter,error] of invalidCases){
    const input=valid();input.id='rejected-'+label.replaceAll(' ','-');alter(input);await upload.setInputFiles({name:'malformed.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(input))});
    await expect(context.getByRole('alert')).toContainText(error);await expect(choice).toHaveValue('restriction-v1');await expect(context.getByText(/Motifs · 0 sites/)).toBeVisible();
    expect(await page.evaluate(()=>window.motifImportRequests.length)).toBe(before);expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('biolens:automatic-local:v1')).collection)).toBe('restriction-v1');expect(errors).toEqual([]);
  }
  await upload.setInputFiles({name:'compatible.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(valid()))});await expect(context.getByRole('alert')).toHaveCount(0);await expect(choice).toHaveValue('numeric-compatible');await expect(context.getByText(/Motifs · 3 sites/)).toBeVisible();
  const provenance=context.getByRole('region',{name:'Active motif collection provenance',exact:true});await expect(provenance).toContainText('version 2026 · taxon 9606');await expect(provenance).toContainText('Synthetic UI validation fixture');
  const groups=context.getByRole('region',{name:'Grouped motif predictions',exact:true});await expect(groups.getByRole('button',{name:/^P1: /})).toHaveCount(3);await expect(groups.getByRole('button',{name:/^P1: Working project .* base 1 /})).toContainText('profile version 3');
  const row=groups.locator('li').first(),nativeCoordinates=row.locator(':scope > details.analysis-native-coordinates');await nativeCoordinates.locator('summary').click();await expect(nativeCoordinates).toContainText('Sequence-local zero-based, end-exclusive [0, 1); original source offset 0.');const evidence=row.locator(':scope > details').filter({has:page.locator('summary').filter({hasText:/^Original prediction scores and provenance$/})});await expect(evidence.locator('pre')).toHaveCount(0);await evidence.locator('summary').click();const raw=JSON.parse(await evidence.locator('pre').textContent());expect(raw.profileVersion).toBe('3');expect(raw.source).toBe('https://example.invalid/P1');expect(raw.type).toBe('profile-log-odds');
  const requests=await page.evaluate(()=>window.motifImportRequests);expect(requests.some(request=>request.importedId==='numeric-compatible')).toBeTruthy();expect(requests.some(request=>request.importedId?.startsWith('rejected-'))).toBeFalsy();
  const final=await(await page.request.get(`/api/workspaces/${work.id}`)).json();expect(final.state.sequence).toBe(sequence);expect(final.state.reference).toBe(sequence);expect(final.events.filter(event=>['edit','annotation','analysis','research'].includes(event.type))).toEqual([]);expect(scientific).toEqual([]);expect(errors).toEqual([]);
});
