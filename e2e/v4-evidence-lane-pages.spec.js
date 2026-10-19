import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';

for(const layout of ['Studio','Immersive'])test(`${layout}: every evidence source remains reachable with three 3D lanes and repeated pins`,async({page})=>{
  const user={guest:false,id:'lane-user',name:'Lane tester'},tracks=Array.from({length:13},(_,index)=>({id:`lane-${index}`,kind:'custom',label:`Source ${index}`,source:'Custom',features:[{id:`record-${index}`,start:50,end:52,name:`Feature ${index}`}]}));
  const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'sequence',start:0,sequence:'ACGT'.repeat(30),tracks}});
  state.view={...state.view,span:72,center:60,sceneLevel:'sequence',dockOpen:false};
  const work={id:'lane-work',owner:user.id,name:'Lane document',state,initial:structuredClone(state),events:[],revision:0,members:[user]},errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(({userId,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:layout:'+userId,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{userId:user.id,layout});
  await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname;let data=work;
    if(path==='/api/auth/me')data={user};else if(path==='/api/workspaces')data=[work];else if(path==='/api/organisms'||path.endsWith('/chromosomes'))data=[];
    else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};
    else if(path.endsWith('/events')){const body=route.request().postDataJSON(),event={...body,revision:++work.revision,userId:user.id,time:Date.now()};work.events.push(event);work.state=applyAction(work.state,event);data={workspace:work,event};}
    await route.fulfill({json:data});
  });
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  const controls=page.getByRole('group',{name:'3D evidence layer browser',exact:true}),labels=page.locator('.scene-evidence-spatial-title').filter({hasText:/^custom · Source \d+$/});
  await expect(controls).toBeVisible();const before=JSON.stringify(work.state),events=work.events.length,visited=[];
  const visibleOrder=()=>labels.evaluateAll(nodes=>nodes.map(node=>({y:node.getBoundingClientRect().top,id:Number(node.textContent.match(/Source (\d+)/)[1])})).sort((a,b)=>a.y-b.y).map(item=>item.id));
  for(let index=0;index<5;index++){
    const count=Math.min(3,13-index*3);await expect(labels).toHaveCount(count);await expect(controls.locator('.scene-evidence-legend p')).toHaveCount(count);for(const legend of await controls.locator('.scene-evidence-legend p').allTextContents())expect(legend).toMatch(/^custom · Source \d+ · 1 observed records \/ 1 displayed records or summaries$/);await expect(controls.getByRole('status')).toHaveText(`${count} of 13 evidence layers shown in 3D · page ${index+1} of 5`);
    visited.push(...await visibleOrder());
    if(index<4)await controls.getByRole('button',{name:'Next 3D evidence layers',exact:true}).click();
  }
  expect(visited).toEqual(Array.from({length:13},(_,index)=>index));
  await expect(controls.getByRole('button',{name:'Next 3D evidence layers',exact:true})).toBeDisabled();
  const expand=controls.getByRole('combobox',{name:'Expand summarized evidence layer',exact:true});
  for(const id of ['lane-4','lane-7','lane-10','lane-12']){await expand.selectOption(id);await expect(labels).toHaveCount(3);await expect(controls.getByRole('status')).toHaveText('3 of 13 evidence layers shown in 3D · page 1 of 5');}
  expect(await visibleOrder()).toEqual([12,10,7]);
  await controls.getByRole('button',{name:'Reset to three expanded layers',exact:true}).click();
  expect(await visibleOrder()).toEqual([0,1,2]);
  const box=await controls.boundingBox();expect(box.x).toBeGreaterThanOrEqual(0);expect(box.y).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(1440);expect(box.y+box.height).toBeLessThanOrEqual(1000);
  expect(JSON.stringify(work.state)).toBe(before);expect(work.events.length).toBe(events);expect(errors).toEqual([]);
});
