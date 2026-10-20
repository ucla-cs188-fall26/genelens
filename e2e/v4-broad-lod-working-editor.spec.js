import {test,expect} from '@playwright/test';
import {reverseComplement} from '../shared/model.js';
import {preparationOriginalOperation} from './helpers/preparation-original-operation.js';
import {withSceneControl} from './helpers/scene-controls.js';

// Independent oracle from the UI's actual absolute visible window, not an
// assumption that a bounded textarea contains the entire opened construct.
async function workingWindow(dock,editor,canonical,start,strand){
 const heading=await dock.locator('.inline-editor-heading small').innerText(),match=heading.match(/^([\d,]+)\u2013([\d,]+)/);expect(match).not.toBeNull();
 const first=Number(match[1].replaceAll(',',''))-1,last=Number(match[2].replaceAll(',',''));expect(first).toBeGreaterThanOrEqual(start);expect(last).toBeLessThanOrEqual(start+canonical.length);expect(last).toBeGreaterThan(first);
 const slice=canonical.slice(first-start,last-start),value=strand==='-'?reverseComplement(slice):slice,bounds=match[0];await expect(editor).toHaveValue(value);return {value,bounds};
}

for(const layout of ['studio','immersive']){
 test(`${layout}: same working textarea and pending original edit survive chromosome and genome LOD`,async({page},testInfo)=>{
  const f=await preparationOriginalOperation(page,layout);let release;const held=new Promise(resolve=>{release=resolve;});let operationId=null;
  await page.route(`**/api/workspaces/${f.work.id}/events`,async route=>{const request=route.request().postDataJSON();if(request.type!=='edit')return route.fallback();expect(operationId).toBeNull();operationId=request.id;const response=await route.fetch();expect(response.ok()).toBeTruthy();const ack=await response.json();expect(ack.event).toMatchObject({id:operationId,type:'edit',userId:f.user.id});await held;await route.fulfill({response});});
  try{
   await f.open();await f.choose();const dock=await f.dock(),editor=dock.getByRole('textbox',{name:'Edit DNA bases directly',exact:true}),label=dock.getByRole('textbox',{name:'Name highlighted DNA annotation',exact:true});await label.fill('Preserved broad LOD label');const node=await editor.elementHandle(),initial=await editor.inputValue();
   await editor.focus();await editor.press('Control+Home');await editor.press('Shift+ArrowRight');await page.keyboard.type('T');await expect.poll(()=>operationId).not.toBeNull();const intended=await editor.inputValue();expect(intended).not.toBe(initial);
   for(const level of ['Chromosome','Genome','Helix']){await withSceneControl(page,level);await expect(editor).toBeVisible();expect(await editor.evaluate((current,original)=>current===original,node)).toBe(true);await expect(editor).toHaveValue(intended);await expect(label).toHaveValue('Preserved broad LOD label');await expect(page.locator('.dock-working-source')).toContainText('custom preparation');if(level!=='Helix')await expect(page.locator('.dock-working-source')).toContainText('not chromosome-wide or genome-wide DNA');}
   release();await expect(dock.locator('.inline-editor-heading small')).toContainText('Working DNA');const saved=await f.read();expect(saved.state.sequence).toBe('T'+f.sequence.slice(1));expect(saved.events.filter(event=>event.type==='edit').map(event=>event.id)).toEqual([operationId]);expect(saved.state.annotations).toEqual([]);await page.screenshot({path:testInfo.outputPath('broad-lod-editor-original-operation.png')});
  }finally{release();f.release();}
 });
 test(`${layout}: actual browse B keeps the same A editor readonly with original source and opposite-strand identity`,async({page},testInfo)=>{
  const f=await preparationOriginalOperation(page,layout);
  const posts=[];page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname.startsWith('/api/workspaces/'+f.work.id+'/'))posts.push({path:new URL(request.url()).pathname,body:request.postDataJSON()});});
  await page.route('**/api/genome/custom/search?**',route=>route.fulfill({json:[{name:'SIMULATED browsing B',genome:'hg19',chrom:'chr1',start:900000,end:900080,source:'SIMULATED'}]}));
  await page.route('**/api/genome/hg19/chromosomes',route=>route.fulfill({json:[{name:'chr1',size:1000000}]}));
  await page.route('**/api/region?**',route=>{const q=new URL(route.request().url()).searchParams;if(q.get('genome')!=='hg19')return route.fallback();const start=Number(q.get('start')),end=Number(q.get('end'));expect(end-start).toBeLessThanOrEqual(100000);expect(end).toBeGreaterThanOrEqual(start);return route.fulfill({json:{genome:'hg19',chrom:'chr1',start,end,sequence:'A'.repeat(end-start),source:'SIMULATED',tracks:[],warnings:['SIMULATED browsing-only response, not measured evidence']}});});
  try{
   await f.open();await f.choose();const dock=await f.dock(),editor=dock.getByRole('textbox',{name:'Edit DNA bases directly',exact:true}),label=dock.getByRole('textbox',{name:'Name highlighted DNA annotation',exact:true});
   // Create real durable undo history through A's native editor before browsing.
   await editor.focus();await editor.press('Control+Home');await editor.press('Shift+ArrowRight');await page.keyboard.type('T');await expect(dock.locator('.inline-editor-heading small')).toContainText('Working DNA');const expectedSequence='T'+f.sequence.slice(1);await expect.poll(async()=>(await f.read()).state.sequence).toBe(expectedSequence);const editedA=await f.read();expect(editedA.events.filter(event=>event.type==='edit')).toHaveLength(1);const originalEditId=editedA.events.find(event=>event.type==='edit').id;
   await label.fill('Original A draft');
   // Deliberate original A strand choice; no direct state/hook/DOM mutation.
   const sourceStart=editedA.state.start;await workingWindow(dock,editor,expectedSequence,sourceStart,'+');await page.locator('.dock-header').getByRole('button',{name:'+ strand',exact:true}).click();await expect(page.locator('.dock-header').getByRole('button',{name:'- strand',exact:true})).toBeVisible();const originalWindow=await workingWindow(dock,editor,expectedSequence,sourceStart,'-'),original=originalWindow.value;const node=await editor.elementHandle();
   await page.getByLabel('Search genome',{exact:true}).fill('SIMULATED browsing B');await expect(editor).toHaveValue(original);await expect(dock.locator('.inline-editor-heading small')).toContainText(originalWindow.bounds);await page.getByRole('option').filter({hasText:'SIMULATED browsing B'}).click();await expect.poll(async()=>(await f.read()).state.browseLocation?.genome).toBe('hg19');await expect(page.getByRole('textbox',{name:'Visible reference DNA',exact:true})).toBeVisible();await expect(editor).toHaveValue(original);await expect(dock.locator('.inline-editor-heading small')).toContainText(originalWindow.bounds);
   // The global View command changes B's displayed strand, not preserved A's.
   const viewMenu=page.locator('.studio-menu > summary').filter({hasText:/^View$/});await viewMenu.click();const reverseB=page.getByRole('button',{name:'Reverse-complement display · -',exact:true});await expect(reverseB).toBeEnabled();await reverseB.click();await viewMenu.click();await expect(page.getByRole('button',{name:'Reverse-complement display · +',exact:true})).toBeVisible();await viewMenu.click();await expect(page.getByRole('textbox',{name:'Visible reference DNA',exact:true})).toHaveValue(/^A+$/);
   expect(await editor.evaluate((current,previous)=>current===previous,node)).toBe(true);await expect(editor).toHaveValue(original);await expect(editor).toHaveJSProperty('readOnly',true);await expect(label).toHaveValue('Original A draft');await expect(page.locator('.dock-working-source')).toContainText('custom preparation');await expect(page.locator('.dock-working-source')).toContainText('- display strand');await expect(page.locator('.dock-header').getByRole('button',{name:'- strand',exact:true})).toBeDisabled();
   // Drain the deliberate B-strand view save, not an annotation/edit retry.
   await expect(dock.locator('.inline-editor-heading small')).toContainText(originalWindow.bounds);
   await expect.poll(async()=>(await f.read()).state.view.strand).toBe('+');await expect(page.locator('.save-state')).toHaveText(/^(?:Live · all changes saved|Collaboration reconnecting)Pause syncing$/);const before=await f.read(),postCount=posts.length;
   await editor.focus();await editor.press('Control+Home');await editor.press('Shift+ArrowRight');await editor.press('KeyT');for(const shortcut of ['Control+z','Control+Shift+z','Control+y'])await editor.press(shortcut);await expect(editor).toHaveValue(original);await expect(page.locator('.save-state')).toHaveText(/^(?:Live · all changes saved|Collaboration reconnecting)Pause syncing$/);const after=await f.read();expect(posts).toHaveLength(postCount);expect(after.events).toEqual(before.events);expect(after.state.sequence).toBe(expectedSequence);expect(after.events.filter(event=>event.type==='edit').map(event=>event.id)).toEqual([originalEditId]);
   await page.locator('.dock-working-source').getByRole('button',{name:'Return to opened DNA',exact:true}).click();await expect(editor).toHaveJSProperty('readOnly',false);expect(await editor.evaluate((current,previous)=>current===previous,node)).toBe(true);await expect(editor).toHaveValue(original);await expect(label).toHaveValue('Original A draft');const saved=await f.read();expect(saved.state.sequence).toBe(expectedSequence);expect(saved.events.filter(event=>event.type==='edit').map(event=>event.id)).toEqual([originalEditId]);expect(saved.state.genome).toBe('custom');await page.screenshot({path:testInfo.outputPath('browse-B-preserved-A-readonly.png')});
   await viewMenu.click();await expect(page.getByRole('button',{name:'Reverse-complement display · -',exact:true})).toBeVisible();await viewMenu.click();
   await expect(dock.locator('.inline-editor-heading small')).toContainText(originalWindow.bounds);
  }finally{f.release();}
 });
}
