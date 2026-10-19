import {test,expect} from '@playwright/test';
import {PerspectiveCamera,Vector3,MathUtils} from 'three';
import {initialState,applyAction,replay} from '../shared/model.js';

const chromosomes=Array.from({length:24},(_,i)=>({name:`chr${i<22?i+1:i===22?'X':'Y'}`,size:250000000-i*4000000}));
async function fixture(page,level='genome'){
  await page.addInitScript(()=>localStorage.setItem('biolens:hints-dismissed','1'));
  const user={id:'popup-user',name:'Popup tester',color:'#66dfb1',guest:false};
  const initial={...initialState(),genome:'hg38',chrom:'chr1',start:1000,end:1120,sequence:'A'.repeat(120),reference:'A'.repeat(120),source:'UCSC'};
  initial.view={...initial.view,center:125000000,span:level==='genome'?500000000:250000000,sceneLevel:level,camera:null,dockOpen:false};
  const work={id:'popup-fixture',owner:user.id,name:'Popup fixture',initial,state:replay(initial,[]),revision:0,events:[],members:[user]};
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/api/**',async route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    let data=work;
    if(path==='/api/auth/me')data={user};
    else if(path==='/api/organisms')data=[{id:'hg38',name:'Human'}];
    else if(path==='/api/workspaces')data=[work];
    else if(path.endsWith('/chromosomes'))data=chromosomes;
    else if(path.endsWith('/chromosome-overview'))data={genome:'hg38',chrom:url.searchParams.get('chrom'),size:250000000,genes:[],bins:[]};
    else if(path.endsWith('/events')){
      const body=route.request().postDataJSON(),event={...body,revision:++work.revision,time:Date.now(),userId:user.id};
      work.events.push(event);work.state=applyAction(work.state,event);data={workspace:work,event};
    }else if(path.endsWith('/models'))data=[];
    await route.fulfill({json:data});
  });
  await page.goto('/');
  await expect(page.getByText(level==='genome'?/Reference chromosome atlas ·/:/Ctrl-click chromosome to explore/)).toBeVisible();
  return {work,errors};
}
async function point(page,level,world,dockOpen=false){
  const box=await page.locator('.scene canvas').boundingBox(),aspect=box.width/box.height;
  const distance=Math.max(level==='genome'?32:19,6.5/Math.tan(MathUtils.degToRad(18)),12.5/(Math.tan(MathUtils.degToRad(18))*aspect));
  const camera=new PerspectiveCamera(36,aspect,.1,1000);camera.position.set(0,.5,distance);camera.lookAt(0,0,0);camera.updateMatrixWorld();
  if(dockOpen)camera.setViewOffset(box.width,box.height,0,box.height*.28/2,box.width,box.height);
  const p=new Vector3(...world).project(camera);
  return {x:box.x+(p.x+1)*box.width/2,y:box.y+(1-p.y)*box.height/2};
}
function distanceToBox(p,b){return Math.hypot(Math.max(b.x-p.x,0,p.x-b.x-b.width),Math.max(b.y-p.y,0,p.y-b.y-b.height));}
async function insideScene(page,locator){
  const scene=await page.locator('.scene').boundingBox(),box=await locator.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(scene.x);expect(box.y).toBeGreaterThanOrEqual(scene.y+32);
  expect(box.x+box.width).toBeLessThanOrEqual(scene.x+scene.width+1);
  expect(box.y+box.height).toBeLessThanOrEqual(scene.y+scene.height-30);
  return box;
}

test('hover follows chromosome bodies across the atlas and does not block the cursor',async({page},testInfo)=>{
  const {errors}=await fixture(page);
  for(const index of [0,10,23]){
    const height=3*chromosomes[index].size/chromosomes[0].size;
    const p=await point(page,'genome',[((index%8)-3.5)*2.8,(1-Math.floor(index/8))*4.5+(3-height)/2,.9]);
    await page.mouse.move(p.x,p.y);
    const tooltip=page.getByRole('tooltip');
    await expect(tooltip.locator('strong')).toHaveText(chromosomes[index].name);
    const box=await insideScene(page,tooltip);
    expect(box.width).toBeLessThanOrEqual(282);
    expect(distanceToBox(p,box)).toBeLessThan(45);
    expect(await tooltip.evaluate(node=>getComputedStyle(node).pointerEvents)).toBe('none');
  }
  await page.screenshot({path:testInfo.outputPath('chromosome-hover.png')});
  expect(errors).toEqual([]);
});

test('atlas click cards tether to the picked chromosome, including label clicks',async({page},testInfo)=>{
  const {work,errors}=await fixture(page),span=work.state.view.span;
  for(const index of [0,10]){
    const height=3*chromosomes[index].size/chromosomes[0].size;
    const p=await point(page,'genome',[((index%8)-3.5)*2.8,(1-Math.floor(index/8))*4.5+(3-height)/2,.9]);
    await page.mouse.click(p.x,p.y);
    const card=page.getByRole('article',{name:'Anchored feature details'});
    await expect(card.locator('header strong')).toHaveText(chromosomes[index].name);
    const box=await insideScene(page,card);
    expect(distanceToBox(p,box)).toBeLessThan(45);
    const scene=await page.locator('.scene canvas').boundingBox();
    const tether=page.locator('[data-scene-html-portal] svg line').last();
    expect(Math.abs(Number(await tether.getAttribute('x1'))-(p.x-scene.x))).toBeLessThan(3);
    expect(Math.abs(Number(await tether.getAttribute('y1'))-(p.y-scene.y))).toBeLessThan(3);
    await card.getByRole('button',{name:'Close feature card'}).click();
    const closeInspector=page.getByRole('button',{name:'Close inspector'});
    if(await closeInspector.isVisible())await closeInspector.click();
  }
  const label=page.getByRole('button',{name:'Select chr18',exact:true}),labelBox=await label.boundingBox();
  await label.click();
  const card=page.getByRole('article',{name:'Anchored feature details'});
  await expect(card.locator('header strong')).toHaveText('chr18');
  const cardBox=await insideScene(page,card);
  expect(distanceToBox({x:labelBox.x+labelBox.width/2,y:labelBox.y+labelBox.height/2},cardBox)).toBeLessThan(100);
  expect(work.state.view.span).toBe(span);expect(work.state.chrom).toBe('chr1');
  await page.screenshot({path:testInfo.outputPath('chromosome-popup.png')});
  expect(errors).toEqual([]);
});

test('chromosome rod cards stay by the picked locus and above the open sequence dock',async({page})=>{
  const {errors}=await fixture(page,'chromosome');
  await page.getByRole('button',{name:'Toggle sequence dock',exact:true}).click();
  const p=await point(page,'chromosome',[-6,0,.45],true);
  await page.mouse.click(p.x,p.y);
  const card=page.getByRole('article',{name:'Anchored feature details'});
  await expect(card.locator('header strong')).toHaveText('chr1');
  const box=await insideScene(page,card),dock=await page.locator('.studio-bottom-dock').boundingBox();
  expect(box.y+box.height).toBeLessThanOrEqual(dock.y-5);
  expect(distanceToBox(p,box)).toBeLessThan(120);
  expect(errors).toEqual([]);
});
