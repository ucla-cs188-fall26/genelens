import {test,expect} from '@playwright/test';

const original='ACGT'.repeat(24);
async function setup(page,{card=false}={}){
  const {user}=await (await page.request.post('/api/auth/guest',{data:{}})).json();
  let work=await (await page.request.post('/api/workspaces',{data:{name:'Compound layout acceptance'}})).json();
  const read=async()=> (await page.request.get(`/api/workspaces/${work.id}`)).json();
  async function send(type,payload){const current=await read(),response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:current.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;}
  const tracks=card?[{id:'explicit-signal',kind:'signal',type:'bigWig',label:'Synthetic measured-scale fixture',source:'User import',sample:'Explicit synthetic sample',units:'counts per million',scaleLock:[-2,5],features:[{id:'record',name:'Pinned fixture observation',start:35,end:60,value:-1}]}]:[];
  await send('load',{genome:'custom',chrom:'compound-layout',start:0,sequence:original,source:'SIMULATED',tracks});
  await send('view',{center:48,span:72,sceneLevel:'sequence',dockOpen:true,camera:null});
  const pinned=card?[{key:'prepared-comparison',record:{...tracks[0].features[0],kind:'Signal',track:tracks[0].id,genome:'custom',chrom:'compound-layout'},position:[0,-2,0],anchorCoordinate:48,assembly:'custom',chrom:'compound-layout'}]:[];
  await page.addInitScript(({id,pinned})=>{localStorage.setItem('biolens:hints-dismissed','1');const key='biolens:layout:'+id;if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({layout:'studio',arrangements:{studio:{dockOpen:true,pinnedCards:pinned},immersive:{dockOpen:true,pinnedCards:pinned}}}));},{id:user.id,pinned});
  const errors=[],scientific=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/\/api\/(?:optimize\/|workspaces\/[^/]+\/(?:research\/|train$|generate$|alphafold\/(?:jobs|similarity)$))/.test(new URL(request.url()).pathname))scientific.push(request.url());});
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  return {user,id:work.id,read,errors,scientific};
}
async function switchLayout(page,name){await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name,exact:true}).click();await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',name.toLowerCase());}
async function dnaEditor(page){const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});if(!await editor.isVisible())await page.getByRole('button',{name:'Toggle sequence dock',exact:true}).click();await expect(editor).toBeVisible();return editor;}
async function undo(page,redo=false){await page.locator('.studio-menu > summary').filter({hasText:/^Edit$/}).click();await page.getByRole('button',{name:redo?/^Redo my change/:/^Undo my last change/}).click();}

test('AC29 Studio edit and exact note plus Immersive edit share one history; switching consumes no undo step',async({page})=>{
  const fixture=await setup(page);await switchLayout(page,'Studio');const baseline=(await fixture.read()).events.length;
  const first='T'+original.slice(1),second=first.slice(0,-1)+'A';
  await (await dnaEditor(page)).fill(first);await expect.poll(async()=>(await fixture.read()).state.sequence).toBe(first);
  await page.getByRole('button',{name:'Pin between bases',exact:true}).first().click();
  const tools=page.getByRole('region',{name:'Exact genomic tools'});await tools.getByLabel('Pin boundary',{exact:true}).fill('8');await tools.getByLabel('Genomic annotation text',{exact:true}).fill('One cross-layout note');await tools.getByRole('button',{name:'Place pin',exact:true}).click();
  await expect.poll(async()=>(await fixture.read()).state.annotations.filter(note=>note.label==='One cross-layout note').length).toBe(1);
  const annotated=await fixture.read(),note=annotated.state.annotations.find(note=>note.label==='One cross-layout note'),beforeSwitch=annotated.events.length;
  await switchLayout(page,'Immersive');expect((await fixture.read()).events.length).toBe(beforeSwitch);
  await (await dnaEditor(page)).fill(second);await expect.poll(async()=>(await fixture.read()).state.sequence).toBe(second);
  const afterSecond=await fixture.read();await switchLayout(page,'Studio');const returned=await fixture.read();
  expect(returned.id).toBe(fixture.id);expect(returned.events.length).toBe(afterSecond.events.length);expect(returned.state.annotations.find(item=>item.id===note.id)).toMatchObject({label:'One cross-layout note',start:8,end:8});
  expect(returned.events.slice(baseline).filter(event=>['edit','annotation'].includes(event.type)).map(event=>event.type)).toEqual(['edit','annotation','edit']);
  await undo(page);await expect.poll(async()=>(await fixture.read()).state.sequence).toBe(first);expect((await fixture.read()).state.annotations.some(item=>item.id===note.id)).toBe(true);
  await undo(page,true);await expect.poll(async()=>(await fixture.read()).state.sequence).toBe(second);
  expect(fixture.scientific).toEqual([]);expect(fixture.errors).toEqual([]);
});

test('AC36 real card dragging and panel widths return independently while scientific state and manual parameters stay shared',async({page})=>{
  const fixture=await setup(page,{card:true}),initial=await fixture.read(),storageKey='biolens:layout:'+fixture.user.id;
  const preferences=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),storageKey);
  // A previously pinned comparison is fixture setup, not a claim to test pin picking.
  // Its actual card is moved with trusted pointer input in each layout below.
  const card=page.getByRole('article',{name:'Pinned comparison details',exact:true});await expect(card).toContainText('Pinned fixture observation');
  async function arrange(width){await page.locator('.studio-menu > summary').filter({hasText:/^View$/}).click();await page.getByRole('button',{name:'Arrange this layout',exact:true}).click();const dialog=page.getByRole('dialog',{name:/^Arrange .* layout$/});await dialog.getByRole('spinbutton',{name:/Properties width/}).fill(String(width));await dialog.getByRole('button',{name:/Close/}).click();}
  async function moveCard(dx,dy){const handle=card.getByRole('button',{name:'Move feature card',exact:true}),box=await handle.boundingBox();expect(box).toBeTruthy();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2+dx,box.y+box.height/2+dy,{steps:8});await page.mouse.up();await expect(card.getByRole('button',{name:'Automatic placement',exact:true})).toBeVisible();}
  await arrange(410);await moveCard(100,70);const studio=structuredClone((await preferences()).arrangements.studio);expect(Object.keys(studio.cardPositions)).toHaveLength(1);
  await page.getByRole('button',{name:'Optimization studio',exact:true}).click();await page.getByRole('button',{name:'Motif detection',exact:true}).click();const input={sequence:original,pattern:'TTAA'},editor=page.locator('#solver-input');await editor.fill(JSON.stringify(input));await page.getByRole('button',{name:'Close tool panel',exact:true}).click();
  await switchLayout(page,'Immersive');await expect(card).toBeVisible();await expect(card.getByRole('button',{name:'Automatic placement',exact:true})).toHaveCount(0);await arrange(330);await moveCard(-120,-60);const immersive=structuredClone((await preferences()).arrangements.immersive);expect(Object.keys(immersive.cardPositions)).toHaveLength(1);expect(immersive.cardPositions).not.toEqual(studio.cardPositions);
  await switchLayout(page,'Studio');expect((await preferences()).arrangements.studio.cardPositions).toEqual(studio.cardPositions);await expect.poll(()=>page.locator('[data-layout]').evaluate(node=>node.style.getPropertyValue('--inspector-width'))).toBe('410px');await expect(card.getByRole('button',{name:'Automatic placement',exact:true})).toBeVisible();
  await switchLayout(page,'Immersive');await page.reload();await expect(card).toBeVisible();expect((await preferences()).arrangements.immersive.cardPositions).toEqual(immersive.cardPositions);await expect.poll(()=>page.locator('[data-layout]').evaluate(node=>node.style.getPropertyValue('--inspector-width'))).toBe('330px');
  await page.getByRole('button',{name:'Optimization studio',exact:true}).click();await expect.poll(async()=>JSON.parse(await editor.inputValue())).toEqual(input);
  const final=await fixture.read();expect(final.id).toBe(fixture.id);expect(final.state.sequence).toBe(initial.state.sequence);expect(final.state.tracks).toEqual(initial.state.tracks);expect(final.state.source).toEqual(initial.state.source);expect(final.state.tracks[0].sample).toBe('Explicit synthetic sample');expect(final.state.tracks[0].scaleLock).toEqual([-2,5]);expect(final.events.filter(event=>['edit','annotation','analysis','track'].includes(event.type))).toEqual(initial.events.filter(event=>['edit','annotation','analysis','track'].includes(event.type)));expect(fixture.scientific).toEqual([]);expect(fixture.errors).toEqual([]);
});
