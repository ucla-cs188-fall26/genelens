import {test,expect} from '@playwright/test';
import {examples} from '../shared/examples.js';
import {researchExamples} from '../shared/research-examples.js';

// Real guest, workspace, persistence and UI. No scientific adapter is invoked.
for(const layout of ['Studio','Immersive'])for(const family of ['optimization','research'])test(`${layout}: ${family} raw drafts survive tool switches, same-tool clicks and reload`,async({page})=>{
  const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();
  let work=await(await page.request.post('/api/workspaces',{data:{name:`${layout} ${family} draft fixture`}})).json();
  const loaded=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'draft-fixture',start:0,sequence:'ATGGCTTAA',source:'SIMULATED',tracks:[]}}});
  expect(loaded.ok()).toBeTruthy();work=(await loaded.json()).workspace;
  await page.addInitScript(({userId,id,layout})=>{
    localStorage.setItem('biolens:hints-dismissed','1');
    localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:id}));
    localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));
  },{userId:user.id,id:work.id,layout});
  const errors=[],scientific=[],mutations=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{
    if(request.method()!=='POST')return;
    const path=new URL(request.url()).pathname;
    if(/\/optimize\/|\/research\/(rare|tissue|nanopore)$|\/train$|\/generate$|\/alphafold\/(jobs|similarity)$/.test(path))scientific.push(path);
    if(path===`/api/workspaces/${work.id}/events`)mutations.push(request.postDataJSON());
  });
  const optimization=family==='optimization',panelName=optimization?'Optimization studio':'Research prototypes';
  const first=optimization?'Motif detection':'Rare-disease reanalysis',second=optimization?'Codon optimization':'Tissue & depth design';
  const id=optimization?'#solver-input':'#research-input';
  const editor=page.locator(id),panel=page.locator('section.optimization').filter({has:editor});
  const firstRaw=optimization?' {\n  "sequence" : "CCCCAAAAGGGG",\n  "pattern" : "CCAA", "maxMismatches": 1\n}\n':' {\n "policy" : "greedy",\n "config" : { "months" : 7 }, "note" : "manual rare draft"\n}\n';
  const secondRaw=optimization?' { "protein" : "MAGA", "geneticCode" : 1, "note" : "codon draft" }\n':' { "note" : "manual tissue draft", "config" : { "budget" : 321 } }\n';
  async function open(){await page.getByRole('button',{name:panelName,exact:true}).click();await expect(editor).toBeVisible();}
  async function choose(name){await panel.locator('.tool-strip').getByRole('button',{name,exact:true}).click();}
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout.toLowerCase());
  await open();await choose(first);await editor.fill(firstRaw);
  if(optimization)await expect(panel.getByText(/^Field ownership:/)).toContainText('user-supplied');
  await choose(first);await expect(editor).toHaveValue(firstRaw);
  await choose(second);await editor.fill(secondRaw);await choose(first);await expect(editor).toHaveValue(firstRaw);
  await choose(second);await expect(editor).toHaveValue(secondRaw);await choose(first);
  // An incomplete draft must remain raw text too, not be reset by JSON parsing.
  const unfinished=firstRaw+'  { unfinished';await editor.fill(unfinished);await choose(second);await choose(first);await expect(editor).toHaveValue(unfinished);
  for(const text of ['null','[]','"unfinished object"']){await editor.fill(text);await choose(second);await choose(first);await expect(editor).toHaveValue(text);}
  await editor.fill(firstRaw);
  await page.keyboard.press('Escape');await open();await choose(first);await expect(editor).toHaveValue(firstRaw);
  await page.reload();await open();await choose(first);await expect(editor).toHaveValue(firstRaw);
  if(optimization)await expect(panel.getByText(/^Field ownership:/)).toContainText('user-supplied');
  await choose(second);await expect(editor).toHaveValue(secondRaw);await choose(first);
  if(optimization){
    const beforeExample=await editor.inputValue();
    await panel.getByRole('button',{name:'Replace with example',exact:true}).click();
    const review=panel.getByRole('region',{name:'Example replacement review',exact:true});
    await expect(review).toBeVisible();await expect(editor).toHaveValue(beforeExample);
    await review.getByRole('button',{name:'Confirm replacement',exact:true}).click();
  }else await panel.getByRole('button',{name:'Reset example',exact:true}).click();
  await expect.poll(async()=>JSON.parse(await editor.inputValue())).toEqual(optimization?examples.motif:researchExamples.rare);
  await choose(second);await expect(editor).toHaveValue(secondRaw);
  const current=await(await page.request.get(`/api/workspaces/${work.id}`)).json();
  expect(current.state.sequence).toBe(work.state.sequence);
  expect(current.events.filter(event=>['edit','batch'].includes(event.type))).toEqual([]);
  expect(mutations.filter(event=>['edit','batch','analysis','research'].includes(event.type))).toEqual([]);
  expect(scientific).toEqual([]);expect(errors).toEqual([]);
});
