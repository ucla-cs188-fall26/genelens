import {test,expect} from '@playwright/test';
import {findVisibleSequenceContact,refreshVisibleSequenceContact,inspectSequencePoint,sequenceScreenPoint} from './helpers/visible-sequence-contact.js';

async function fixture(page,geneView=false){
  await page.request.post('/api/auth/guest',{data:{}});
  let work=await (await page.request.post('/api/workspaces',{data:{name:'Helix navigation acceptance'}})).json();
  const tracks=geneView?[{id:'fixture-genes',kind:'genes',features:[{name:'Test gene',start:5700,end:6400,strand:'+',exons:[{start:5700,end:5900},{start:6100,end:6400}]}]}]:[];
  for(const [type,payload] of [['load',{genome:'custom',chrom:'helixTest',start:0,sequence:'ACGT'.repeat(3000),source:'SIMULATED',tracks}],['view',{center:6000,span:500,sceneLevel:'sequence',geneView,camera:null,dockOpen:false}]]){
    const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});
    expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;
  }
  await page.goto('/');
  await expect(geneView?page.getByRole('button',{name:/^Test gene/}).first():page.getByText(/500 bp window/).first()).toBeVisible();
  const box=await page.locator('.scene canvas').boundingBox();
  return {box,read:async()=> (await page.request.get(`/api/workspaces/${work.id}`)).json()};
}
test('ordinary helix clicks and highlight tool preserve scale; Ctrl-click explicitly zooms',async({page})=>{
  const f=await fixture(page),original=(await f.read()).state;
  const selected=await findVisibleSequenceContact(page,original),first=await refreshVisibleSequenceContact(page,original,selected);
  await page.mouse.click(first.point.x,first.point.y);
  await expect.poll(async()=> (await f.read()).state.selection?.kind).toBeTruthy();
  await expect.poll(async()=>{const selection=(await f.read()).state.selection;return [selection?.start,selection?.end];}).toEqual([selected.expectedOffset,selected.expectedOffset+1]);
  expect((await f.read()).state.view.span).toBe(500);
  expect((await f.read()).state.view.center).toBe(original.view.center);expect((await f.read()).state.sequence).toBe(original.sequence);expect((await f.read()).state.annotations).toHaveLength(0);
  await page.getByRole('button',{name:'Highlight interval',exact:true}).first().click();
  const canvas=page.locator('.scene canvas'),highlightCenter=await sequenceScreenPoint(canvas,await inspectSequencePoint(canvas,[0,0,0])),x=highlightCenter.x,y=highlightCenter.y;
  await page.mouse.move(x-80,y);await page.mouse.down();await page.mouse.move(x+80,y,{steps:10});await page.mouse.up();
  await expect.poll(async()=> (await f.read()).state.annotations.length).toBe(1);
  expect((await f.read()).state.view.span).toBe(500);
  const beforeCtrl=await refreshVisibleSequenceContact(page,(await f.read()).state,selected);
  await page.keyboard.down('Control');await page.mouse.click(beforeCtrl.point.x,beforeCtrl.point.y);await page.keyboard.up('Control');
  await expect.poll(async()=> (await f.read()).state.view.span).toBe(36);
});

test('gene-level drag highlights without changing scale or leaving gene view',async({page})=>{
  const f=await fixture(page,true),x=f.box.x+f.box.width/2,y=f.box.y+f.box.height/2;
  await page.getByRole('button',{name:'Highlight interval',exact:true}).first().click();
  await page.mouse.move(x-100,y);await page.mouse.down();await page.mouse.move(x+100,y,{steps:12});await page.mouse.up();
  await expect.poll(async()=> (await f.read()).state.annotations.length).toBe(1);
  const state=(await f.read()).state;
  expect(state.view.span).toBe(500);expect(state.view.geneView).toBe(true);
  expect(state.annotations[0].end-state.annotations[0].start).toBeGreaterThan(1);
});
test('held highlight supports wheel zoom and right-button panning before a single commit',async({page})=>{
  const f=await fixture(page),x=f.box.x+f.box.width/2,y=f.box.y+f.box.height/2;
  const preview=page.getByRole('region',{name:'Highlight status',exact:true});
  async function activePreview(anchor){
    await expect(preview).toBeVisible();await expect(preview.getByRole('status')).toHaveText('Highlighting — hold right button to pan; wheel to zoom. Not saved yet.');
    const coordinates=preview.getByText(/^custom · helixTest:[\d,]+–[\d,]+ · \d+ bp · Working construct$/);await expect(coordinates).toBeVisible();
    const match=(await coordinates.textContent()).match(/^custom · helixTest:([\d,]+)–([\d,]+) · (\d+) bp · Working construct$/);expect(match).toBeTruthy();const start=Number(match[1].replaceAll(',','')),end=Number(match[2].replaceAll(',','')),length=Number(match[3]);expect(start).toBeGreaterThanOrEqual(1);expect(end).toBeLessThanOrEqual(12000);expect(length).toBeGreaterThan(1);expect(end-start+1).toBe(length);if(anchor!==undefined)expect([start,end]).toContain(anchor);return {start,end,length};
  }
  await page.getByRole('button',{name:'Highlight interval',exact:true}).first().click();
  await page.mouse.move(x-160,y);await page.mouse.down();await page.mouse.move(x+160,y,{steps:12});
  const originalPreview=await activePreview();
  for(let i=0;i<3;i++){await page.mouse.wheel(0,500);await page.waitForTimeout(130);}
  await expect.poll(async()=> (await f.read()).state.view.span).toBeGreaterThan(1500);
  await activePreview(originalPreview.start);
  await page.mouse.down({button:'right'});
  await page.mouse.move(x-220,y,{steps:16});
  await page.mouse.up({button:'right'});
  await activePreview(originalPreview.start);
  await expect.poll(async()=> (await f.read()).state.view.center).toBeGreaterThan(6200);
  expect((await f.read()).state.annotations).toHaveLength(0);
  await page.mouse.move(x+240,y,{steps:16});await page.mouse.up();
  await expect.poll(async()=> (await f.read()).state.annotations.length).toBe(1);
  const annotation=(await f.read()).state.annotations[0];
  expect(annotation.end-annotation.start).toBeGreaterThan(500);
  expect(annotation.start).toBeGreaterThanOrEqual(0);
  expect(annotation.end).toBeLessThanOrEqual(12000);
  await page.mouse.move(x-40,y);await page.mouse.down();await page.mouse.move(x+40,y,{steps:6});
  await page.keyboard.press('Escape');await page.mouse.up();
  expect((await f.read()).state.annotations).toHaveLength(1);
});
