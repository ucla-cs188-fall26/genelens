import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {applyAction} from '../shared/model.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {validateProjectBundle} from '../shared/import-format.js';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';

const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
const cases=[
 {name:'string-container',selected:'Original selected-candidate diagnostic',unavailable:true},
 {name:'object-container',selected:{originalRows:2},unavailable:true},
 {name:'null-row',selected:[null],unavailable:true},
 {name:'object-id',selected:[{id:{original:'sample-A'}}],unavailable:true},
 {name:'object-position',kind:'primer',selected:[{id:'pair-A',position:{original:12}}],unavailable:true},
 {name:'object-depth',selected:[{id:'sample-A',depth:{original:12.5}}],unavailable:true},
 {name:'object-pool',kind:'primer',selected:[{id:'pair-A',pool:{original:1}}],unavailable:true},
 {name:'boolean-id',selected:[{id:false}],unavailable:true},
 {name:'string-depth',selected:[{id:'sample-A',depth:'12.5'}],unavailable:true},
 {name:'boolean-pool',kind:'primer',selected:[{id:'pair-A',pool:false}],unavailable:true},
 {name:'empty',selected:[],unavailable:false},
 {name:'valid-row',selected:[{id:'sample-A',depth:12.5,unknown:{retained:[17,false]}}],cell:'12.5\u00d7'},
 {name:'zero-depth',selected:[{id:'sample-A',depth:0}],cell:'0\u00d7'},
 {name:'declared-zero-pool',kind:'primer',selected:[{id:'pair-A',pool:0}],cell:'Pool 0'},
 {name:'zero-position-id',kind:'primer',selected:[{id:0,position:0}],cell:'0'},
 {name:'legacy-string-row',kind:'knockout',selected:['gene-A'],cell:'\u2014'},
 {name:'sequencing-borrowed-metadata',selected:[{id:'sample-A',depth:12.5,pool:{original:1},position:{original:12}}],cell:'12.5\u00d7'},
 {name:'sequencing-missing-depth',selected:[{id:'sample-A',pool:1,position:12}],cell:'\u2014'},
 {name:'primer-borrowed-metadata',kind:'primer',selected:[{id:'pair-A',pool:0,depth:{original:12.5},position:{original:12}}],cell:'Pool 0'},
 {name:'primer-depth-only',kind:'primer',selected:[{id:'pair-A',depth:12.5}],cell:'\u2014'},
];

for(const layout of ['studio','immersive'])test(`${layout}: imported original selection shapes stay inspectable and export exactly`,async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED original selection shapes'}}));
 const append=(type,payload)=>{const event={id:crypto.randomUUID(),type,payload,userId:user.id,time:Date.now(),revision:work.revision+1};work={...work,state:applyAction(work.state,event),events:[...work.events,event],revision:event.revision};};
 append('load',{genome:'custom',chrom:'SIMULATED-selection-shapes',start:0,sequence:'AACCGGTT',source:'SIMULATED',tracks:[]});
 append('view',{center:4,span:36,sceneLevel:'sequence',dockOpen:false,camera:null,panel:'analysis'});
 const records=cases.map((item,index)=>{const kind=item.kind??'sequencing',input={original:'SIMULATED accepted record '+item.name},result={status:'SIMULATED stored '+item.name,feasible:true,selected:item.selected,unknown:{original:[17,false,null]}},manifest={id:'original-selected-'+index,module:kind,inputs:input};const record={kind,input,result,manifest};append('analysis',record);return {...item,...record};});
 const archive=await createProjectArchive(work);validateProjectBundle(archive);expect(await verifyProjectArchive(archive)).toBe(true);work=await json(await page.request.post('/api/workspaces/import',{data:archive}));
 expect(work.state.analyses.map(record=>record.result)).toEqual(records.map(record=>record.result));
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{actor:user.id,id:work.id,layout});
 const jobs=[],errors=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{const path=new URL(request.url()).pathname;if(request.method()==='POST'&&(/^\/api\/(?:optimize|research|train|generate)(?:\/|$)/.test(path)||/\/(?:train|generate)$/.test(path)))jobs.push(path);});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const canvas=page.locator('.scene canvas').first();await expect(canvas).toHaveAttribute('data-interaction-ready','true');const originalCanvas=await canvas.elementHandle();
 try{
  await invokeWorkspaceCommand(page,'Sequencing strategy');await expectWorkspaceSaved(page,layout);const panel=page.locator('section.optimization'),editor=panel.locator('#solver-input'),draft='{ "private incomplete":';await editor.fill(draft);const before=await json(await page.request.get(`/api/workspaces/${work.id}`));
  for(const record of records){
   await panel.locator('.saved-analyses > button').filter({hasText:record.result.status}).click();await expect(editor).toHaveJSProperty('readOnly',true);expect(JSON.parse(await editor.inputValue())).toEqual(record.input);
   const table=panel.locator('.result-table'),unavailable=panel.getByText('Recorded selection preview unavailable. Inspect the full result or export the original record.',{exact:true});
   if(record.unavailable){await expect(unavailable).toBeVisible();await expect(table).toHaveCount(0);}
   else{await expect(unavailable).toHaveCount(0);await expect(table).toBeVisible();await expect(table.locator('.table-row.header > span').nth(1)).toHaveText(record.kind==='sequencing'?'Sequencing depth (\u00d7)':'Position / pool');if(!record.selected.length)await expect(table).toContainText('Feasible solution: no candidates selected.');else await expect(table.locator('.table-row:not(.header) > span').nth(1)).toHaveText(record.cell);}
   const summary=panel.locator('summary').filter({hasText:/^Full result and solver model$/}),disclosure=summary.locator('..');if(!await disclosure.evaluate(node=>node.open))await summary.click();const full=disclosure.locator('pre');await expect(full).toBeVisible();expect(JSON.parse(await full.textContent())).toEqual(record.result);
   if(record.name==='sequencing-borrowed-metadata'){
    const heading=table.locator('.table-row.header > span').first();
    const measure=node=>{
     const rect=value=>({left:value.left,top:value.top,right:value.right,bottom:value.bottom,width:value.width,height:value.height}),intersects=(a,b)=>Math.min(a.right,b.right)>Math.max(a.left,b.left)&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top),inside=(a,b)=>a.left>=b.left&&a.top>=b.top&&a.right<=b.right&&a.bottom<=b.bottom;
     const close=node.closest('.tool-drawer').querySelector('.tool-drawer-close'),closeBox=rect(close.getBoundingClientRect()),range=document.createRange();range.selectNodeContents(node);const glyphs=[...range.getClientRects()].map(rect);let clip={left:0,top:0,right:innerWidth,bottom:innerHeight};
     for(let ancestor=node.parentElement;ancestor;ancestor=ancestor.parentElement){const style=getComputedStyle(ancestor);if(!/(auto|scroll|hidden|clip)/.test(style.overflow+' '+style.overflowX+' '+style.overflowY))continue;const box=ancestor.getBoundingClientRect();clip={left:Math.max(clip.left,box.left),top:Math.max(clip.top,box.top),right:Math.min(clip.right,box.right),bottom:Math.min(clip.bottom,box.bottom)};}
     const visibleGlyphs=glyphs.map(box=>({left:Math.max(box.left,clip.left),top:Math.max(box.top,clip.top),right:Math.min(box.right,clip.right),bottom:Math.min(box.bottom,clip.bottom)})).filter(box=>box.right>box.left&&box.bottom>box.top);
     return {headerText:node.textContent,close:closeBox,glyphs,clip,visibleGlyphs,fullyVisible:glyphs.length>0&&glyphs.every(box=>inside(box,clip)),covered:visibleGlyphs.filter(box=>intersects(box,closeBox))};
    };
    const natural=await heading.evaluate(measure);await testInfo.attach('selection-header-close-natural-geometry',{body:JSON.stringify({layout,geometry:natural}),contentType:'application/json'});await testInfo.attach('selection-header-close-natural',{body:await page.screenshot({path:testInfo.outputPath('selection-header-close-natural.png')}),contentType:'image/png'});
    await heading.scrollIntoViewIfNeeded();const geometry=await heading.evaluate(measure);
    await testInfo.attach('selection-header-close-geometry',{body:JSON.stringify({layout,geometry}),contentType:'application/json'});await testInfo.attach('selection-header-close',{body:await page.screenshot({path:testInfo.outputPath('selection-header-close.png')}),contentType:'image/png'});
    expect(natural.headerText).toBe('Selected individual');expect(natural.covered,'Close must not cover any naturally visible header text after FullResult opens').toEqual([]);
    expect(geometry.headerText).toBe('Selected individual');expect(geometry.fullyVisible,'Actual header text must be inside viewport and every scrolling clip').toBe(true);expect(geometry.covered,'Close must not cover the visible original selected-individual header').toEqual([]);
   }
   if(['object-id','zero-depth','sequencing-borrowed-metadata','primer-depth-only'].includes(record.name))await testInfo.attach('original-selection-'+record.name,{body:await page.screenshot({path:testInfo.outputPath('original-selection-'+record.name+'.png')}),contentType:'image/png'});
   const downloading=page.waitForEvent('download');await panel.getByRole('button',{name:'Export solution',exact:true}).click();const artifact=JSON.parse(await readFile(await(await downloading).path(),'utf8'));expect(artifact.result).toEqual(record.result);expect(artifact.input).toEqual(record.input);expect(artifact.manifest.id).toBe(record.manifest.id);
   await panel.getByRole('button',{name:'Return to current draft',exact:true}).click();await expect(editor).toHaveValue(draft);await expect(editor).toHaveJSProperty('readOnly',false);
  }
  const after=await json(await page.request.get(`/api/workspaces/${work.id}`));expect(after.state).toEqual(before.state);expect(after.events).toEqual(before.events);expect(after.revision).toBe(before.revision);expect(await canvas.evaluate((node,original)=>node===original&&node.isConnected,originalCanvas)).toBe(true);expect(jobs).toEqual([]);expect(errors).toEqual([]);expect((await json(await page.request.get(`/api/workspaces/${work.id}/computation-policies`))).runs).toEqual([]);
  await testInfo.attach('original-selection-shapes',{body:JSON.stringify({layout,recordNames:records.map(record=>record.name),scope:'Real project archive/import and original Saved full-result/export/draft/Canvas; explicitly SIMULATED records, not scientific execution or validation.',jobs,errors,revision:after.revision}),contentType:'application/json'});
  // Separate presentation phase AFTER every original immutable-data oracle.
  // Generic Design navigation may issue its original own panel VIEW; it cannot
  // change the earlier inspection acceptance into a mutable-state assertion.
  const drawer=page.locator('.tool-drawer'),scroller=drawer.locator(':scope > .tool-drawer-content[data-ordinary-scroll-owner]'),outerHandle=await drawer.elementHandle(),scrollHandle=await scroller.elementHandle();let scrollReceipt={layout,phase:'initial'};
  try{
   await expect(scroller).toBeVisible();await expect(editor).toHaveValue(draft);await editor.scrollIntoViewIfNeeded();
   const initialScroll=await scroller.evaluate(node=>({top:node.scrollTop,height:node.clientHeight,total:node.scrollHeight}));expect(initialScroll.total).toBeGreaterThan(initialScroll.height+40);const box=await scroller.boundingBox();expect(box).not.toBeNull();await page.mouse.move(box.x+4,box.y+Math.min(100,box.height/2));await page.mouse.wheel(0,initialScroll.top>320?-160:160);
   await expect.poll(()=>scroller.evaluate(node=>node.scrollTop)).not.toBe(initialScroll.top);await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));const cached=await scroller.evaluate(node=>node.scrollTop);expect(cached,'Restore a nontrivial interior offset, not zero').toBeGreaterThan(20);scrollReceipt={layout,phase:'wheel',initialScroll,cached};
   await drawer.getByRole('button',{name:'Close tool panel',exact:true}).click();await expect(drawer).toBeHidden();await page.getByRole('navigation',{name:'Workspace modes',exact:true}).getByRole('button',{name:'Optimization studio',exact:true}).click();await expect(drawer).toBeVisible();await expectWorkspaceSaved(page,layout);await expect(editor).toHaveValue(draft);
   await expect.poll(()=>scroller.evaluate(node=>node.scrollTop)).toBeGreaterThanOrEqual(cached-1);await expect.poll(()=>scroller.evaluate(node=>node.scrollTop)).toBeLessThanOrEqual(cached+1);const restored=await scroller.evaluate(node=>node.scrollTop);scrollReceipt={...scrollReceipt,phase:'reopened',restored};
   expect(await drawer.evaluate((node,original)=>node===original&&node.isConnected,outerHandle)).toBe(true);expect(await scroller.evaluate((node,original)=>node===original&&node.isConnected,scrollHandle)).toBe(true);expect(await canvas.evaluate((node,original)=>node===original&&node.isConnected,originalCanvas)).toBe(true);
   const settled=await json(await page.request.get(`/api/workspaces/${work.id}`)),navigation=settled.events.slice(after.events.length);expect(settled.events.slice(0,after.events.length)).toEqual(after.events);expect(navigation.length).toBeLessThanOrEqual(1);for(const event of navigation){expect(event.type).toBe('view');expect(event.userId).toBe(user.id);expect(event.payload).toEqual({panel:'analysis'});}expect(settled.revision).toBe(after.revision+navigation.length);expect(settled.state).toEqual({...after.state,view:{...after.state.view,panel:'analysis'}});expect(jobs).toEqual([]);expect(errors).toEqual([]);expect((await json(await page.request.get(`/api/workspaces/${work.id}/computation-policies`))).runs).toEqual([]);
  }finally{scrollReceipt={...scrollReceipt,finalOffset:await scroller.evaluate(node=>node.scrollTop)};await testInfo.attach('drawer-inner-scroll-restore',{body:JSON.stringify(scrollReceipt),contentType:'application/json'});await testInfo.attach('drawer-inner-scroll-restored',{body:await page.screenshot({path:testInfo.outputPath('drawer-inner-scroll-restored.png')}),contentType:'image/png'});await outerHandle?.dispose();await scrollHandle?.dispose();}
 }finally{await originalCanvas.dispose();}
});
