import { test, expect } from "@playwright/test";
import { PerspectiveCamera, Vector3, MathUtils } from "three";
import { initialState, applyAction, replay } from "../shared/model.js";

const user={id:"broad-user",name:"Broad highlight tester",color:"#66dfb1",guest:false};
const chromosomeSize=10000000;
async function fixture(page,level="chromosome") {
  const initial={...initialState(),genome:"hg38",chrom:"chr1",start:1000,end:1120,sequence:"A".repeat(120),reference:"A".repeat(120),source:"UCSC"};
  initial.view={...initial.view,center:chromosomeSize/2,span:chromosomeSize,sceneLevel:level,panel:"explore",dockOpen:false};
  const work={id:"broad-workspace",name:"Broad fixture",initial,state:replay(initial,[]),revision:0,events:[],members:[user]};
  await page.route("**/api/**",async route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    let data;
    if(path==="/api/auth/me")data={user};
    else if(path==="/api/organisms")data=[{id:"hg38",name:"Human",assembly:"GRCh38"}];
    else if(path==="/api/workspaces")data=[work];
    else if(path.endsWith("/chromosomes"))data=[{name:"chr1",size:chromosomeSize}];
    else if(path.endsWith("/chromosome-overview"))data={genome:"hg38",chrom:"chr1",size:chromosomeSize,genes:[],bins:[]};
    else if(path==="/api/region"){
      const start=Number(url.searchParams.get("start")),end=Number(url.searchParams.get("end"));
      data={genome:"hg38",chrom:"chr1",start,end,sequence:"A".repeat(Math.min(100000,Math.max(0,end-start))),source:"UCSC",tracks:[],warnings:[]};
    }else if(path.endsWith("/events")){
      const body=route.request().postDataJSON();
      const event={...body,revision:work.revision+1,time:Date.now(),userId:user.id,userName:user.name,color:user.color};
      work.events.push(event);work.state=applyAction(work.state,event);work.revision++;
      data={workspace:work,event};
    }else if(path.endsWith("/models"))data=[];
    else data=work;
    await route.fulfill({json:data});
  });
  await page.goto("/");
  await expect(page.locator(".scene canvas")).toBeVisible();
  await expect(page.locator(".lod-switch button.active")).toHaveText(level==="genome"?"Genome":"Chromosome");
  // Wait for lazy Three scene and demand-rendered camera framing.
  await expect(page.getByText(level==="genome"?/Reference chromosome atlas ·/:/Ctrl-click chromosome to explore/)).toBeVisible();
  return work;
}
async function screenPoint(page,level,point){
  const box=await page.locator(".scene canvas").boundingBox(),aspect=box.width/box.height;
  const distance=Math.max(level==="genome"?32:19,6.5/Math.tan(MathUtils.degToRad(18)),12.5/(Math.tan(MathUtils.degToRad(18))*aspect));
  const camera=new PerspectiveCamera(36,aspect,.1,1000);camera.position.set(0,.5,distance);camera.lookAt(0,0,0);camera.updateMatrixWorld();
  const p=new Vector3(...point).project(camera);
  return {x:box.x+(p.x+1)*box.width/2,y:box.y+(1-p.y)*box.height/2};
}
for(const level of ["chromosome","genome"])test(`${level} ordinary click inspects and Ctrl-click navigates`,async({page})=>{
  const work=await fixture(page,level),originalSpan=work.state.view.span;
  const point=await screenPoint(page,level,level==="genome"?[-9.8,0,.85]:[-5,0,.45]);
  await page.mouse.click(point.x,point.y);
  await page.waitForTimeout(450);
  expect(work.state.view.sceneLevel).toBe(level);
  expect(work.state.view.span).toBe(originalSpan);
  expect(work.events.some(event=>event.type==="load")).toBe(false);
  const controlPoint=await screenPoint(page,level,level==="genome"?[-9.8,0,.85]:[-5,0,.45]);
  await page.keyboard.down("Control");await page.mouse.click(controlPoint.x,controlPoint.y);await page.keyboard.up("Control");
  await expect.poll(()=>work.state.view.sceneLevel).toBe(level==="genome"?"chromosome":"sequence");
  if(level==="chromosome")await expect.poll(()=>work.state.view.span).toBe(100000);
  else {
    await expect.poll(()=>work.events.some(event=>event.type==="browse")).toBe(true);
    expect(work.events.some(event=>event.type==="load")).toBe(false);
    expect(work.state.sequence).toBe('A'.repeat(120));
  }
});

for(const level of ["chromosome","genome"])test(`${level} drag saves reference highlight across levels and reload`,async({page})=>{
  const work=await fixture(page,level);
  await page.getByRole("button",{name:"Highlight interval",exact:true}).click();
  const start=await screenPoint(page,level,level==="genome"?[-9.8,.8,1]:[-7,0,.9]);
  const end=await screenPoint(page,level,level==="genome"?[-9.8,-.8,1]:[4,0,.9]);
  await page.mouse.move(start.x,start.y);await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:15});
  await expect(page.getByText(/chr1:[\d,]+–[\d,]+ · [\d,]+ bp/)).toBeVisible();
  if(level==="chromosome"){
    const before=work.state.view.span;
    await page.mouse.wheel(0,-80);
    await expect.poll(()=>work.state.view.span).toBeLessThan(before);
    await expect(page.getByText(/chr1:[\d,]+–[\d,]+ · [\d,]+ bp/)).toBeVisible();
  }
  await page.mouse.up();
  await expect.poll(()=>work.state.annotations.length).toBe(1);
  const annotation=work.state.annotations[0];
  expect(annotation.anchor).toMatchObject({domain:"reference",kind:"interval",assembly:"hg38",contig:"chr1"});
  expect(annotation.anchor.start).toBeGreaterThan(0);
  expect(annotation.anchor.end).toBeLessThan(chromosomeSize);
  expect(annotation.anchor.end-annotation.anchor.start).toBeGreaterThan(chromosomeSize*.3);
  await page.locator(".lod-switch").getByRole("button",{name:level==="genome"?"Chromosome":"Genome",exact:true}).click();
  await expect.poll(()=>work.state.view.sceneLevel).toBe(level==="genome"?"chromosome":"genome");
  expect(work.state.annotations[0].anchor).toEqual(annotation.anchor);
  await page.reload();
  await expect(page.locator(".scene canvas")).toBeVisible();
  expect(work.state.annotations[0].anchor).toEqual(annotation.anchor);
  expect(work.events.filter(event=>event.type==="annotation")).toHaveLength(1);
});

test("broad highlight cancels on Escape and window blur without committing partial ranges",async({page})=>{
  const work=await fixture(page);
  for(const cancel of ["escape","blur"]){
    await page.getByRole("button",{name:"Highlight interval",exact:true}).click();
    const start=await screenPoint(page,"chromosome",[-7,0,.9]),end=await screenPoint(page,"chromosome",[4,0,.9]);
    await page.mouse.move(start.x,start.y);await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:8});
    await expect(page.getByText(/chr1:[\d,]+–[\d,]+ · [\d,]+ bp/)).toBeVisible();
    if(cancel==="escape")await page.keyboard.press("Escape");
    else await page.evaluate(()=>window.dispatchEvent(new Event("blur")));
    await expect(page.getByText(/chr1:[\d,]+–[\d,]+ · [\d,]+ bp/)).not.toBeVisible();
    await page.mouse.up();
    expect(work.state.annotations).toHaveLength(0);
    expect(work.events.filter(event=>event.type==="annotation")).toHaveLength(0);
  }
});
