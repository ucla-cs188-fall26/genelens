import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';

async function fixture(page,{newUser=false}={}){
  const user={id:'layout-user',name:'Layout tester',color:'#66dfb1'};
  const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'sequence',start:0,sequence:'ACGT'.repeat(30),source:'Custom',tracks:[]}});
  state.view={...state.view,span:72,center:60,sceneLevel:'sequence',dockOpen:true};
  const work={id:'layout-document',owner:user.id,name:'Layout document',state,initial:structuredClone(state),events:[],revision:0,members:[user]};
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>localStorage.setItem('biolens:hints-dismissed','1'));
  await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname;let data=work;
    if(path==='/api/auth/me')data={user:newUser?null:user};
    else if(path==='/api/auth/guest')data={user};
    else if(path==='/api/organisms')data=[];
    else if(path==='/api/workspaces')data=[work];
    else if(path.endsWith('/chromosomes'))data=[];
    else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};
    else if(path.endsWith('/events')){const body=route.request().postDataJSON(),event={...body,revision:++work.revision,userId:user.id,time:Date.now()};work.events.push(event);work.state=applyAction(work.state,event);data={workspace:work,event};}
    else if(path.endsWith('/models')||path.includes('/alphafold/'))data=[];
    else if(path.includes('/search'))data=[];
    await route.fulfill({json:data});
  });
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  return {work,errors};
}
const switcher=page=>page.getByRole('group',{name:'Workspace layout'});
const painted=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));

test('window resize controls support keyboard and pointer while preserving document state',async({page})=>{
  const {work,errors}=await fixture(page),before=JSON.stringify(work.state),events=work.events.length;
  await page.getByRole('button',{name:'Toggle properties',exact:true}).click();
  const resize=page.getByRole('button',{name:'Resize properties',exact:true}),inspector=page.locator('.inspector.open');
  await expect(resize).toBeVisible();
  const initial=(await inspector.boundingBox()).width;
  await resize.focus();await resize.press('Shift+ArrowRight');
  await expect.poll(async()=>Math.round((await inspector.boundingBox()).width)).toBe(Math.round(initial+40));
  const box=await resize.boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();await page.mouse.move(box.x+box.width/2-30,box.y+box.height/2+20);await page.mouse.up();
  await expect.poll(async()=>Math.round((await inspector.boundingBox()).width)).toBe(Math.round(initial+70));
  await page.reload();await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  await expect.poll(async()=>Math.round((await inspector.boundingBox()).width)).toBe(Math.round(initial+70));
  await switcher(page).getByRole('button',{name:'Immersive',exact:true}).click();
  await page.getByRole('button',{name:'Toggle properties',exact:true}).click();
  await expect.poll(async()=>Math.round((await inspector.boundingBox()).width)).toBe(290);
  await page.locator('.studio-menu > summary').filter({hasText:/^View$/}).click();
  await page.getByRole('button',{name:'Arrange this layout',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Arrange immersive layout'}),dialogResize=dialog.getByRole('button',{name:'Resize Arrange immersive layout',exact:true});
  const dialogWidth=(await dialog.boundingBox()).width;
  await dialogResize.focus();await dialogResize.press('ArrowRight');
  await expect.poll(async()=>Math.round((await dialog.boundingBox()).width)).toBe(Math.round(dialogWidth+10));
  expect(work.events.length).toBe(events);expect(JSON.stringify(work.state)).toBe(before);expect(errors).toEqual([]);
});

test('both layouts react to live OS reduced-motion changes without document commands',async({page})=>{
  await page.emulateMedia({reducedMotion:'no-preference'});
  const {work,errors}=await fixture(page),before=work.events.length;
  const app=page.locator('[data-layout]'),canvas=await page.locator('.scene canvas').elementHandle();
  for(const layout of ['Studio','Immersive']){
    await switcher(page).getByRole('button',{name:layout,exact:true}).click();
    await page.emulateMedia({reducedMotion:'reduce'});
    await expect(app).toHaveAttribute('data-reduced-motion','true');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await expect(app).toHaveAttribute('data-reduced-motion','false');
    expect(await canvas.evaluate(node=>node===document.querySelector('.scene canvas'))).toBe(true);
  }
  expect(work.events.length).toBe(before);expect(errors).toEqual([]);
});

test('layout-specific panel widths and shelf arrangement survive reload without document events',async({page})=>{
  const {work,errors}=await fixture(page),before=work.events.length;
  async function arrange(){
    await page.locator('.studio-menu > summary').filter({hasText:/^View$/}).click();
    await page.getByRole('button',{name:'Arrange this layout',exact:true}).click();
    return page.getByRole('dialog',{name:/^Arrange .* layout$/});
  }
  const studio=await arrange();
  await studio.getByRole('spinbutton',{name:/Properties width/}).fill('410');
  await studio.getByRole('spinbutton',{name:/Tool panel width/}).fill('780');
  await studio.getByRole('combobox',{name:/Tool shelf density/}).selectOption('compact');
  await studio.getByRole('button',{name:'Move Highlight interval earlier',exact:true}).click();
  await studio.getByRole('button',{name:/Close/}).click();
  const rail=page.getByRole('toolbar',{name:'Viewport tools'}),app=page.locator('[data-layout]');
  await expect(rail).toHaveAttribute('data-density','compact');
  await expect.poll(()=>app.evaluate(node=>node.style.getPropertyValue('--inspector-width'))).toBe('410px');
  await expect(rail.getByRole('button').nth(2)).toHaveAttribute('aria-label','Highlight interval');
  await switcher(page).getByRole('button',{name:'Immersive',exact:true}).click();
  await expect(rail).toHaveAttribute('data-density','comfortable');
  await expect.poll(()=>app.evaluate(node=>node.style.getPropertyValue('--inspector-width'))).toBe('290px');
  const immersive=await arrange();
  await immersive.getByRole('spinbutton',{name:/Properties width/}).fill('330');
  await immersive.getByRole('button',{name:/Close/}).click();
  await page.reload();
  await expect.poll(()=>app.evaluate(node=>node.style.getPropertyValue('--inspector-width'))).toBe('330px');
  await switcher(page).getByRole('button',{name:'Studio',exact:true}).click();
  await expect(rail).toHaveAttribute('data-density','compact');
  await expect.poll(()=>app.evaluate(node=>node.style.getPropertyValue('--tools-width'))).toBe('780px');
  await expect(rail.getByRole('button').nth(2)).toHaveAttribute('aria-label','Highlight interval');
  expect(work.events.length).toBe(before);expect(errors).toEqual([]);
});
test('existing user retains Studio; layout changes reuse canvas and create no document events',async({page})=>{
  const {work,errors}=await fixture(page);
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout','studio');
  await expect(switcher(page).getByRole('button',{name:'Studio',exact:true})).toHaveAttribute('aria-pressed','true');
  await painted(page);await page.screenshot({path:'artifacts/v4-studio-desktop.png'});
  const canvas=await page.locator('.scene canvas').elementHandle();
  const before=work.events.length;
  await switcher(page).getByRole('button',{name:'Immersive',exact:true}).click();
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout','immersive');
  await expect(switcher(page).getByRole('button',{name:'Immersive',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(switcher(page).getByRole('button',{name:'Studio',exact:true})).toHaveAttribute('aria-pressed','false');
  await painted(page);await page.screenshot({path:'artifacts/v4-immersive-desktop.png'});
  expect(await canvas.evaluate(node=>node===document.querySelector('.scene canvas'))).toBe(true);
  await switcher(page).getByRole('button',{name:'Studio',exact:true}).click();
  expect(work.events.length).toBe(before);
  expect(work.state.sequence).toBe('ACGT'.repeat(30));expect(errors).toEqual([]);
  await page.setViewportSize({width:390,height:844});
  await expect(switcher(page).getByRole('button',{name:'Studio',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(switcher(page).getByRole('button',{name:'Immersive',exact:true})).toBeVisible();
  await painted(page);await page.screenshot({path:'artifacts/v4-studio-mobile.png'});
  await switcher(page).getByRole('button',{name:'Immersive',exact:true}).click();
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout','immersive');
  await expect(switcher(page).getByRole('button',{name:'Immersive',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(switcher(page).getByRole('button',{name:'Studio',exact:true})).toHaveAttribute('aria-pressed','false');
  await painted(page);await page.screenshot({path:'artifacts/v4-immersive-mobile.png'});
});
test('new users start Immersive and explicit preference survives reload',async({page})=>{
  await fixture(page,{newUser:true});await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout','immersive');
  await page.reload();await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout','immersive');
  await switcher(page).getByRole('button',{name:'Studio',exact:true}).click();
  await page.reload();await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout','studio');
});
test('layout requests wait for text composition and preserve input node, text and selection',async({page})=>{
  const {errors}=await fixture(page);
  const input=page.getByRole('combobox',{name:'Search genome'});
  await input.fill('draft query');await input.focus();
  await input.evaluate(node=>{node.setSelectionRange(2,5);node.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));});
  await switcher(page).getByRole('button',{name:'Immersive',exact:true}).click();
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout','studio');
  await expect(page.getByText(/Finish the active gesture/)).toBeVisible();
  await input.dispatchEvent('compositionend');
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout','immersive');
  await expect(input).toHaveValue('draft query');await expect(input).toBeFocused();
  expect(await input.evaluate(node=>[node.selectionStart,node.selectionEnd])).toEqual([2,5]);expect(errors).toEqual([]);
});
test('latest layout request waits for pointer cancellation and preserves separate dock preferences',async({page})=>{
  await fixture(page);
  await page.getByLabel('Conventional browser height').fill('40');
  await page.locator('.scene canvas').dispatchEvent('pointerdown',{pointerId:42,button:2,buttons:2});
  await switcher(page).getByRole('button',{name:'Immersive',exact:true}).evaluate(node=>node.click());
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout','studio');
  await page.locator('.scene canvas').dispatchEvent('pointercancel',{pointerId:42});
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout','immersive');
  await expect(page.locator('.studio-bottom-dock')).toBeHidden();
  await switcher(page).getByRole('button',{name:'Studio',exact:true}).click();
  await expect(page.getByLabel('Conventional browser height')).toHaveValue('40');
});
test('both layouts retain native editor identity and field selection',async({page})=>{
  await fixture(page);
  const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
  await expect(editor).toBeVisible();
  const node=await editor.elementHandle();await editor.focus();
  await editor.evaluate(input=>input.setSelectionRange(3,7));
  await switcher(page).getByRole('button',{name:'Immersive',exact:true}).click();
  await page.getByRole('button',{name:'Toggle sequence dock',exact:true}).click();
  expect(await node.evaluate(input=>input===document.querySelector('[aria-label="Edit DNA bases directly"]'))).toBe(true);
  expect(await editor.evaluate(input=>[input.selectionStart,input.selectionEnd])).toEqual([3,7]);
});
