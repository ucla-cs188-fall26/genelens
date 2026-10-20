import {test,expect} from "@playwright/test";
import {dragVisibleSequenceRange} from './helpers/visible-sequence-contact.js';

async function fixture(page,sequence="ACGT".repeat(24),tracks=[]){
  await page.request.post("/api/auth/guest",{data:{}});
  const created=await page.request.post("/api/workspaces",{data:{name:"Synthetic spec2 acceptance"}});
  expect(created.ok()).toBeTruthy();
  let work=await created.json();
  async function event(type,payload){
    const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});
    expect(response.ok(),await response.text()).toBeTruthy();
    work=(await response.json()).workspace;
  }
  await event("load",{genome:"custom",chrom:"syntheticAcceptance",start:0,sequence,tracks,source:"SIMULATED"});
  await event("view",{center:sequence.length/2,span:36,sceneLevel:"sequence",dockOpen:false,layout:"immersive",camera:null});
  await page.addInitScript(()=>localStorage.setItem("biolens:hints-dismissed","1"));
  const errors=[];page.on("pageerror",error=>errors.push(error.message));
  await page.goto("/");
  await expect(page.locator('.scene canvas[data-interaction-ready="true"]')).toBeVisible();
  await expect(page.locator(".save-state")).toContainText("all changes saved");
  return {id:work.id,errors,read:async()=> (await page.request.get(`/api/workspaces/${work.id}`)).json()};
}
async function center(page){const box=await page.locator(".scene canvas").boundingBox();return {x:box.x+box.width/2,y:box.y+box.height/2,box};}
async function menu(page,label){await page.locator(".studio-menu > summary").filter({hasText:new RegExp(`^${label}$`)}).click();}
async function evidencePoint(page,name){
  const p=await center(page);
  for(let dy=50;dy<230;dy+=6){
    await page.mouse.move(p.x,p.y+dy);await page.waitForTimeout(350);
    const text=await page.locator(".molecule-tooltip").textContent({timeout:100}).catch(()=>"");
    if(text.includes(name))return {x:p.x,y:p.y+dy};
  }
  return null;
}

test("drag sequence in orbit mode, type in its local lens, and undo without opening the dock",async({page},testInfo)=>{
  const f=await fixture(page);
  const original=(await f.read()).state.sequence;
  await expect(page.locator(".studio-bottom-dock")).toBeHidden();
  const dragged=await dragVisibleSequenceRange(page,f.read);
  await expect.poll(async()=>{const selected=(await f.read()).state.selection;return [selected?.start,selected?.end];}).toEqual(dragged.expectedRange);
  const lens=page.getByRole("region",{name:"Local sequence lens"});
  await expect(lens).toBeVisible();
  const editor=lens.getByRole("textbox",{name:"Edit DNA bases directly"});
  const selection=await editor.evaluate(element=>({start:element.selectionStart,end:element.selectionEnd}));
  expect(selection.end-selection.start).toBeGreaterThan(1);
  await expect(editor).toBeFocused();
  await page.keyboard.type("T");
  await expect.poll(async()=> (await f.read()).state.sequence).not.toBe(original);
  await expect(page.locator(".studio-bottom-dock")).toBeHidden();
  await expect(page.locator(".save-state")).toContainText("all changes saved");
  await lens.getByRole("button",{name:"Undo",exact:true}).click();
  await expect.poll(async()=> (await f.read()).state.sequence).toBe(original);
  await expect(page.locator(".save-state").locator("..")).toContainText("96 bp");
  await page.screenshot({path:testInfo.outputPath("spec2-base-edit.png")});
  expect(f.errors).toEqual([]);
});

test("pin numeric endpoints and mouse boundary preserve exact stable anchors",async({page},testInfo)=>{
  const f=await fixture(page);
  await page.getByRole("button",{name:"Pin between bases",exact:true}).first().click();
  const tools=page.getByRole("region",{name:"Exact genomic tools"});
  await tools.getByLabel("Pin boundary").fill("2");
  await expect(page.locator(".scene-pin-preview")).toContainText("Between 2 and 3");
  await tools.getByLabel("Pin boundary").fill("0");
  await tools.getByLabel("Genomic annotation text").fill("Before first synthetic base");
  await tools.getByRole("button",{name:"Place pin",exact:true}).click();
  await expect.poll(async()=> (await f.read()).state.annotations.length).toBe(1);
  await tools.getByLabel("Pin boundary").fill("96");
  await tools.getByLabel("Genomic annotation text").fill("After final synthetic base");
  await tools.getByRole("button",{name:"Place pin",exact:true}).click();
  await expect.poll(async()=> (await f.read()).state.annotations.length).toBe(2);
  // Reframe the middle before pointer placement, then use the actual canvas.
  await page.getByRole("button",{name:"Pin between bases",exact:true}).first().click();
  await page.getByRole("button",{name:"Frame opened DNA",exact:true}).click();
  await page.getByRole("button",{name:"Pin between bases",exact:true}).first().click();
  const p=await center(page);await page.mouse.move(p.x,p.y);
  await expect(page.locator(".scene-pin-preview")).toBeVisible();
  await page.screenshot({path:testInfo.outputPath("spec2-snapped-pin.png")});
  await page.mouse.click(p.x,p.y);
  await expect.poll(async()=> (await f.read()).state.annotations.length).toBe(3);
  const annotations=(await f.read()).state.annotations;
  expect(annotations.map(a=>a.anchor.kind)).toEqual(["boundary","boundary","boundary"]);
  expect(annotations[0].start).toBe(0);expect(annotations[1].start).toBe(96);
  expect(annotations[2].anchor.leftNeighbor||annotations[2].anchor.rightNeighbor).toBeTruthy();
  expect(f.errors).toEqual([]);
});

test("locus vector sketch persists through orbit and reload",async({page},testInfo)=>{
  const f=await fixture(page);
  await page.getByRole("button",{name:"Free-form annotation",exact:true}).click();
  const p=await center(page);
  await page.mouse.move(p.x-100,p.y-80);await page.mouse.down();await page.mouse.move(p.x+70,p.y-120,{steps:14});await page.mouse.up();
  await expect.poll(async()=> (await f.read()).state.annotations.filter(a=>a.kind==="locus-sketch").length).toBe(1);
  const sketch=(await f.read()).state.annotations.find(a=>a.kind==="locus-sketch");
  expect(sketch.points.length).toBeGreaterThan(2);expect(sketch.plane.quaternion).toHaveLength(4);
  expect(sketch.anchor.revision).toBeTruthy();
  await page.getByRole("button",{name:"Orbit molecule",exact:true}).click();
  await page.mouse.move(p.x+240,p.y+190);await page.mouse.down();await page.mouse.move(p.x+320,p.y+140,{steps:10});await page.mouse.up();
  await expect(page.locator(".save-state")).toContainText("all changes saved");
  expect((await f.read()).state.annotations.find(a=>a.id===sketch.id).points).toEqual(sketch.points);
  await page.reload();await expect(page.getByRole("button",{name:"Locus sketch",exact:true})).toBeVisible();
  await page.screenshot({path:testInfo.outputPath("spec2-locus-sketch.png")});
  expect(f.errors).toEqual([]);
});

test("reverse native lens inserts complete reverse complement at canonical boundary",async({page})=>{
  const f=await fixture(page,"AACG");
  await menu(page,"Edit");await page.getByRole("button",{name:"Edit DNA directly",exact:true}).click();
  const lens=page.getByRole("region",{name:"Local sequence lens"});
  await lens.getByRole("button",{name:"Reverse complement",exact:true}).click();
  const editor=lens.getByRole("textbox",{name:"Edit DNA bases directly"});await expect(editor).toHaveValue("CGTT");
  await editor.focus();await page.keyboard.press("Home");await page.keyboard.press("ArrowRight");await page.keyboard.press("ArrowRight");
  await page.keyboard.insertText("AC");
  await expect(editor).toHaveValue("CGACTT");
  await expect.poll(async()=> (await f.read()).state.sequence).toBe("AAGTCG");
  expect(f.errors).toEqual([]);
});

test("theme, saved dock height and context loss retain conventional access",async({page},testInfo)=>{
  const f=await fixture(page);
  await menu(page,"View");await page.getByRole("button",{name:"Light theme",exact:true}).click();
  await expect(page.locator(".spec2-app")).toHaveAttribute("data-theme","light");
  await page.getByRole("button",{name:"Toggle sequence dock",exact:true}).click();
  const slider=page.getByRole("slider",{name:"Conventional browser height"});await slider.fill("40");
  const {user}=await (await page.request.get('/api/auth/me')).json();
  await expect.poll(()=>page.evaluate(key=>{const saved=JSON.parse(localStorage.getItem(key)||'null');return saved?.arrangements?.[saved.layout]?.dockHeight;},`biolens:layout:${user.id}`)).toBe(40);
  expect((await f.read()).state.view.dockHeight).toBeUndefined();
  await page.reload();await expect(page.getByRole("slider",{name:"Conventional browser height"})).toHaveValue("40");
  await expect(page.locator(".spec2-app")).toHaveAttribute("data-theme","light");
  await expect(page.getByText(/36 bp window/)).toBeVisible();
  await page.screenshot({path:testInfo.outputPath("spec2-conventional-light.png")});
  await page.locator(".scene canvas").evaluate(canvas=>canvas.dispatchEvent(new Event("webglcontextlost",{cancelable:true})));
  await expect(page.locator(".scene-fallback")).toBeVisible();
  await expect(page.locator(".studio-bottom-dock")).toBeVisible();
  await expect(page.getByRole("textbox",{name:"Edit DNA bases directly"})).toBeVisible();
  expect((await f.read()).state.sequence).toBe("ACGT".repeat(24));
  expect(f.errors).toEqual([]);
});

test("synthetic evidence record opens an anchored readable card without the dock",async({page},testInfo)=>{
  const f=await fixture(page,"ACGT".repeat(24),[{id:"synthetic-signal",kind:"custom",type:"bigWig",label:"Synthetic negative signal",features:[{id:"negative-record",start:35,end:60,name:"Synthetic signed observation",value:-4,description:"Synthetic test value, not a biological observation"}]}]);
  const hit=await evidencePoint(page,"Synthetic signed observation");
  expect(hit,"Rendered negative signal must be selectable").toBeTruthy();
  await page.mouse.click(hit.x,hit.y);
  await expect(page.getByRole("article",{name:"Anchored feature details"})).toContainText("-4");
  await expect(page.locator(".studio-bottom-dock")).toBeHidden();
  await page.screenshot({path:testInfo.outputPath("spec2-evidence-card.png")});
  const dragged=await dragVisibleSequenceRange(page,f.read);
  await expect.poll(async()=>{const selected=(await f.read()).state.selection;return [selected?.start,selected?.end];}).toEqual(dragged.expectedRange);
  await expect(page.getByRole("article",{name:"Anchored feature details"})).toBeHidden();
  await expect(page.getByRole("region",{name:"Local sequence lens"})).toBeVisible();
  expect(f.errors).toEqual([]);
});

test("overlapping records require explicit choice and three comparison pins form a bounded stack",async({page},testInfo)=>{
  const f=await fixture(page,"ACGT".repeat(24),[{id:"synthetic-overlap",kind:"custom",type:"bigWig",label:"Synthetic overlap",features:["A","B","C"].map(name=>({id:`record-${name}`,name:`Synthetic record ${name}`,start:35,end:60,value:-4}))}]);
  const hit=await evidencePoint(page,"Synthetic record");expect(hit).toBeTruthy();
  for(const name of ["A","B","C"]){
    await page.mouse.click(hit.x,hit.y);
    const card=page.getByRole("article",{name:"Anchored feature details",exact:true});
    await expect(card).toContainText("3 overlapping records");
    await card.getByRole("button",{name:new RegExp(`Synthetic record ${name} ·`)}).click();
    await expect(card.locator("header")).toContainText(`Synthetic record ${name}`);
    await card.getByRole("button",{name:"Pin comparison",exact:true}).click();
    const {user}=await (await page.request.get('/api/auth/me')).json();
    await expect.poll(()=>page.evaluate(key=>{const saved=JSON.parse(localStorage.getItem(key)||'null');return saved?.arrangements?.[saved.layout]?.pinnedCards?.length||0;},`biolens:layout:${user.id}`)).toBe(["A","B","C"].indexOf(name)+1);
  }
  await expect(page.getByRole("article",{name:"Pinned comparison details",exact:true})).toHaveCount(2);
  await expect(page.locator(".scene-comparison-stack")).toContainText("1 more pinned comparisons");
  await page.reload();await expect(page.getByText(/36 bp window/)).toBeVisible();
  await expect(page.getByRole("article",{name:"Pinned comparison details",exact:true})).toHaveCount(2);
  await page.screenshot({path:testInfo.outputPath("spec2-comparison-cards.png")});
  expect(f.errors).toEqual([]);
});

test("selection endpoint handles resize the range and sketch facing is a saved presentation action",async({page},testInfo)=>{
  const diagnostics=[],closeNetwork=[],pendingCaptures=new Set();let f,networkDropped=0,requestListener,responseListener;
  try{
  f=await fixture(page);const p=await center(page),canvas=page.locator('.scene canvas');
  const dragged=await dragVisibleSequenceRange(page,f.read);
  await expect.poll(async()=>{const selected=(await f.read()).state.selection;return [selected?.start,selected?.end];}).toEqual(dragged.expectedRange);
  const lens=page.getByRole("region",{name:"Local sequence lens"}),editor=lens.getByRole("textbox",{name:"Edit DNA bases directly"});
  await expect(lens).toBeVisible();
  const before=await editor.evaluate(element=>({start:element.selectionStart,end:element.selectionEnd}));
  await expect.poll(async()=> (await f.read()).state.selection?.end||0).toBeGreaterThan(1);
  diagnostics.push({phase:'before-close',native:before,canonical:(await f.read()).state.selection});
  // Diagnostic only: no synthetic input, timing waits, or changed acceptance.
  // Native bubble delivery/removal is evidence, not proof of a React handler call.
  await page.evaluate(()=>{
    const rows=[],nodes=new WeakMap();let next=0,dropped=0,stopped=false;
    const identity=node=>{if(!node||typeof node!=='object')return null;if(!nodes.has(node))nodes.set(node,++next);return {id:nodes.get(node),tag:node.tagName||null,label:node.getAttribute?.('aria-label')?.slice(0,100)||null};};
    const rect=node=>{if(!node)return null;const r=node.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};};
    const lens=()=>document.querySelector('[aria-label="Local sequence lens"]');
    const snapshot=()=>{const node=lens();return {lens:identity(node),lensRect:rect(node),closeRect:rect(node?.querySelector('[aria-label="Close sequence lens"]'))};};
    const push=value=>{if(stopped)return;if(rows.length<100)rows.push(value);else dropped++;};
    const listeners=[];
    for(const type of ['pointerdown','pointerup','click','focusin'])for(const capture of [true,false]){
      const listener=event=>push({kind:'native',type,phase:capture?'capture':'bubble',at:performance.now(),eventTime:event.timeStamp,trusted:event.isTrusted,target:identity(event.target),active:identity(document.activeElement),x:Number.isFinite(event.clientX)?event.clientX:null,y:Number.isFinite(event.clientY)?event.clientY:null,...snapshot()});
      document.addEventListener(type,listener,capture);listeners.push({type,listener,capture});
    }
    let previous=lens();
    const observer=new MutationObserver(records=>{
      for(const record of records)for(const [kind,list]of [['removed',record.removedNodes],['added',record.addedNodes]])for(const node of list){
        if(node.nodeType!==1)continue;const found=node.matches?.('[aria-label="Local sequence lens"]')?node:node.querySelector?.('[aria-label="Local sequence lens"]');
        if(found)push({kind:'mutation-'+kind,at:performance.now(),node:identity(found),...snapshot()});
      }
      const current=lens();if(current!==previous){push({kind:'lens-identity-change',at:performance.now(),previous:identity(previous),...snapshot()});previous=current;}
    });
    observer.observe(document.querySelector('.scene')||document.body,{childList:true,subtree:true});
    push({kind:'start',at:performance.now(),...snapshot()});
    window.__endpointCloseDiagnostic={stop(){if(!stopped){push({kind:'stop',at:performance.now(),...snapshot()});stopped=true;observer.disconnect();for(const {type,listener,capture}of listeners)document.removeEventListener(type,listener,capture);}return {clock:'performance.now milliseconds within this document',limit:100,rows,dropped,limitation:'Bubble delivery and DOM removal do not directly instrument React handler execution.'};}};
  });
  const networkPush=row=>{if(closeNetwork.length<100)closeNetwork.push(row);else networkDropped++;};
  const operation=request=>{if(request.method()!=='POST'||!new URL(request.url()).pathname.endsWith('/events'))return null;try{const body=request.postDataJSON();return {id:body.id,type:body.type,revision:body.revision};}catch{return null;}};
  requestListener=request=>{const op=operation(request);if(op)networkPush({phase:'request',at:Date.now(),...op});};
  responseListener=response=>{const op=operation(response.request());if(!op)return;const task=(async()=>{try{const body=await response.json();networkPush({phase:'response',at:Date.now(),status:response.status(),...op,eventId:body.event?.id,ackRevision:body.revision??body.workspace?.revision});}catch(error){networkPush({phase:'response-error',at:Date.now(),...op,error:String(error.message).slice(0,160)});}})();pendingCaptures.add(task);task.finally(()=>pendingCaptures.delete(task));};
  page.on('request',requestListener);page.on('response',responseListener);
  await page.getByRole("button",{name:"Close sequence lens",exact:true}).click();
  await expect(lens).toBeHidden();
  // Read the renderer's actual camera rather than reconstructing a head-on pose.
  // The endpoint must be unobstructed canvas before starting a native drag.
  const state=(await f.read()).state,view=state.view;
  const selection=state.selection;
  const start=selection.start-state.start;
  const xWorld=((state.start+start-view.center)/view.span)*22;
  const camera=await canvas.evaluate((node,point)=>{const detail={point,inspectGeometry:true};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));return detail.snapshot;},[xWorld,-1.9,0]);
  expect(camera?.projected?.every(Number.isFinite)).toBe(true);
  const bounds=await canvas.boundingBox(),hx=bounds.x+(camera.projected[0]+1)*bounds.width/2,hy=bounds.y+(1-camera.projected[1])*bounds.height/2;
  const pointerTarget=await canvas.evaluate((node,point)=>{const hit=document.elementFromPoint(point.x,point.y);return {canvas:hit===node,tag:hit?.tagName,className:typeof hit?.className==='string'?hit.className:null,text:hit?.textContent?.slice(0,160)};},{x:hx,y:hy});
  diagnostics.push({phase:'handle-preflight',canonical:selection,view,bounds,camera,pointerTarget,x:hx,y:hy});
  expect(pointerTarget.canvas,'The actual projected endpoint must be unobstructed canvas').toBe(true);
  await page.mouse.move(hx,hy);await page.mouse.down();await page.mouse.move(hx-65,hy,{steps:10});await page.mouse.up();
  await expect(lens).toBeVisible();
  // Visibility does not prove the textarea's native caret has reconciled.
  // Require the same range-growth contract in both canonical and native state.
  await expect.poll(async()=>{const range=(await f.read()).state.selection;return range.end-range.start;}).toBeGreaterThan(selection.end-selection.start);
  await expect.poll(async()=>editor.evaluate(element=>element.selectionEnd-element.selectionStart)).toBeGreaterThan(before.end-before.start);
  const after=await editor.evaluate(element=>({start:element.selectionStart,end:element.selectionEnd}));
  diagnostics.push({phase:'after-drag',native:after,canonical:(await f.read()).state.selection});
  expect(after.end-after.start).toBeGreaterThan(before.end-before.start);
  await expect(page.locator(".save-state")).toContainText("all changes saved");
  const beforeCancel=(await f.read()).state.selection;
  await page.getByRole("button",{name:"Close sequence lens",exact:true}).click();
  await dragVisibleSequenceRange(page,f.read,{cancel:true});
  expect((await f.read()).state.selection).toEqual(beforeCancel);
  await menu(page,"Edit");await page.getByRole("button",{name:"Edit DNA directly",exact:true}).click();
  const restored=await editor.evaluate(element=>({start:element.selectionStart,end:element.selectionEnd}));
  expect(restored.end-restored.start).toBe(after.end-after.start);
  await page.getByRole("button",{name:"Close sequence lens",exact:true}).click();
  await page.getByRole("button",{name:"Free-form annotation",exact:true}).click();
  await page.mouse.move(p.x-60,p.y-80);await page.mouse.down();await page.mouse.move(p.x+70,p.y-100,{steps:8});await page.mouse.up();
  await expect.poll(async()=> (await f.read()).state.annotations.filter(a=>a.kind==="locus-sketch").length).toBe(1);
  const annotation=(await f.read()).state.annotations.find(a=>a.kind==="locus-sketch");
  await page.getByRole("button",{name:"Orbit molecule",exact:true}).click();
  await page.mouse.move(p.x+260,p.y+220);await page.mouse.down();await page.mouse.move(p.x+310,p.y+175,{steps:10});await page.mouse.up();
  await page.getByRole("button",{name:`Face sketch to view ${annotation.id}`,exact:true}).click();
  await expect.poll(async()=> (await f.read()).state.annotations.find(a=>a.id===annotation.id).presentation?.quaternion?.length||0).toBe(4);
  expect((await f.read()).state.annotations.find(a=>a.id===annotation.id).anchor).toEqual(annotation.anchor);
  expect(f.errors).toEqual([]);
  }finally{
    if(requestListener)page.off('request',requestListener);if(responseListener)page.off('response',responseListener);
    await Promise.allSettled([...pendingCaptures]);
    let closeDelivery;try{closeDelivery=await page.evaluate(()=>window.__endpointCloseDiagnostic?.stop()||null);}catch(error){closeDelivery={captureError:error.message};}
    await testInfo.attach('selection-lens-close-delivery',{contentType:'application/json',body:JSON.stringify({dom:closeDelivery,network:{clock:'Date.now UTC milliseconds, not directly comparable to performance.now without timeOrigin',limit:100,rows:closeNetwork,dropped:networkDropped}})});
    if(f){try{const state=(await f.read()).state;diagnostics.push({phase:'final',canonical:state.selection,view:state.view,errors:f.errors,native:await page.evaluate(()=>{const element=document.querySelector('[aria-label="Local sequence lens"] textarea[aria-label="Edit DNA bases directly"]');return element?{start:element.selectionStart,end:element.selectionEnd}:null;})});}catch(error){diagnostics.push({phase:'capture-error',error:error.message});}}
    await testInfo.attach('selection-endpoint-diagnostics',{contentType:'application/json',body:JSON.stringify(diagnostics)});
  }
});
