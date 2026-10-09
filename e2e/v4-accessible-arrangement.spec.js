import {test,expect} from '@playwright/test';

async function setup(page,layout){
  const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();
  let work=await(await page.request.post('/api/workspaces',{data:{name:'Accessible arrangement fixture'}})).json();
  const sequence='ACGT'.repeat(24),tracks=[{id:'arrangement-signal',kind:'signal',type:'bigWig',source:'User import',units:'counts',features:[{id:'record',name:'Arrangement observation',start:35,end:60,value:1}]}];
  for(const [type,payload] of [['load',{genome:'custom',chrom:'arrangement',start:0,sequence,source:'SIMULATED',tracks}],['view',{center:48,span:72,sceneLevel:'sequence',dockOpen:true,camera:null}]]){const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok()).toBeTruthy();work=(await response.json()).workspace;}
  const pinned=[{key:'arrangement-comparison',record:{...tracks[0].features[0],kind:'Signal',track:tracks[0].id,genome:'custom',chrom:'arrangement'},position:[0,-2,0],anchorCoordinate:48,assembly:'custom',chrom:'arrangement'}];
  await page.addInitScript(({id,workId,layout,pinned})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+id,JSON.stringify({workspaceId:workId}));const key='biolens:layout:'+id;if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true,pinnedCards:pinned},immersive:{dockOpen:true,pinnedCards:pinned}}}));},{id:user.id,workId:work.id,layout,pinned});
  const mutations=[],scientific=[],errors=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()!=='POST')return;const path=new URL(request.url()).pathname;if(path===`/api/workspaces/${work.id}/events`)mutations.push(request.postDataJSON());if(/\/optimize\/|\/research\/(rare|tissue|nanopore)$|\/train$|\/generate$|\/alphafold\/(jobs|similarity)$/.test(path))scientific.push(path);});
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout.toLowerCase());
  const preferences=()=>page.evaluate(id=>JSON.parse(localStorage.getItem('biolens:layout:'+id)),user.id);
  return {preferences,mutations,scientific,errors,work,read:async()=>(await page.request.get(`/api/workspaces/${work.id}`)).json()};
}
async function switchLayout(page,layout){await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout.toLowerCase());}
async function unchanged(f){expect(f.mutations).toEqual([]);expect(f.scientific).toEqual([]);expect(f.errors).toEqual([]);const final=await f.read();expect(final.state).toEqual(f.work.state);expect(final.events).toEqual(f.work.events);}

for(const layout of ['Studio','Immersive'])test(`${layout}: feature card keyboard and click positioning survives layout switches without mutations`,async({page})=>{
  const f=await setup(page,layout),card=page.getByRole('article',{name:'Pinned comparison details',exact:true});await expect(card).toContainText('Arrangement observation');
  const handle=card.getByRole('button',{name:'Move feature card',exact:true}),before=await card.boundingBox();
  // Move toward viewport interior so the exact delta is not clipped by bounds.
  const direction=before.x<720?1:-1,key=direction===1?'ArrowRight':'ArrowLeft';
  await handle.focus();await page.keyboard.press(key);await expect.poll(async()=>Math.round((await card.boundingBox()).x-before.x)).toBe(direction*10);
  const afterKey=await card.boundingBox();await page.keyboard.press('Shift+'+key);await expect.poll(async()=>Math.round((await card.boundingBox()).x-afterKey.x)).toBe(direction);
  await card.getByText('Position controls',{exact:true}).click();
  const beforeClick=await card.boundingBox();await card.getByRole('button',{name:direction===1?'Move card right':'Move card left',exact:true}).click();await expect.poll(async()=>Math.round((await card.boundingBox()).x-beforeClick.x)).toBe(direction*10);
  const savedX=(await card.boundingBox()).x;
  const arrangement=(await f.preferences()).arrangements[layout.toLowerCase()],position=structuredClone(arrangement.cardPositions);expect(Object.keys(position)).toHaveLength(1);
  await switchLayout(page,layout==='Studio'?'Immersive':'Studio');await expect(card).toBeVisible();await expect(card.getByRole('button',{name:'Automatic placement',exact:true})).toHaveCount(0);
  await switchLayout(page,layout);await expect(card.getByRole('button',{name:'Automatic placement',exact:true})).toBeVisible();expect((await f.preferences()).arrangements[layout.toLowerCase()].cardPositions).toEqual(position);await expect.poll(async()=>Math.abs((await card.boundingBox()).x-savedX)).toBeLessThan(1);
  await page.reload();await expect(card).toBeVisible();expect((await f.preferences()).arrangements[layout.toLowerCase()].cardPositions).toEqual(position);await expect.poll(async()=>Math.abs((await card.boundingBox()).x-savedX)).toBeLessThan(1);await unchanged(f);
});

for(const layout of ['Studio','Immersive'])test(`${layout}: desktop dock stays clear of visible 600px and 240px inspectors`,async({page})=>{
  const f=await setup(page,layout);await page.getByRole('button',{name:'Toggle properties',exact:true}).click();const inspector=page.locator('aside.inspector.open'),dock=page.locator('.studio-bottom-dock');await expect(inspector).toBeVisible();await expect(dock).toBeVisible();
  for(const width of [600,240]){
    await page.locator('.studio-menu > summary').filter({hasText:/^View$/}).click();await page.getByRole('button',{name:'Arrange this layout',exact:true}).click();const dialog=page.getByRole('dialog',{name:/^Arrange .* layout$/});await dialog.getByRole('spinbutton',{name:/Properties width/}).fill(String(width));await dialog.getByRole('button',{name:/Close/}).click();
    await expect.poll(async()=>Math.round((await inspector.boundingBox()).width)).toBe(width);
    await expect.poll(async()=>{const a=await dock.boundingBox(),b=await inspector.boundingBox();return a.x+a.width<=b.x;}).toBe(true);
    await expect(dock.getByRole('textbox',{name:'Edit DNA bases directly',exact:true})).toBeVisible();
  }
  await unchanged(f);
});
