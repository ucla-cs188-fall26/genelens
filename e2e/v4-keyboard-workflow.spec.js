import {test,expect} from '@playwright/test';
import {applyAction} from '../shared/model.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {validateProjectBundle} from '../shared/import-format.js';

// Every UI action below uses keyboard events. Locators only observe the target;
// no locator.focus/click/fill or injected DOM selection substitutes for navigation.
async function tabTo(page,target){
  await expect(target).toBeVisible();
  for(let count=0;count<100;count++){
    if(await target.evaluate(node=>node===document.activeElement))return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`Keyboard target was unreachable within 100 Tab presses: ${await target.textContent()}`);
}
async function activate(page,target){await tabTo(page,target);await page.keyboard.press('Enter');}
async function enterText(page,target,text){await tabTo(page,target);await page.keyboard.press('ControlOrMeta+A');await page.keyboard.type(text);}
async function menuAction(page,menuName,action){
  const menu=page.locator('.studio-menu').filter({has:page.locator('summary').filter({hasText:new RegExp(`^${menuName}$`)})});
  await activate(page,menu.locator('summary'));
  await activate(page,menu.getByRole('button',{name:action,exact:true}));
}

for(const layout of ['studio','immersive'])test(`${layout}: keyboard-only search inspect pin highlight edit and undo`,async({page})=>{
  test.setTimeout(90000);
  const {user}=await (await page.request.post('/api/auth/guest',{data:{}})).json();
  let work=await (await page.request.post('/api/workspaces',{data:{name:'Keyboard-only synthetic journey'}})).json();
  const sequence='ACGT'.repeat(24),errors=[];
  // Reference-shaped synthetic data enters through an inert validated archive.
  // A live reference load must re-fetch trusted DNA, not accept fabricated bases.
  for(const [type,payload] of [['load',{genome:'hg38',chrom:'chr1',start:1000,sequence,source:'UCSC',tracks:[]}],['view',{center:1048,span:96,sceneLevel:'sequence',dockOpen:false}]]){
    const event={id:crypto.randomUUID(),revision:++work.revision,userId:user.id,time:Date.now(),type,payload};
    work.state=applyAction(work.state,event);work.events.push(event);
  }
  const archive=await createProjectArchive(work);validateProjectBundle(archive);expect(await verifyProjectArchive(archive)).toBe(true);
  const imported=await page.request.post('/api/workspaces/import',{data:archive});expect(imported.ok(),await imported.text()).toBe(true);work=await imported.json();
  // Deterministic reference services; actual workspace edits/undo use the server.
  await page.route('**/api/organisms',route=>route.fulfill({json:[{id:'hg38',name:'Human fixture'}]}));
  await page.route('**/api/genome/**',async route=>{
    const url=new URL(route.request().url());let data=[];
    if(url.pathname.endsWith('/chromosomes'))data=[{name:'chr1',size:248956422}];
    else if(url.pathname.endsWith('/chromosome-overview'))data={genome:'hg38',chrom:'chr1',genes:[],bins:[]};
    else if(url.pathname.endsWith('/search'))data=[{name:'Keyboard locus',chrom:'chr1',start:1040,end:1048}];
    await route.fulfill({json:data});
  });
  await page.route('**/api/region?**',route=>{const url=new URL(route.request().url()),start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));return route.fulfill({json:{genome:'hg38',chrom:'chr1',start,end,sequence:'A'.repeat(Math.max(0,end-start)),tracks:[],source:'SIMULATED'}});});
  await page.addInitScript(({userId,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+userId,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+userId,JSON.stringify({layout}));},{userId:user.id,id:work.id,layout});
  page.on('pageerror',error=>errors.push(error.message));
  const read=async()=>(await page.request.get(`/api/workspaces/${work.id}`)).json();
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  await page.keyboard.press('F3');const search=page.getByRole('combobox',{name:'Search genome',exact:true});await expect(search).toBeFocused();
  await page.keyboard.type('Keyboard locus');await expect(page.getByRole('option').filter({hasText:'Keyboard locus'})).toBeVisible();
  await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');await expect(search).toHaveValue('');
  expect((await read()).state.sequence).toBe(sequence);
  // Tab order includes the Search submit button, whose ordinary keys must not
  // also operate the viewport. Reach neutral viewport chrome using keys only.
  const viewport=page.getByLabel('3D genome viewport',{exact:true});
  await tabTo(page,viewport);await expect(viewport).toBeFocused();
  await page.keyboard.press('n');await expect(page.locator('aside.inspector.open')).toBeVisible();
  await page.keyboard.press('Escape');
  await menuAction(page,'Annotate','Pin between bases');
  const tools=page.getByRole('region',{name:'Exact genomic tools'});
  await enterText(page,tools.getByLabel('Pin boundary',{exact:true}),'12');
  await enterText(page,tools.getByLabel('Genomic annotation text',{exact:true}),'Keyboard boundary');
  await activate(page,tools.getByRole('button',{name:'Place pin',exact:true}));
  await expect.poll(async()=>(await read()).state.annotations.find(a=>a.label==='Keyboard boundary')?.start).toBe(12);
  await page.keyboard.press('Escape');await menuAction(page,'Annotate','Highlight interval');
  await activate(page,tools.locator('details.exact-precision > summary'));
  await expect(tools.locator('details.exact-precision')).toHaveAttribute('open','');
  await enterText(page,tools.getByLabel('Selection first base',{exact:true}),'5');
  await enterText(page,tools.getByLabel('Selection last base',{exact:true}),'8');
  await activate(page,tools.getByRole('button',{name:'Select exact interval',exact:true}));
  await enterText(page,tools.getByLabel('Genomic annotation text',{exact:true}),'Keyboard highlight');
  await activate(page,tools.getByRole('button',{name:'Save highlight',exact:true}));
  await expect.poll(async()=>{const a=(await read()).state.annotations.find(a=>a.label==='Keyboard highlight');return a&&[a.start,a.end];}).toEqual([4,8]);
  await page.keyboard.press('Escape');await menuAction(page,'Edit','Edit DNA directly');
  const lens=page.getByRole('region',{name:'Local sequence lens'}),editor=lens.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
  await expect(editor).toBeFocused();await page.keyboard.type('T');
  await expect.poll(async()=>(await read()).state.sequence).toBe(sequence.slice(0,4)+'T'+sequence.slice(8));
  await activate(page,lens.getByRole('button',{name:'Undo',exact:true}));
  await expect.poll(async()=>(await read()).state.sequence).toBe(sequence);
  expect((await read()).state.annotations.find(a=>a.label==='Keyboard boundary').start).toBe(12);
  expect(errors).toEqual([]);
});
