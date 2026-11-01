import {ownedWorkspaceActionHeader} from '../shared/owned-workspace-action-protocol.js';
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
    const request=route.request(),ownedAction=request.method()==='POST'&&ownedWorkspaceActionHeader(request.headers()['x-biolens-owned-action'])?.type===request.postDataJSON()?.type;
    const header=request.method()==='GET'&&works.some(item=>path===`/api/workspaces/${item.id}`)?WORKSPACE_SHAPE_HEADER:request.method()==='GET'&&path.endsWith('/chromosome-overview')?OVERVIEW_SHAPE_HEADER:request.method()==='POST'&&path.endsWith('/events')&&ownedAction?ACTION_ACK_SHAPE_HEADER:null;
    if(header){const body=JSON.stringify(data);return route.fulfill({body,contentType:'application/json',headers:{[header]:JSON.stringify(workspaceJSONShape(body))}});}
    await route.fulfill({json:data});
  });
  if(options.layout)await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${actor}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:v2:${encodeURIComponent(actor)}:${encodeURIComponent(id)}`,JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{actor:user.id,id:work.id,layout:options.layout});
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


// Controlled SIMULATED provider bodies, original counted native workspace/overview
// and ACK codecs. Native wheel only; no injected gesture/classifier or view state.
for(const layout of ['studio','immersive'])test(`${layout}: native wheel remains local while chromosome browse is held`,async({page},testInfo)=>{
 let release,issued=false;const held=new Promise(resolve=>release=resolve);const {work,errors,regionRequests}=await fixture(page,false,{layout,beforeBrowse:async()=>{issued=true;await held;}});await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await chooseNavigationInput(page,'mouse');const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');const originalCanvas=await canvas.elementHandle(),before={sequence:work.state.sequence,reference:work.state.reference,annotations:structuredClone(work.state.annotations)},point=await screenPoint(page,'genome',chr11Body),samples=[],jobs=[];
 page.on('request',request=>{if(request.method()==='POST'&&/\/optimize\/|\/train$|\/generate$|\/research\//.test(new URL(request.url()).pathname))jobs.push(request.url());});await page.mouse.move(point.x,point.y);
 try{
  for(let i=0;i<40;i++){const at=await page.evaluate(()=>performance.now());await page.mouse.wheel(0,-35);samples.push({i,at,zoomLabel:await page.locator('.zoom-level').innerText(),chrom:work.state.browseLocation?.chrom,level:work.state.view.sceneLevel,span:work.state.view.span});await page.waitForTimeout(40);}
  await expect.poll(()=>issued).toBe(true);expect(work.state.browseLocation?.chrom??work.state.chrom).toBe('chr1');expect(work.events.filter(e=>e.type==='view')).toEqual([]);release();await expect.poll(()=>work.state.browseLocation?.chrom).toBe('chr11');await expect(page.locator('.save-state')).not.toContainText('Syncing');await expect(page.locator('.scene strong').filter({hasText:/^chr11$/})).toBeVisible();await expect(page.getByText('Owned workspace publication is unavailable.',{exact:true})).toHaveCount(0);await expect.poll(()=>work.state.view.span,{timeout:20000}).toBeLessThan(chr11.size*.8);const spans=[...new Set(samples.slice(5).map(x=>x.zoomLabel))];await testInfo.attach('continuous-wheel-transition',{body:JSON.stringify({layout,samples,spans,regionRequests,errors,jobs}),contentType:'application/json'});await page.screenshot({path:testInfo.outputPath(`continuous-wheel-${layout}.png`)});
  expect(spans.length,'Repeated native wheel ticks must keep changing the visible zoom label, not a debounced server snapshot').toBeGreaterThan(3);expect(work.state.view.span).toBeLessThan(chr11.size*.8);expect(await canvas.evaluate((node,old)=>node===old,originalCanvas)).toBe(true);expect(work.state.sequence).toBe(before.sequence);expect(work.state.reference).toBe(before.reference);expect(work.state.annotations).toEqual(before.annotations);expect(work.state.genome).toBe('hg38');expect(jobs).toEqual([]);expect(errors).toEqual([]);
 }finally{release();await testInfo.attach('continuous-wheel-final',{body:JSON.stringify({layout,samples,revision:work.revision,events:work.events.map(e=>({id:e.id,type:e.type,payload:e.payload})),errors,jobs}),contentType:'application/json'});}
});
