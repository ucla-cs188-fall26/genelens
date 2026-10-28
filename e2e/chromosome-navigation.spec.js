import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER,OVERVIEW_SHAPE_HEADER,ACTION_ACK_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {captureEventAck} from '../server/workspace-ack.js';
import {chooseNavigationInput} from './helpers/navigation-input-profile.js';
import { test, expect } from '@playwright/test';
import { PerspectiveCamera, Vector3, MathUtils } from 'three';
import { initialState, applyAction, replay, inverseAction } from '../shared/model.js';

const sizes = [248956422,242193529,198295559,190214555,181538259,170805979,159345973,145138636,138394717,133797422,135086622,133275309,114364328,107043718,101991189,90338345,83257441,80373285,58617616,64444167,46709983,50818468,156040895,57227415];
const chromosomes = sizes.map((size,index)=>({name:`chr${index<22?index+1:index===22?'X':'Y'}`,size}));
const chr11 = chromosomes[10];

async function fixture(page, highlighted=false, options={}) {
  page.setDefaultTimeout(20000);
  const user={id:'atlas-tester',name:'Atlas tester',color:'#66dfb1',guest:false};
  const initial={...initialState(),genome:'hg38',chrom:'chr1',start:1000,end:1120,sequence:'A'.repeat(120),reference:'A'.repeat(120),source:'UCSC'};
  initial.view={...initial.view,center:sizes[0]/2,span:sizes[0]*2,sceneLevel:'genome',dockOpen:false,camera:null};
  if(highlighted)initial.annotations=[{id:'chr11-highlight',kind:'highlight',label:'Chromosome 11 highlight',color:'#f3b776',start:0,end:1,anchor:{domain:'reference',kind:'interval',assembly:'hg38',contig:'chr11',start:0,end:chr11.size}}];
  const work={id:'atlas-fixture',name:'Atlas fixture',initial,state:replay(initial,[]),revision:0,events:[],members:[user]};
  const works = [work];
  const errors=[],regionRequests=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/api/**',async route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    let data;
    if(path==='/api/auth/me')data={user};
    else if(path==='/api/organisms')data=[{id:'hg38',name:'Human'}];
    else if(path==='/api/workspaces' && route.request().method()==='POST') {
      const nextInitial = initialState();
      data = { ...work, id: `new-construct-${works.length}`, name: route.request().postDataJSON().name, initial: nextInitial, state: nextInitial, revision: 0, events: [] };
      works.push(data);
    }
    else if(path==='/api/workspaces')data=works;
    else if(path.endsWith('/chromosomes'))data=chromosomes;
    else if(path.endsWith('/chromosome-overview'))data={genome:'hg38',chrom:url.searchParams.get('chrom')||work.state.chrom,size:chr11.size,genes:[],bins:[]};
    else if(path==='/api/region'){
      const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));
      regionRequests.push({chrom:url.searchParams.get('chrom'),start,end});
      data={genome:'hg38',chrom:url.searchParams.get('chrom'),start,end,sequence:'C'.repeat(Math.min(100000,Math.max(0,end-start))),source:'UCSC',tracks:[],warnings:[]};
    }else if(path.endsWith('/events')){
      const body=route.request().postDataJSON();
      if(body.type==='browse'&&options.beforeBrowse){
        const fail=await options.beforeBrowse(body);
        if(fail){await route.fulfill({status:500,json:{error:'Navigation save failed'}});return;}
      }
      const target = works.find(item => path.includes(`/workspaces/${item.id}/`)) || work;
      const event={id:body.id,type:body.type,payload:body.payload,revision:target.revision+1,time:Date.now(),userId:user.id,userName:user.name,color:user.color};
      event.inverse=inverseAction(target.state,event);target.events.push(event);target.state=applyAction(target.state,event);target.revision=event.revision;target.updatedAt=event.time;data=captureEventAck(target,event,body.compact===true,value=>value);
    }else if(path.endsWith('/models') || path.endsWith('/alphafold/jobs') || path.endsWith('/alphafold/similarity'))data=[];
    else data=works.find(item => path === `/api/workspaces/${item.id}`) || work;
    const request=route.request(),ownedAction=['view-v1','selection-v1'].includes(request.headers()['x-biolens-owned-action']);
    const header=request.method()==='GET'&&works.some(item=>path===`/api/workspaces/${item.id}`)?WORKSPACE_SHAPE_HEADER:request.method()==='GET'&&path.endsWith('/chromosome-overview')?OVERVIEW_SHAPE_HEADER:request.method()==='POST'&&path.endsWith('/events')&&ownedAction?ACTION_ACK_SHAPE_HEADER:null;
    if(header){const body=JSON.stringify(data);return route.fulfill({body,contentType:'application/json',headers:{[header]:JSON.stringify(workspaceJSONShape(body))}});}
    await route.fulfill({json:data});
  });
  await page.goto('/');
  await expect(page.getByText(/Reference chromosome atlas ·/)).toBeVisible();
  await expect(page.locator('.save-state')).not.toContainText('Syncing');
  return {work,works,errors,regionRequests};
}

async function screenPoint(page,level,point){
  const box=await page.locator('.scene canvas').boundingBox(),aspect=box.width/box.height;
  const distance=Math.max(level==='genome'?32:19,6.5/Math.tan(MathUtils.degToRad(18)),12.5/(Math.tan(MathUtils.degToRad(18))*aspect));
  const camera=new PerspectiveCamera(36,aspect,.1,1000);camera.position.set(0,.5,distance);camera.lookAt(0,0,0);camera.updateMatrixWorld();
  const p=new Vector3(...point).project(camera);
  return {x:box.x+(p.x+1)*box.width/2,y:box.y+(1-p.y)*box.height/2};
}
async function clickPoint(page,level,point,ctrl=false){
  const p=await screenPoint(page,level,point);
  if(ctrl)await page.keyboard.down('Control');
  await page.mouse.click(p.x,p.y);
  if(ctrl)await page.keyboard.up('Control');
}
const chr11Body=[-4.2,(3-3*chr11.size/sizes[0])/2,.9];

for (const target of ['body', 'label', 'highlight']) test(`wheel zoom into atlas ${target} opens the pointed chromosome before save completes`,async({page})=>{
  let release,received=false;
  const gate=new Promise(resolve=>{release=resolve;});
  const {work,errors}=await fixture(page,target==='highlight',{beforeBrowse:async()=>{received=true;await gate;}});
  await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await chooseNavigationInput(page,'mouse');
  if(target==='label')await page.getByRole('button',{name:'Select chr11',exact:true}).hover();
  else {const point=await screenPoint(page,'genome',chr11Body);await page.mouse.move(point.x,point.y);}
  const scrollBefore=await page.evaluate(()=>window.scrollY);
  try {
    await page.mouse.wheel(0,-100);
    await expect(page.locator('.scene strong').filter({hasText:/^chr11$/})).toBeVisible({timeout:1500});
    await expect.poll(()=>received).toBe(true);
    expect(work.state.chrom).toBe('chr1');
  } finally {release();}
  await expect.poll(()=>work.state.browseLocation?.chrom).toBe('chr11');
  await expect(page.locator('.save-state')).not.toContainText('Syncing');
  expect(work.state.view.sceneLevel).toBe('chromosome');
  expect(work.state.view.span).toBe(chr11.size);
  expect(work.events.filter(event=>event.type==='browse')).toHaveLength(1);
  expect(await page.evaluate(()=>window.scrollY)).toBe(scrollBefore);
  expect(errors).toEqual([]);
});

test('atlas zoom out and empty-space zoom do not select a hovered chromosome',async({page})=>{
  const {work}=await fixture(page),span=work.state.view.span;
  await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  const point=await screenPoint(page,'genome',chr11Body);
  await page.mouse.move(point.x,point.y);await page.mouse.wheel(0,100);
  await expect.poll(()=>work.state.view.span).toBeGreaterThan(span);
  const expanded=work.state.view.span;
  const blank=await screenPoint(page,'genome',[0,8,0]);
  await page.mouse.move(blank.x,blank.y);await page.mouse.wheel(0,-20);
  await expect.poll(()=>work.state.view.span).toBeLessThan(expanded);
  expect(work.state.chrom).toBe('chr1');
  expect(work.events.some(event=>event.type==='load')).toBe(false);
});

test('atlas ordinary chromosome inspection preserves scale; explicit Focus switches to the inspected chromosome',async({page})=>{
  const {work,errors}=await fixture(page),span=work.state.view.span;
  await clickPoint(page,'genome',chr11Body);
  const card=page.getByRole('article',{name:'Anchored feature details'});
  await expect(card.locator('header strong')).toHaveText('chr11');
  expect(work.state.chrom).toBe('chr1');expect(work.state.view.span).toBe(span);
  expect(work.events.some(event=>event.type==='load')).toBe(false);
  await card.getByRole('button',{name:/^(Focus|Open chromosome)$/}).click();
  await expect.poll(()=>work.state.browseLocation?.chrom).toBe('chr11');
  await expect.poll(()=>work.state.view.sceneLevel).toBe('chromosome');
  expect(work.state.view.camera).toBeNull();
  expect(errors).toEqual([]);
});

test('chromosome shell appears before a delayed save, without old DNA or duplicate framing saves',async({page},testInfo)=>{
  let release,received=false;
  const gate=new Promise(resolve=>{release=resolve;});
  const {work,regionRequests}=await fixture(page,false,{beforeBrowse:async()=>{received=true;await gate;}});
  const clickStarted=Date.now();
  await page.getByRole('button',{name:'Select chr11',exact:true}).click({modifiers:['Control']});
  try {
    await expect(page.getByText(/Ctrl-click chromosome to explore/)).toBeVisible({timeout:1500});
    await expect(page.locator('.scene strong').filter({hasText:/^chr11$/})).toBeVisible();
    const visibleAfterMs=Date.now()-clickStarted;
    console.log(`Chromosome Ctrl-click to visible shell: ${visibleAfterMs} ms (save still blocked)`);
    await testInfo.attach('chromosome-switch-latency',{body:JSON.stringify({visibleAfterMs,saveBlocked:true}),contentType:'application/json'});
    expect(visibleAfterMs).toBeLessThan(1500);
    await expect.poll(()=>received).toBe(true);
    expect(work.state.chrom).toBe('chr1');
    // Background motif halos may finish for the original chr1 context. Broad
    // chromosome navigation itself must not request the destination DNA.
    expect(regionRequests.filter(request=>request.chrom==='chr11')).toEqual([]);
    await expect(page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true})).toBeHidden();
  } finally {release();}
  await expect.poll(()=>work.state.browseLocation?.chrom).toBe('chr11');
  await expect(page.locator('.save-state')).not.toContainText('Syncing');
  expect(work.events.filter(event=>event.type==='browse')).toHaveLength(1);
  expect(work.events.filter(event=>event.type==='browse')[0].payload.view.sceneLevel).toBe('chromosome');
  expect(work.events.some(event=>event.type==='view'&&event.payload.span===chr11.size)).toBe(false);
});

test('latest chromosome wins when a previous chromosome save is still pending',async({page})=>{
  let release,received=false;
  const gate=new Promise(resolve=>{release=resolve;});
  const {work}=await fixture(page,false,{beforeBrowse:async body=>{if(body.payload.chrom==='chr11'){received=true;await gate;}}});
  await page.getByRole('button',{name:'Select chr11',exact:true}).click({modifiers:['Control']});
  try {
    await expect.poll(()=>received).toBe(true);
    await page.locator('.lod-switch').getByRole('button',{name:'Genome',exact:true}).click();
    await page.getByRole('button',{name:'Select chr2',exact:true}).click({modifiers:['Control']});
    await expect(page.locator('.scene strong').filter({hasText:/^chr2$/})).toBeVisible({timeout:1500});
    expect(work.state.chrom).toBe('chr1');
  } finally {release();}
  await expect.poll(()=>work.state.browseLocation?.chrom).toBe('chr2');
  await expect(page.locator('.save-state')).not.toContainText('Syncing');
  await expect(page.locator('.scene strong').filter({hasText:/^chr2$/})).toBeVisible();
  expect(work.state.view.span).toBe(sizes[1]);
});

test('failed chromosome save rolls back the preview without losing opened DNA',async({page})=>{
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  const {work}=await fixture(page,false,{beforeBrowse:async()=>{await gate;return true;}});
  await page.getByRole('button',{name:'Select chr11',exact:true}).click({modifiers:['Control']});
  try {await expect(page.getByText(/Ctrl-click chromosome to explore/)).toBeVisible({timeout:1500});}
  finally {release();}
  await expect(page.getByText(/Reference chromosome atlas ·/)).toBeVisible();
  await expect(page.getByText('Navigation save failed',{exact:true})).toBeVisible();
  expect(work.state.chrom).toBe('chr1');
  expect(work.state.sequence).toBe('A'.repeat(120));
  expect(work.events.some(event=>event.type==='load')).toBe(false);
});

test('Ctrl-click browses reference DNA and explicit opening creates a separate editable construct',async({page})=>{
  const {work,works,errors,regionRequests}=await fixture(page);
  await clickPoint(page,'genome',chr11Body,true);
  await expect.poll(()=>work.state.browseLocation?.chrom).toBe('chr11');
  await expect.poll(()=>work.state.view.sceneLevel).toBe('chromosome');
  expect(work.state.view.camera).toBeNull();
  await expect(page.getByText(/Ctrl-click chromosome to explore/)).toBeVisible();
  await clickPoint(page,'chromosome',[-5,0,.45],true);
  await expect.poll(()=>work.state.view.sceneLevel).toBe('sequence');
  await expect.poll(()=>regionRequests.filter(request=>request.chrom==='chr11').length).toBeGreaterThan(0);
  expect(regionRequests.filter(request=>request.chrom==='chr11').every(request=>request.end>request.start&&request.end-request.start<=100000)).toBe(true);
  const box=await page.locator('.scene canvas').boundingBox();
  await page.keyboard.down('Control');await page.mouse.click(box.x+box.width/2,box.y+box.height/2);await page.keyboard.up('Control');
  await expect.poll(()=>work.state.view.span).toBe(36);
  await expect(page.getByText('Base-pair detail',{exact:true})).toBeVisible();
  await expect(page.getByRole('region',{name:'Local sequence lens'})).toBeHidden();
  await page.getByRole('button',{name:'Toggle sequence dock',exact:true}).click();
  const preservedWorking=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
  await expect(preservedWorking).toBeVisible();
  await expect(preservedWorking).toHaveJSProperty('readOnly',true);
  await expect(preservedWorking).toHaveValue(/^A+$/);
  await expect(page.locator('.dock-working-source')).toContainText('hg38 chr1');
  await expect(page.locator('.dock-working-source')).toContainText('Return to opened DNA before editing');
  const referencePreview=page.getByRole('textbox',{name:'Visible reference DNA',exact:true});
  await expect(referencePreview).toHaveValue(/^C+$/);
  await expect(referencePreview).toHaveAttribute('readonly','');
  await page.getByRole('button',{name:'Open this region for editing',exact:true}).click();
  await expect.poll(()=>works.length).toBe(2);
  await expect.poll(()=>works[1].state.sequence).toMatch(/^C+$/);
  await expect(page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true})).toHaveValue(/^C+$/);
  expect(works[1].state.chrom).toBe('chr11');
  expect(work.state.chrom).toBe('chr1');
  expect(work.state.sequence).toBe('A'.repeat(120));
  expect(work.events.filter(event=>event.type==='load')).toHaveLength(0);
  expect(works[1].events.filter(event=>event.type==='load')).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('atlas chromosome number label inspects normally and Ctrl-click switches chromosomes',async({page})=>{
  const {work}=await fixture(page),span=work.state.view.span;
  const label=page.getByRole('button',{name:'Select chr11',exact:true});
  await label.click();
  await expect(page.getByRole('article',{name:'Anchored feature details'}).locator('header strong')).toHaveText('chr11');
  expect(work.state.chrom).toBe('chr1');expect(work.state.view.span).toBe(span);
  await page.getByRole('button',{name:'Close feature card',exact:true}).click();
  await label.click({modifiers:['Control']});
  await expect.poll(()=>work.state.browseLocation?.chrom).toBe('chr11');
  await expect.poll(()=>work.state.view.sceneLevel).toBe('chromosome');
});

test('Ctrl-click highlighted chromosome region still switches the atlas chromosome',async({page})=>{
  const {work}=await fixture(page,true);
  await clickPoint(page,'genome',chr11Body,true);
  await expect.poll(()=>work.state.browseLocation?.chrom).toBe('chr11');
  await expect.poll(()=>work.state.view.sceneLevel).toBe('chromosome');
  expect(work.state.annotations[0].anchor.contig).toBe('chr11');
});


test('explicit trackpad atlas pan does not select a hovered chromosome, while pinch opens that chromosome',async({page})=>{
 const {work,errors}=await fixture(page);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await chooseNavigationInput(page,'trackpad');
 const label=page.getByRole('button',{name:'Select chr11',exact:true});await label.hover();await page.mouse.wheel(0,-60);
 expect(work.events.filter(event=>event.type==='browse')).toHaveLength(0);expect(work.state.chrom).toBe('chr1');await expect(label).toBeVisible();
 await page.keyboard.down('Control');try{await page.mouse.wheel(0,-100);}finally{await page.keyboard.up('Control');}
 await expect.poll(()=>work.state.browseLocation?.chrom).toBe('chr11');expect(work.events.filter(event=>event.type==='browse')).toHaveLength(1);expect(errors).toEqual([]);
});
