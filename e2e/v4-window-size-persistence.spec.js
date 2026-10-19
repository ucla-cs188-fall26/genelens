import {test,expect} from '@playwright/test';
import {populationFixtureSequence} from './helpers/population-fixture-data.js';
test.use({viewport:{width:1440,height:1000}});
async function menu(page,name,command){await page.locator('.studio-menu > summary').filter({hasText:new RegExp(`^${name}$`)}).click();await page.getByRole('button',{name:command,exact:true}).click();}
async function switchTo(page,layout){await page.getByRole('group',{name:'Workspace layout',exact:true}).getByRole('button',{name:layout==='studio'?'Studio':'Immersive',exact:true}).click();await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);}
async function fixture(page,layout){
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();let work=await(await page.request.post('/api/workspaces',{data:{name:`Window persistence ${layout}`}})).json();
 for(const [type,payload] of [['load',{genome:'custom',chrom:'window-fixture',start:0,sequence:populationFixtureSequence,source:'SIMULATED',tracks:[]}],['view',{center:50,span:120,sceneLevel:'sequence',dockOpen:true}]]){const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;}
 await page.addInitScript(({id,user,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));const key=`biolens:layout:${user}`;if(localStorage.getItem(key)===null)localStorage.setItem(key,JSON.stringify({layout,arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},{id:work.id,user:user.id,layout});
 const errors=[],scientific=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/\/optimize\/|\/research\/|\/train$|\/generate$|\/alphafold\/(?:jobs|similarity)$/.test(new URL(request.url()).pathname))scientific.push(request.url());});await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');return {work,errors,scientific,preferences:()=>page.evaluate(id=>JSON.parse(localStorage.getItem(`biolens:layout:${id}`)),user.id)};
}
const descriptors=[
 {key:'automatic-context',label:'automatic context',open:page=>menu(page,'Tools','Automatic local context'),close:page=>page.getByRole('button',{name:'Close automatic context',exact:true}).click()},
 {key:'scene-collection',label:'scene collection',open:page=>page.getByRole('button',{name:'Workspace controls',exact:true}).click(),close:page=>page.getByRole('button',{name:'Close workspace controls',exact:true}).click()},
 {key:'tools',label:'tool panel',open:page=>page.getByRole('button',{name:'Optimization studio',exact:true}).click(),close:page=>page.getByRole('button',{name:'Genome browser',exact:true}).click()},
 {key:'history',label:'version history',open:page=>page.getByRole('button',{name:'Version history',exact:true}).click(),close:page=>page.getByRole('button',{name:'Close history panel',exact:true}).click()},
 {key:'sequence-editor',label:'sequence editor',open:async page=>{const advanced=page.locator('.dock-header').getByRole('button',{name:'Advanced range editor',exact:true});if(!await advanced.isVisible())await page.getByRole('button',{name:'Toggle sequence dock',exact:true}).click();await advanced.click();},close:page=>page.getByRole('button',{name:'Close advanced editor',exact:true}).click()},
 {key:'properties',label:'properties',open:async page=>{await page.locator('.studio-menu > summary').filter({hasText:/^View$/}).click();await page.getByRole('button',{name:/^Properties panel/}).click();},close:page=>page.getByRole('button',{name:'Close inspector',exact:true}).click()},
 {key:'sequence-lens',label:'sequence lens',open:async page=>{const closeEditor=page.getByRole('button',{name:'Close sequence dock',exact:true});if(await closeEditor.isVisible())await closeEditor.click();await menu(page,'Edit','Edit DNA directly');},close:page=>page.getByRole('button',{name:'Close sequence lens',exact:true}).click()},
 {key:'genomic-context',label:'genomic context',open:page=>page.locator('.genome-context > summary').click(),close:page=>page.locator('.genome-context > summary').click()},
 {key:'dialog:annotations',label:'Project annotations',open:page=>menu(page,'Annotate','Search and manage annotations'),close:page=>page.getByRole('dialog',{name:'Project annotations',exact:true}).getByRole('button',{name:'Close dialog',exact:true}).click()},
];
const control=(page,d)=>page.getByRole('button',{name:`Resize ${d.label}`,exact:true}),panel=(page,d)=>control(page,d).locator('..');
async function resize(page,d){await control(page,d).focus();await control(page,d).press('Shift+ArrowRight');await control(page,d).press('Shift+ArrowDown');await control(page,d).press('ArrowLeft');await control(page,d).press('ArrowUp');}
async function assertSize(page,d,saved){await expect(control(page,d)).toBeVisible();await expect.poll(async()=>{const box=await panel(page,d).boundingBox();return Math.abs(box.width-saved.width)<2&&Math.abs(box.height-saved.height)<2;}).toBe(true);}
for(const layout of ['studio','immersive'])for(const group of ['main','ancillary'])test(`${layout}: ${group} window width and height survive layout return and reload`,async({page})=>{
 test.setTimeout(120000);const f=await fixture(page,layout),windows=group==='main'?descriptors.slice(0,6):descriptors.slice(6),saved={};
 for(const d of windows){await d.open(page);await resize(page,d);await expect.poll(async()=>!!(await f.preferences()).arrangements[layout].windowSizes[d.key]?.height).toBe(true);saved[d.key]=(await f.preferences()).arrangements[layout].windowSizes[d.key];await assertSize(page,d,saved[d.key]);await d.close(page);}
 await switchTo(page,layout==='studio'?'immersive':'studio');await switchTo(page,layout);
 for(const d of windows){await d.open(page);await assertSize(page,d,saved[d.key]);await d.close(page);}
 await page.reload();await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 for(const d of windows){await d.open(page);await assertSize(page,d,saved[d.key]);await d.close(page);}
 const current=await(await page.request.get(`/api/workspaces/${f.work.id}`)).json();expect(current.state.sequence).toBe(f.work.state.sequence);expect(current.state.annotations).toEqual(f.work.state.annotations);expect(f.errors).toEqual([]);expect(f.scientific).toEqual([]);
});
for(const layout of ['studio','immersive'])test(`${layout}: viewport clamps preserve desired size and arrangement reset affects only its layout`,async({page})=>{
 const f=await fixture(page,layout),d=descriptors.find(item=>item.key==='genomic-context');await d.open(page);await resize(page,d);const desired=(await f.preferences()).arrangements[layout].windowSizes[d.key];
 await page.setViewportSize({width:560,height:600});await expect.poll(async()=>{const box=await panel(page,d).boundingBox();return box.x>=0&&box.y>=0&&box.x+box.width<=561&&box.y+box.height<=601;}).toBe(true);expect((await f.preferences()).arrangements[layout].windowSizes[d.key]).toEqual(desired);
 await page.setViewportSize({width:1440,height:1000});await assertSize(page,d,desired);await d.close(page);
 const other=layout==='studio'?'immersive':'studio';await switchTo(page,other);await d.open(page);await resize(page,d);await d.close(page);const otherSaved=(await f.preferences()).arrangements[other].windowSizes;await switchTo(page,layout);
 await menu(page,'View','Arrange this layout');await page.getByRole('button',{name:"Reset this layout's arrangement",exact:true}).click();await expect.poll(async()=>(await f.preferences()).arrangements[layout].windowSizes).toEqual({});expect((await f.preferences()).arrangements[other].windowSizes).toEqual(otherSaved);expect(f.errors).toEqual([]);expect(f.scientific).toEqual([]);
});
