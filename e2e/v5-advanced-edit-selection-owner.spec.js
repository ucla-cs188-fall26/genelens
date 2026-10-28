import {test,expect} from '@playwright/test';
import {openExactPrecision} from './helpers/exact-precision.js';

async function json(response){expect(response.ok(),await response.text()).toBeTruthy();return response.json();}
async function command(page,label){
 await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');
 const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill(label);await palette.getByRole('button',{name:label,exact:true}).click();
}
for(const savedHeight of [null,900])for(const layout of ['studio','immersive'])test(`${layout}${savedHeight?' saved height':' default height'}: advanced edit refuses pending and disjoint targets then edits an explicitly confirmed range`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED advanced target ownership'}}));
 const original='AACCGGTTAACC';
 for(const [type,payload]of [['load',{genome:'custom',chrom:'SIMULATED-advanced',start:1000,sequence:original,source:'SIMULATED',tracks:[]}],['selection',{kind:'base',start:0,end:1}],['view',{center:1006,span:36,sceneLevel:'sequence',dockOpen:false}]])work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;
 const read=async()=>json(await page.request.get(`/api/workspaces/${work.id}`)),writes=[],errors=[];let overflow=false,held=false,release;
 const keep=(rows,value)=>{if(rows.length===64)overflow=true;else rows.push(value);};
 await page.addInitScript(({actor,id,layout,savedHeight})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false,...(savedHeight?{windowSizes:{'sequence-editor':{height:savedHeight}}}:{})},immersive:{dockOpen:false,...(savedHeight?{windowSizes:{'sequence-editor':{height:savedHeight}}}:{})}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,id:work.id,layout,savedHeight});
 page.on('pageerror',error=>keep(errors,error.message));
 await page.route(`**/api/workspaces/${work.id}/events`,async route=>{
  const request=route.request();if(request.method()!=='POST')return route.continue();
  const body=request.postDataJSON();keep(writes,{type:body.type,payload:body.payload});
  if(body.type==='selection'&&body.payload.kind==='interval-set'){held=true;await new Promise(resolve=>{release=resolve;});}
  return route.continue();
 });
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  await command(page,'Advanced range editor');const editor=page.locator('.editor-panel');await expect(editor).toBeVisible();
  await editor.getByLabel('Edit start',{exact:true}).fill('2');await editor.getByLabel('Edit end',{exact:true}).fill('4');await editor.getByLabel('Replacement DNA',{exact:true}).fill('T');
  await command(page,'Base-snapped range');const tools=page.getByRole('region',{name:'Exact genomic tools',exact:true});
  const selectionBox=await tools.boundingBox(),editorBox=await editor.boundingBox();expect(selectionBox).not.toBeNull();expect(editorBox).not.toBeNull();expect(selectionBox.y+selectionBox.height).toBeLessThanOrEqual(editorBox.y);await openExactPrecision(page);
  await tools.getByLabel('Disjoint selection intervals',{exact:true}).fill('3-4, 8-9');await tools.getByRole('button',{name:'Select disjoint intervals',exact:true}).click();await expect.poll(()=>held).toBe(true);
  const replace=editor.getByRole('button',{name:'Replace',exact:true});await expect(replace).toBeEnabled();await replace.click();
  await expect(editor.getByText('Wait for the current selection to be confirmed before editing DNA.',{exact:true})).toBeVisible();expect(writes.filter(row=>row.type==='edit')).toEqual([]);expect((await read()).state.sequence).toBe(original);
  release();release=null;await expect.poll(async()=>(await read()).state.selection.kind).toBe('interval-set');
  await replace.click();await expect(editor.getByText('Choose one contiguous interval before editing DNA.',{exact:true})).toBeVisible();expect(writes.filter(row=>row.type==='edit')).toEqual([]);expect((await read()).state.sequence).toBe(original);
  await tools.getByLabel('Selection first base',{exact:true}).fill('3');await tools.getByLabel('Selection last base',{exact:true}).fill('4');await tools.getByRole('button',{name:'Select exact interval',exact:true}).click();
  await expect.poll(async()=>{const selected=(await read()).state.selection;return [selected.kind,selected.start,selected.end];}).toEqual(['interval',2,4]);
  await editor.getByLabel('Replacement DNA',{exact:true}).fill('T');await replace.click();
  const comparison=editor.getByRole('region',{name:'Review advanced DNA edit',exact:true});await expect(comparison).toBeVisible();
  await expect(comparison.getByRole('heading',{name:'Review replacement',exact:true})).toBeFocused();await expect(comparison.getByRole('heading',{name:'Review replacement',exact:true})).toBeInViewport();
  await expect(comparison).toContainText('Working bases 3–4');await expect(comparison).toContainText('origin-adjusted working bases 1003–1004');await expect(comparison).toContainText('Remove 2 bases; insert 1 bases. Length 12 → 11.');
  expect(writes.filter(row=>row.type==='edit')).toEqual([]);expect((await read()).state.sequence).toBe(original);
  await comparison.getByRole('button',{name:'Cancel review',exact:true}).click();await expect(comparison).toHaveCount(0);await expect(replace).toBeFocused();await expect(editor.getByLabel('Replacement DNA',{exact:true})).toHaveValue('T');
  expect(writes.filter(row=>row.type==='edit')).toEqual([]);expect((await read()).state.sequence).toBe(original);
  await replace.click();await comparison.getByRole('button',{name:'Confirm replacement',exact:true}).click();
  await expect.poll(async()=>(await read()).state.sequence).toBe('AATGGTTAACC');expect(writes.filter(row=>row.type==='edit')).toEqual([{type:'edit',payload:{start:2,end:4,sequence:'T'}}]);
  expect((await read()).state.start).toBe(1000);
  await tools.getByRole('button',{name:'Close exact tools',exact:true}).click();await expect(tools).toHaveCount(0);
  if(savedHeight){expect(await page.evaluate(({actor,id})=>JSON.parse(localStorage.getItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id))).arrangements[document.querySelector('[data-layout]').dataset.layout].windowSizes['sequence-editor'].height,{actor:user.id,id:work.id})).toBe(savedHeight);await expect.poll(async()=>(await editor.boundingBox()).height).toBeGreaterThan(editorBox.height);}
  expect(errors).toEqual([]);expect(overflow).toBe(false);
 }finally{release?.();await testInfo.attach('bounded-advanced-target-ledger',{body:JSON.stringify({layout,writes,errors,overflow}),contentType:'application/json'});}
});
