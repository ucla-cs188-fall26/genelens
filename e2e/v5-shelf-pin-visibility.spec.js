import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';
import {arrangementShelf,defaultShelfPins} from '../shared/arrangement-shelf.js';
import {fulfillEvidenceFixture} from './helpers/evidence-progress-fixture.js';

const menuRoutes={orbit:'view.tool.orbit',select:'view.tool.select',pin:'annotate.pin',highlight:'annotate.highlight',text:'annotate.text',draw:'annotate.draw',dock:'view.dock.toggle',collection:'view.collection',properties:'view.properties',history:'history.open',frame:'view.frame'};
for(const provenance of ['fresh','saved'])for(const layout of ['studio','immersive'])test(`${layout}: ${provenance} shelf choices retain exact Menu access and full Scene controls`,async({page},testInfo)=>{
 const user={id:`SIMULATED-shelf-${provenance}-${layout}`,name:'SIMULATED shelf owner',guest:false},initial=applyAction(initialState(),{id:'SIMULATED-seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-shelf',source:'SIMULATED',start:0,sequence:'ACGT'.repeat(24)}}),work={id:`SIMULATED-shelf-${provenance}-${layout}`,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},initial,state:structuredClone(initial),revision:0,events:[]},original=structuredClone(work),reads=[],writes=[],unknown=[],errors=[];let overflow=false;
 const keep=(rows,value)=>{if(rows.length>=128)overflow=true;else rows.push(value);};
 await page.addInitScript(({actor,id,layout,provenance})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));
  if(provenance==='saved')localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{panelWidths:{inspector:333,tools:777},dockOpen:false},immersive:{panelWidths:{inspector:344,tools:788},dockOpen:false}}}));
  else localStorage.removeItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{actor:user.id,id:work.id,layout,provenance});
 page.on('pageerror',error=>keep(errors,String(error.stack||error.message).slice(0,4000)));
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()!=='GET'){const body=request.postData()||'';if(Buffer.byteLength(body)>8192)overflow=true;keep(writes,{method:request.method(),path,body:body.slice(0,8192)});return route.fulfill({status:400,json:{error:'Shelf fixture admits no network writes.'}});}
  keep(reads,path);let value;
  if(path==='/api/auth/me')value={user};else if(path==='/api/workspaces')value=[work];else if(path===`/api/workspaces/${work.id}`)value=work;
  else if(path==='/api/organisms'||path.endsWith('/chromosomes')||path.endsWith('/models')||path.includes('/alphafold/'))value=[];
  else if(path.endsWith('/computation-policies'))value={policies:[],runs:[]};
  else{keep(unknown,path);return route.fulfill({status:404,json:{error:'Undeclared shelf fixture read'}});}
  return fulfillEvidenceFixture(route,value);
 });
 const search=page.getByRole('combobox',{name:'Search genome',exact:true}),palette=page.getByRole('dialog',{name:'Command palette',exact:true});
 const preferences=()=>page.evaluate(({actor,id})=>JSON.parse(localStorage.getItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id))),{actor:user.id,id:work.id});
 async function openPalette(){await search.focus();await page.keyboard.press('Control+k');await expect(palette).toBeVisible();}
 async function command(label){await openPalette();await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill(label);await palette.getByRole('button',{name:label,exact:true}).click();await expect(palette).toHaveCount(0);}
 async function menuAvailability(){
  await openPalette();
  for(const row of arrangementShelf){await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill(row.label);const action=palette.locator(`[data-command-id="${menuRoutes[row.id]}"]`);await expect(action).toHaveCount(1);await expect(action).toHaveAttribute('aria-disabled','false');}
  await page.keyboard.press('Escape');await expect(palette).toHaveCount(0);
 }
 const persistentShelf=page.locator('.browser-card > .studio-toolrail, .browser-card > .optional-tool-shelf .studio-toolrail');
 async function assertShelf(ids){await expect(persistentShelf.getByRole('button')).toHaveCount(ids.length);const labels=await persistentShelf.getByRole('button').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label')));expect(labels).toEqual(arrangementShelf.filter(row=>ids.includes(row.id)).map(row=>row.label));}
 const other=layout==='studio'?'immersive':'studio',initialPins=name=>provenance==='saved'&&name==='studio'?arrangementShelf.map(row=>row.id):defaultShelfPins(name);
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',provenance==='saved'?layout:'studio');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  for(const name of ['studio','immersive'])expect((await preferences()).arrangements[name].shelfPins).toEqual(initialPins(name));
  if(provenance==='fresh'&&layout==='immersive'){await command('Switch to Immersive');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);}
  await assertShelf(initialPins(layout));await testInfo.attach('shelf-initial',{body:await page.screenshot({path:testInfo.outputPath('shelf-initial.png')}),contentType:'image/png'});
  const otherBefore=structuredClone((await preferences()).arrangements[other]);
  await menuAvailability();
  const pinLabel='Keep Free-form annotation in tool shelf';await command(pinLabel);
  const dialog=page.getByRole('dialog',{name:`Arrange ${layout} layout`,exact:true}),details=dialog.locator('details').filter({has:page.getByText('Customize tool shelf',{exact:true})}),pin=dialog.locator('[data-settings-control="settings.layout.shelf.draw.pinned"]'),wasPinned=initialPins(layout).includes('draw');
  await expect(details).toHaveAttribute('open','');await expect(pin).toBeFocused();await expect(pin).toHaveAccessibleName(pinLabel);expect(await pin.isChecked()).toBe(wasPinned);expect((await preferences()).arrangements[layout].shelfPins).toEqual(initialPins(layout));
  await pin.setChecked(!wasPinned);const changed=arrangementShelf.filter(row=>row.id==='draw'?!wasPinned:initialPins(layout).includes(row.id)).map(row=>row.id);
  await expect.poll(async()=>(await preferences()).arrangements[layout].shelfPins).toEqual(changed);
  await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();await expect(dialog).toHaveCount(0);await expect(search).toBeFocused();await assertShelf(changed);
  await command(`Switch to ${other==='studio'?'Studio':'Immersive'}`);await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',other);await assertShelf(initialPins(other));expect((await preferences()).arrangements[other]).toEqual(expect.objectContaining({shelfPins:otherBefore.shelfPins,panelWidths:otherBefore.panelWidths}));
  await command(`Switch to ${layout==='studio'?'Studio':'Immersive'}`);await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);await command(pinLabel);await expect(pin).toBeFocused();expect(await pin.isChecked()).toBe(!wasPinned);
  await dialog.getByRole('button',{name:"Reset this layout's arrangement",exact:true}).click();await expect.poll(async()=>(await preferences()).arrangements[layout].shelfPins).toEqual(defaultShelfPins(layout));expect((await preferences()).arrangements[other].shelfPins).toEqual(otherBefore.shelfPins);
  for(const id of defaultShelfPins(layout)){await dialog.locator(`[data-settings-control="settings.layout.shelf.${id}.pinned"]`).uncheck();await expect.poll(async()=>(await preferences()).arrangements[layout].shelfPins.includes(id)).toBe(false);}
  await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();await expect(dialog).toHaveCount(0);await assertShelf([]);await menuAvailability();
  await command('Scene controls');const scene=page.getByRole('dialog',{name:'Scene controls',exact:true}),fullShelf=scene.getByRole('toolbar',{name:'Viewport tools',exact:true});await expect(fullShelf.getByRole('button')).toHaveCount(11);
  for(const row of arrangementShelf)await expect(fullShelf.getByRole('button',{name:row.label,exact:true})).toBeVisible();
  await testInfo.attach('shelf-full-scene-controls',{body:await page.screenshot({path:testInfo.outputPath('shelf-full-scene-controls.png')}),contentType:'image/png'});
  expect(work).toEqual(original);expect(writes).toEqual([]);expect(unknown).toEqual([]);expect(errors).toEqual([]);expect(overflow).toBe(false);
 }finally{await testInfo.attach('bounded-shelf-diagnostics',{body:JSON.stringify({provenance,layout,reads,writes,unknown,errors,overflow}),contentType:'application/json'});}
});
