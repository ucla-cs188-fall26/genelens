import {test,expect} from '@playwright/test';

test('mobile Studio dock and workspace strip expose overflow controls by native wheel and Tab',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();
  let work=await(await page.request.post('/api/workspaces',{data:{name:'Mobile scroll access fixture'}})).json();
  for(const [type,payload] of [['load',{genome:'custom',chrom:'mobile-scroll',start:0,sequence:'ACGT'.repeat(30),source:'SIMULATED',tracks:[]}],['view',{center:60,span:72,sceneLevel:'sequence',dockOpen:true,dockHeight:28}]]){
    const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok()).toBeTruthy();work=(await response.json()).workspace;
  }
  await page.addInitScript(({userId,id})=>{
    localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:id}));
    localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:'studio',arrangements:{studio:{dockOpen:true,dockHeight:28},immersive:{dockOpen:true,dockHeight:28}}}));
  },{userId:user.id,id:work.id});
  const errors=[],scientific=[],commands=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(request.method()!=='POST')return;const path=new URL(request.url()).pathname;
    if(/\/optimize\/|\/research\/(rare|tissue|nanopore)$|\/train$|\/generate$|\/alphafold\/(jobs|similarity)$/.test(path))scientific.push(path);
    if(path===`/api/workspaces/${work.id}/events`)commands.push(request.postDataJSON().type);
  });
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout','studio');
  await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  const dock=page.locator('.studio-bottom-dock'),editor=dock.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
  await expect(editor).toBeVisible();
  await expect.poll(()=>dock.evaluate(node=>node.scrollHeight>node.clientHeight)).toBe(true);
  const bounds=await dock.boundingBox();await page.mouse.move(bounds.x+bounds.width-8,bounds.y+12);await page.mouse.wheel(0,350);
  await expect.poll(()=>dock.evaluate(node=>node.scrollTop)).toBeGreaterThan(0);
  // Focus enters from the native textarea; subsequent steps are real Tab keys,
  // not scrollIntoView/evaluate-focus on the controls being tested.
  await editor.focus();
  await page.keyboard.press('Home');await page.keyboard.press('Shift+ArrowRight');
  const controls=[dock.getByRole('textbox',{name:'Name highlighted DNA annotation'}),dock.getByRole('button',{name:'Annotate highlight',exact:true}),dock.getByRole('button',{name:'Undo',exact:true}),dock.getByRole('button',{name:'Redo',exact:true})];
  async function centerInsideScrollViewport(locator,selector){return locator.evaluate((node,selector)=>{const outer=node.closest(selector),rect=node.getBoundingClientRect(),clip=outer.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2;return x>=clip.left&&x<=clip.right&&y>=clip.top&&y<=clip.bottom&&x>=0&&x<=innerWidth&&y>=0&&y<=innerHeight;},selector);}
  for(const control of controls){await expect(control).toBeEnabled();await page.keyboard.press('Tab');await expect(control).toBeFocused();await expect.poll(()=>centerInsideScrollViewport(control,'.studio-bottom-dock')).toBe(true);}
  // Native horizontal wheel, then keyboard-only traversal of all workspace
  // buttons. We inspect focus visibility without activating scientific tools.
  const strip=page.locator('.studio-modebar'),modes=page.getByRole('navigation',{name:'Workspace modes'}),buttons=modes.getByRole('button');
  await expect.poll(()=>strip.evaluate(node=>node.scrollWidth>node.clientWidth)).toBe(true);
  const stripBounds=await strip.boundingBox();await page.mouse.move(stripBounds.x+stripBounds.width/2,stripBounds.y+stripBounds.height/2);await page.mouse.wheel(600,0);
  await expect.poll(()=>strip.evaluate(node=>node.scrollLeft)).toBeGreaterThan(0);
  await buttons.first().focus();
  for(let i=0;i<await buttons.count();i++){
    if(i)await page.keyboard.press('Tab');
    await expect(buttons.nth(i)).toBeFocused();await expect.poll(()=>centerInsideScrollViewport(buttons.nth(i),'.studio-modebar')).toBe(true);
  }
  const current=await(await page.request.get(`/api/workspaces/${work.id}`)).json();
  expect(current.state.sequence).toBe(work.state.sequence);
  expect(commands.filter(type=>['edit','batch','annotation','analysis','research'].includes(type))).toEqual([]);
  expect(scientific).toEqual([]);expect(errors).toEqual([]);
  // This desktop Chromium viewport test proves wheel/keyboard access only.
  // No synthetic dispatch or claim of real touchscreen panning is included.
});
