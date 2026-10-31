import {test,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
import {createAnchor} from '../shared/coordinate-model.js';

async function fixture(page,layout,strand='+'){
  const {user}=await(await page.request.post('/api/auth/guest',{data:{}})).json();
  let work=await(await page.request.post('/api/workspaces',{data:{name:`Interval edit ${layout} ${strand}`}})).json();
  async function seed(type,payload){const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;}
  // The real server rehydrates this declared window from its trusted provider;
  // the placeholder determines length only. Assert against returned canonical DNA.
  await seed('load',{genome:'hg38',chrom:'chr1',start:1000,sequence:'N'.repeat(240),source:'UCSC',tracks:[]});
  await seed('annotation',{kind:'highlight',label:'Project interval',start:20,end:30,color:'#66dfb1',strand});
  await seed('annotation',{kind:'highlight',label:'Reference interval',start:1010,end:1400,color:'#f6bd60',strand,anchor:{domain:'reference',kind:'interval',assembly:'hg38',contig:'chr1',start:1010,end:1400,strand}});
  await seed('view',{center:1050,span:100,sceneLevel:'sequence',dockOpen:false,strand,camera:null,panel:'explore'});
  const original=structuredClone(work),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/api/**/chromosomes',route=>route.fulfill({json:[{name:'chr1',size:100000}]}));
  await page.route('**/api/**/chromosome-overview**',route=>route.fulfill({json:{genome:'hg38',chrom:'chr1',size:100000,genes:[],bins:[]}}));
  await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,id:work.id,layout});
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  const read=async()=>(await page.request.get(`/api/workspaces/${work.id}`)).json();
  async function manager(){await invokeWorkspaceCommand(page,'Manage annotations');return page.getByRole('dialog',{name:'Project annotations',exact:true}).getByRole('region',{name:'Project annotations',exact:true});}
  const row=async(manager,id)=>{const annotation=original.state.annotations.find(value=>value.id===id);expect(annotation).toBeTruthy();const article=manager.locator('article').filter({has:page.getByRole('button',{name:annotation.label,exact:true})});await expect(article).toHaveCount(1);if(!await article.getByLabel(`Rename annotation ${id}`,{exact:true}).isVisible())await article.getByRole('button',{name:'Edit details',exact:true}).click();await expect(article.getByLabel(`Rename annotation ${id}`,{exact:true})).toBeVisible();return article;};
  return {work:original,errors,read,manager,row};
}

for(const layout of ['studio','immersive'])test(`${layout}: numeric highlight endpoints preserve project/reference identity and reject crossing`,async({page})=>{
  const {work,errors,read,manager,row}=await fixture(page,layout),project=work.state.annotations.find(a=>a.label==='Project interval'),reference=work.state.annotations.find(a=>a.label==='Reference interval');
  let panel=await manager(),article=await row(panel,project.id),before=await read();
  await article.getByRole('spinbutton',{name:`First base of annotation ${project.id}`,exact:true}).fill('15');await article.getByRole('spinbutton',{name:`Last base of annotation ${project.id}`,exact:true}).fill('35');await article.getByRole('button',{name:'Save interval endpoints',exact:true}).click();
  await expect.poll(async()=>{const next=await read(),a=next.state.annotations.find(a=>a.id===project.id);return [a.start,a.end,next.events.length-before.events.length];}).toEqual([14,35,1]);
  const edited=(await read()).state.annotations.find(a=>a.id===project.id);expect(edited).toEqual({...project,start:14,end:35,anchor:createAnchor(work.state,{...project.anchor,start:14,end:35}),updatedBy:work.owner});
  before=await read();await article.getByRole('spinbutton',{name:`First base of annotation ${project.id}`,exact:true}).fill('40');await article.getByRole('spinbutton',{name:`Last base of annotation ${project.id}`,exact:true}).fill('20');await article.getByRole('button',{name:'Save interval endpoints',exact:true}).click();await expect(article.getByRole('form',{name:`Edit interval ${project.id}`,exact:true}).getByRole('status').filter({hasText:'nonempty integer interval'})).toContainText('nonempty integer interval');expect((await read()).events).toEqual(before.events);expect((await read()).state.annotations).toEqual(before.state.annotations);
  await article.getByRole('button',{name:'Discard endpoint draft',exact:true}).click();await expect(article.getByRole('spinbutton',{name:`First base of annotation ${project.id}`,exact:true})).toHaveValue('15');await expect(article.getByRole('spinbutton',{name:`Last base of annotation ${project.id}`,exact:true})).toHaveValue('35');expect((await read()).events).toEqual(before.events);
  article=await row(panel,reference.id);await article.getByRole('spinbutton',{name:`First base of annotation ${reference.id}`,exact:true}).fill('1001');await article.getByRole('spinbutton',{name:`Last base of annotation ${reference.id}`,exact:true}).fill('5000');await article.getByRole('button',{name:'Save interval endpoints',exact:true}).click();
  await expect.poll(async()=>{const next=await read(),a=next.state.annotations.find(a=>a.id===reference.id);return [a.start,a.end,next.events.length-before.events.length];}).toEqual([1000,5000,1]);
  expect((await read()).state.annotations.find(a=>a.id===reference.id)).toEqual({...reference,start:1000,end:5000,anchor:{...reference.anchor,start:1000,end:5000},updatedBy:work.owner});
  before=await read();await article.getByRole('spinbutton',{name:`First base of annotation ${reference.id}`,exact:true}).fill('1200');await page.getByRole('dialog',{name:'Project annotations',exact:true}).getByRole('button',{name:'Close dialog',exact:true}).click();expect((await read()).events).toEqual(before.events);
  await page.reload();await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');panel=await manager();await expect((await row(panel,reference.id)).getByRole('spinbutton',{name:`Last base of annotation ${reference.id}`,exact:true})).toHaveValue('5000');expect((await read()).state.sequence).toBe(work.state.sequence);expect(errors).toEqual([]);
});

for(const layout of ['studio','immersive'])test(`${layout}: reverse-strand endpoint drag saves one exact update and cancellation saves none`,async({page})=>{
  const {work,errors,read,manager,row}=await fixture(page,layout,'-'),annotation=work.state.annotations.find(a=>a.label==='Project interval');
  const panel=await manager();await (await row(panel,annotation.id)).getByRole('button',{name:'Project interval',exact:true}).click();
  const handle=page.getByRole('button',{name:`Drag start boundary of annotation ${annotation.id}`,exact:true}),canvas=page.locator('.scene canvas');await expect(handle).toBeVisible();
  async function target(offset){return canvas.evaluate((node,offset)=>{const detail={point:[-((1000+offset-1050)/100)*22,2.8,.3]};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));const rect=node.getBoundingClientRect();return {x:rect.x+(detail.snapshot.projected[0]+1)*rect.width/2,y:rect.y+(1-detail.snapshot.projected[1])*rect.height/2};},offset);}
  const before=await read(),box=await handle.boundingBox(),point=await target(10);await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(point.x,point.y,{steps:10});expect((await read()).events).toEqual(before.events);await page.mouse.up();
  await expect.poll(async()=>{const next=await read(),a=next.state.annotations.find(a=>a.id===annotation.id);return [a.start,a.end,next.events.length-before.events.length];}).toEqual([10,30,1]);
  const saved=await read(),nextBox=await handle.boundingBox(),cancelPoint=await target(5);await page.mouse.move(nextBox.x+nextBox.width/2,nextBox.y+nextBox.height/2);await page.mouse.down();await page.mouse.move(cancelPoint.x,cancelPoint.y,{steps:6});await page.evaluate(()=>window.dispatchEvent(new Event('blur')));await page.mouse.up();expect((await read()).events).toEqual(saved.events);expect((await read()).state.annotations).toEqual(saved.state.annotations);expect((await read()).state.sequence).toBe(work.state.sequence);expect(errors).toEqual([]);
});

for(const layout of ['studio','immersive'])test(`${layout}: numeric locus sketch creates one anchored operation and undo removes it`,async({page})=>{
  const {work,errors,read,manager,row}=await fixture(page,layout),project=work.state.annotations.find(a=>a.label==='Project interval');const managerPanel=await manager();await (await row(managerPanel,project.id)).getByRole('button',{name:'Project interval',exact:true}).click();await page.getByRole('button',{name:'Free-form annotation',exact:true}).first().click();
  const details=page.locator('details').filter({has:page.locator(':scope > summary').filter({hasText:/^Create sketch without dragging$/})});await details.locator(':scope > summary').click();
  await details.getByRole('textbox',{name:'Locus sketch points',exact:true}).fill('-1, 0; 1, 0.4');const before=await read();await details.getByRole('button',{name:'Create locus sketch',exact:true}).click();
  await expect.poll(async()=>{const next=await read();return [next.state.annotations.filter(a=>a.kind==='locus-sketch').length,next.events.length-before.events.length];}).toEqual([1,1]);
  const next=await read(),sketch=next.state.annotations.find(a=>a.kind==='locus-sketch');expect(sketch.points).toEqual([[-1,0,.5],[1,.4,.5]]);expect(sketch.anchor.revision).toBe(work.state.sequenceRevision.id);expect([sketch.anchor.start,sketch.anchor.end]).toEqual([20,30]);expect(sketch.plane.quaternion).toHaveLength(4);expect(sketch.anchor.strand).toBe('+');expect(next.state.sequence).toBe(work.state.sequence);
  await invokeWorkspaceCommand(page,'Undo my last change');await expect.poll(async()=>(await read()).state.annotations.filter(a=>a.kind==='locus-sketch').length).toBe(0);expect((await read()).state.annotations).toEqual(before.state.annotations);expect(errors).toEqual([]);
});
