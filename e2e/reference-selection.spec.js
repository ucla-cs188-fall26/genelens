import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER,ACTION_ACK_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {captureEventAck} from '../server/workspace-ack.js';
import {ownedWorkspaceActionHeader} from '../shared/owned-workspace-action-protocol.js';
import { test, expect } from '@playwright/test';
import { initialState, replay, applyAction } from '../shared/model.js';

async function fixture(page, referenceOnly, oblique=false, beforeEvent=null) {
  const user={guest:false,id:'selection-tester',name:'Selection tester',color:'#66dfb1'};
  const sequence=referenceOnly?'':'A'.repeat(120);
  const initial={...initialState(),genome:referenceOnly?'hg38':'custom',chrom:referenceOnly?'chr11':'selection-test',start:1000,end:1000+sequence.length,sequence,reference:sequence,source:referenceOnly?'UCSC':'SIMULATED'};
  initial.view={...initial.view,center:1060,span:36,sceneLevel:'sequence',dockOpen:false,camera:oblique?{position:[8,12,23],target:[0,0,0]}:null};
  // This represents an already-opened chromosome, not a new empty workspace
  // (which intentionally launches the first-use demonstration).
  const events=[{id:'opened-reference-view',type:'view',payload:initial.view,revision:1,time:Date.now(),userId:user.id}];
  const work={id:'selection-fixture',name:'Selection fixture',initial,state:replay(initial,events),revision:1,events,members:[user]};
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>localStorage.setItem('biolens:hints-dismissed','1'));
  await page.route('**/api/**',async route=>{
    const url=new URL(route.request().url()),path=url.pathname;let data;
    if(path==='/api/auth/me')data={user};
    else if(path==='/api/organisms')data=[{id:'hg38',name:'Human'}];
    else if(path==='/api/workspaces')data=[work];
    else if(path.endsWith('/chromosomes'))data=[{name:'chr11',size:135086622}];
    else if(path.endsWith('/models') || path.endsWith('/alphafold/jobs') || path.endsWith('/alphafold/similarity'))data=[];
    else if(path==='/api/region'){
      const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));
      data={genome:'hg38',chrom:'chr11',start,end,sequence:'C'.repeat(end-start),source:'UCSC',tracks:[],warnings:[]};
    }else if(path.endsWith('/events')){
      const body=route.request().postDataJSON();
      if(beforeEvent)await beforeEvent(body);
      const event={...body,revision:++work.revision,time:Date.now(),userId:user.id};
      work.events.push(event);work.state=applyAction(work.state,event);data=captureEventAck(work,event,body.compact===true,value=>value);
    }else data=work;
    const request=route.request(),action=request.method()==='POST'&&ownedWorkspaceActionHeader(request.headers()['x-biolens-owned-action'])?.type===request.postDataJSON()?.type,header=request.method()==='GET'&&path===`/api/workspaces/${work.id}`?WORKSPACE_SHAPE_HEADER:action?ACTION_ACK_SHAPE_HEADER:null;if(header){const body=JSON.stringify(data);return route.fulfill({body,contentType:'application/json',headers:{[header]:JSON.stringify(workspaceJSONShape(body))}});}await route.fulfill({json:data});
  });
  await page.goto('/');
  await expect(page.locator('.scene canvas[data-interaction-ready="true"]')).toBeVisible();
  return {work,errors};
}

async function dragVisibleBase(page) {
  const box=await page.locator('.scene canvas').boundingBox();
  let hit;
  for(const dy of [0,-12,12,-24,24]){
    for(const dx of [-40,-20,0,20,40]){
      const point={x:box.x+box.width/2+dx,y:box.y+box.height/2+dy};
      await page.mouse.move(point.x,point.y);await page.waitForTimeout(350);
      const tooltip=page.locator('.molecule-tooltip > span');
      if((await tooltip.textContent({timeout:100}).catch(()=>'')).trim()==='Base pair'){hit=point;break;}
    }
    if(hit)break;
  }
  expect(hit,'A real visible base must be hittable before selection').toBeTruthy();
  await page.mouse.move(hit.x,hit.y);await page.mouse.down();
  await page.mouse.move(hit.x+100,hit.y,{steps:12});await page.mouse.up();
}

test('ordinary streamed-reference base drag selects without editing or silently adding an annotation',async({page})=>{
  const {work,errors}=await fixture(page,true);
  await dragVisibleBase(page);
  const card=page.getByRole('article',{name:'Anchored feature details'});
  await expect(card).toContainText('Selected reference region');
  expect(work.state.sequence).toBe('');
  expect(work.events.some(event=>['selection','annotation','edit','load'].includes(event.type))).toBe(false);
  expect(work.state.view.span).toBe(36);
  await expect(page.getByRole('region',{name:'Local sequence lens'})).toBeHidden();
  expect(errors).toEqual([]);
});

test('ordinary oblique-camera base drag selects working DNA without zooming',async({page})=>{
  const {work,errors}=await fixture(page,false,true);
  await dragVisibleBase(page);
  await expect(page.getByRole('region',{name:'Local sequence lens'})).toBeVisible();
  await expect.poll(()=>work.events.filter(event=>event.type==='selection').length).toBeGreaterThan(0);
  expect(work.state.selection.end-work.state.selection.start).toBeGreaterThan(1);
  expect(work.state.view.span).toBe(36);
  expect(work.state.sequence).toBe('A'.repeat(120));
  expect(errors).toEqual([]);
});

test('numeric pin entry survives an earlier save and rapid alternating endpoint placements',async({page})=>{
  let release,received=false;
  const gate=new Promise(resolve=>{release=resolve;});
  const {work,errors}=await fixture(page,false,false,async event=>{
    if(event.type==='annotation'&&!received){received=true;await gate;}
  });
  await page.getByRole('button',{name:'Pin between bases',exact:true}).first().click();
  const tools=page.getByRole('region',{name:'Exact genomic tools'}),input=tools.getByLabel('Pin boundary');
  await input.fill('0');
  await tools.getByRole('button',{name:'Place pin',exact:true}).click();
  try {
    await expect.poll(()=>received).toBe(true);
    // The next entry is made while the previous placement is still saving.
    await input.fill('120');
    await expect(input).toHaveValue('120');
  } finally {release();}
  await expect.poll(()=>work.state.annotations.length).toBe(1);
  await expect(input).toHaveValue('120');
  await expect(input).toBeFocused();
  await expect(page.locator('.anchored-note-editor')).toBeHidden();
  await tools.getByRole('button',{name:'Place pin',exact:true}).click();
  // No acknowledgement waits between these entries: each click captures its
  // own numeric boundary, independent of old pointer and server previews.
  await input.fill('0');await tools.getByRole('button',{name:'Place pin',exact:true}).click();
  await input.fill('120');await tools.getByRole('button',{name:'Place pin',exact:true}).click();
  await expect.poll(()=>work.state.annotations.length).toBe(4);
  expect(work.state.annotations.map(annotation=>annotation.start)).toEqual([0,120,0,120]);
  await expect(page.locator('.anchored-note-editor')).toBeHidden();
  expect(errors).toEqual([]);
});
