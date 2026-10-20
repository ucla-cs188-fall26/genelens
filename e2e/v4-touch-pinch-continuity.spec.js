import {test,expect} from '@playwright/test';
import {decodeEditorDraftSync} from '../shared/editor-draft-codec.js';

// Three targeted continuity paths, not an arbitrary device/layout cross-product.
// Real server and browser-delivered CDP touch; no physical-device certification.
async function json(response){expect(response.ok(),await response.text()).toBeTruthy();return response.json();}
async function seed(page,name){
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name}}));
 for(const [type,payload]of [['load',{genome:'custom',chrom:'pinch-continuity',start:0,sequence:'ACGT'.repeat(25),source:'SIMULATED',tracks:[]}],['view',{center:50,span:100,sceneLevel:'sequence',dockOpen:true,camera:{position:[0,0,28],target:[0,0,0]}}]])work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;
 return {user,work,read:async()=>json(await page.request.get(`/api/workspaces/${work.id}`))};
}
async function open(page,user,id,layout,dockOpen){
 await page.addInitScript(({user,id,layout,dockOpen})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen},immersive:{dockOpen}}}));window.__BIOLENS_RESOURCE_DIAGNOSTIC__={enabled:true};},{user:user.id,id,layout,dockOpen});
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
}
async function projected(page,world=[0,0,0]){
 const canvas=page.locator('.scene canvas');let point;
 await expect.poll(async()=>{point=await canvas.evaluate((node,world)=>{const detail={point:world};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));const p=detail.snapshot?.projected,r=node.getBoundingClientRect();return p?{x:r.left+(p[0]+1)*r.width/2,y:r.top+(1-p[1])*r.height/2}:null;},world);return !!point;}).toBe(true);
 for(const dx of [-40,0,40])expect(await canvas.evaluate((node,p)=>document.elementFromPoint(p.x,p.y)===node,{x:point.x+dx,y:point.y})).toBe(true);
 return point;
}
async function snapshot(page,owner){return page.evaluate(owner=>{const detail={requestId:'pinch-continuity',expectedOwner:owner};window.dispatchEvent(new CustomEvent('biolens:resource-snapshot',{detail}));return detail.snapshot;},owner);}
const point=(origin,id,dx=0,dy=0)=>({id,x:origin.x+dx,y:origin.y+dy,radiusX:1,radiusY:1,force:1});
async function pinch(session,origin,from=20,to=40){await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(origin,1,-from),point(origin,2,from)]});await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point(origin,1,-to),point(origin,2,to)]});await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}

test('retained failed DNA draft survives pinch and layout roundtrip then saves its original operation once',async({page})=>{
 const f=await seed(page,'Unsaved pinch continuity'),attempts=[];let reject=true;
 await page.route(`**/api/workspaces/${f.work.id}/events`,async route=>{const body=route.request().postDataJSON();if(body.type!=='edit')return route.continue();attempts.push(body);if(reject)return route.fulfill({status:503,json:{error:'Scoped fixture write outage'}});return route.continue();});
 await open(page,f.user,f.work.id,'studio',true);const editor=page.locator('.studio-bottom-dock').getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
 await editor.focus();await editor.press('Control+Home');await editor.press('Shift+ArrowRight');await editor.press('T');
 const expected='T'+f.work.state.sequence.slice(1);await expect(editor).toHaveValue(expected);await expect(page.getByRole('button',{name:'Retry sync',exact:true})).toBeVisible();
 const key=`biolens:draft:${f.work.id}:custom:pinch-continuity:0:+`,raw=await page.evaluate(key=>localStorage.getItem(key),key),retained=decodeEditorDraftSync(raw);
 expect(retained.draft.sequence).toBe(expected);expect(retained.draft.journal.operations).toHaveLength(1);const operationId=retained.draft.journal.operations[0].id;
 const session=await page.context().newCDPSession(page);
 try{
  await pinch(session,await projected(page));await expect.poll(async()=>(await snapshot(page,f.work.id)).view.span).toBe(50);
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:'Immersive',exact:true}).click();await expect(editor).toHaveValue(expected);
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:'Studio',exact:true}).click();await expect(editor).toHaveValue(expected);
  const still=decodeEditorDraftSync(await page.evaluate(key=>localStorage.getItem(key),key));expect(still.draft.sequence).toBe(expected);expect(still.draft.journal.operations.map(op=>op.id)).toEqual([operationId]);
  expect((await f.read()).state.sequence).toBe(f.work.state.sequence);expect((await f.read()).events.filter(e=>e.type==='edit')).toEqual([]);
  reject=false;await page.getByRole('button',{name:'Retry sync',exact:true}).click();await expect.poll(async()=>(await f.read()).state.sequence).toBe(expected);
  const edits=(await f.read()).events.filter(e=>e.type==='edit');expect(edits).toHaveLength(1);expect(edits[0].id).toBe(operationId);expect(new Set(attempts.map(row=>row.id))).toEqual(new Set([operationId]));
 }finally{await session.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]}).catch(()=>{});await session.detach();}
});

test('real invited viewer pinch clamps at source boundary without workspace writes',async({page,browser,baseURL})=>{
 const f=await seed(page,'Viewer pinch boundary'),invitation=await json(await page.request.post(`/api/workspaces/${f.work.id}/invite`,{data:{role:'viewer'}}));
 const context=await browser.newContext({baseURL,viewport:{width:1440,height:1000}}),viewer=await context.newPage();let session;
 try{
  const {user}=await json(await viewer.request.post('/api/auth/guest',{data:{}}));await json(await viewer.request.post('/api/join',{data:{invite:invitation.invite}}));
  await open(viewer,user,f.work.id,'immersive',false);const baseline=await f.read(),posts=[];viewer.on('request',r=>{if(r.method()==='POST'&&new URL(r.url()).pathname.startsWith(`/api/workspaces/${f.work.id}/`))posts.push(r.url());});
  session=await context.newCDPSession(viewer);const origin=await projected(viewer,[-6.6,0,0]),destination=await projected(viewer,[6.6,0,0]);
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(origin,1,-20),point(origin,2,20)]});
  // Midpoint translation right attempts a negative genomic center; span50
  // requires exactly center25 at the source's left boundary, also for viewers.
  await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point(destination,1,-40),point(destination,2,40)]});
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await expect.poll(async()=>(await snapshot(viewer,f.work.id)).view.span).toBe(50);
  await expect.poll(async()=>(await snapshot(viewer,f.work.id)).view.center).toBe(25);
  expect(posts).toEqual([]);const after=await f.read();expect(after.revision).toBe(baseline.revision);expect(after.state).toEqual(baseline.state);
 }finally{if(session){await session.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]}).catch(()=>{});await session.detach();}await context.close();}
});

test('ignored annotation second contact releases outside canvas and its reused ID can pinch afterward',async({page})=>{
 const f=await seed(page,'Pin contact ownership');f.work=(await json(await page.request.post(`/api/workspaces/${f.work.id}/events`,{data:{id:crypto.randomUUID(),revision:f.work.revision,type:'view',payload:{span:36}}}))).workspace;await open(page,f.user,f.work.id,'studio',false);
 await page.getByRole('button',{name:'Pin between bases',exact:true}).first().click();const origin=await projected(page),session=await page.context().newCDPSession(page),box=await page.locator('.scene canvas').boundingBox();
 const canvas=page.locator('.scene canvas');await canvas.evaluate(node=>{node.__contactEvents=[];node.__observeContact=event=>{if(!event.isTrusted||node.__contactEvents.length>=64)return;node.__contactEvents.push(event.type.startsWith('pointer')?{type:event.type,pointerId:event.pointerId,isPrimary:event.isPrimary,pointerType:event.pointerType}:{type:event.type,changed:[...event.changedTouches].map(touch=>touch.identifier),remaining:[...event.touches].map(touch=>touch.identifier)});};for(const type of ['pointerdown','pointerup','pointercancel','touchend'])window.addEventListener(type,node.__observeContact,{capture:true,passive:true});});
 try{
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(origin,1)]});
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(origin,1),point(origin,2,30)]});
  const outside={id:2,x:Math.max(2,box.x-10),y:Math.max(2,box.y-10),radiusX:1,radiusY:1,force:1};
  expect(await page.locator('.scene canvas').evaluate((node,p)=>document.elementFromPoint(p.x,p.y)!==node,outside)).toBe(true);
  await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point(origin,1),outside]});
  // CDP nonempty touchEnd points identify contacts being ENDED, not remaining
  // contacts. End the ignored outside contact2 while the original owner1 stays.
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[outside]});
  const secondary=await canvas.evaluate(node=>node.__contactEvents),downs=secondary.filter(event=>event.type==='pointerdown'&&event.pointerType==='touch');expect(downs).toHaveLength(2);const owner=downs.find(event=>event.isPrimary),ignored=downs.find(event=>!event.isPrimary);expect(owner).toBeTruthy();expect(ignored).toBeTruthy();expect(ignored.pointerId).not.toBe(owner.pointerId);expect(secondary.filter(event=>event.type==='pointerup')).toEqual([{type:'pointerup',pointerId:ignored.pointerId,isPrimary:false,pointerType:'touch'}]);expect(secondary.filter(event=>event.type==='touchend')).toEqual([{type:'touchend',changed:[2],remaining:[1]}]);expect(secondary.filter(event=>event.type==='pointercancel')).toEqual([]);
  expect((await f.read()).state.annotations).toHaveLength(0);
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await expect.poll(async()=>(await f.read()).state.annotations.length).toBe(1);
  const completed=await canvas.evaluate(node=>node.__contactEvents);expect(completed.filter(event=>event.type==='pointerup')).toEqual([{type:'pointerup',pointerId:ignored.pointerId,isPrimary:false,pointerType:'touch'},{type:'pointerup',pointerId:owner.pointerId,isPrimary:true,pointerType:'touch'}]);expect(completed.filter(event=>event.type==='touchend')).toEqual([{type:'touchend',changed:[2],remaining:[1]},{type:'touchend',changed:[1],remaining:[]}]);
  await page.getByRole('button',{name:'Orbit molecule',exact:true}).first().click();await pinch(session,await projected(page,[0,-1,0]));
  await expect.poll(async()=>(await f.read()).state.view.span).toBe(18);expect((await f.read()).state.annotations).toHaveLength(1);expect((await f.read()).state.sequence).toBe(f.work.state.sequence);
 }finally{await canvas.evaluate(node=>{for(const type of ['pointerdown','pointerup','pointercancel','touchend'])window.removeEventListener(type,node.__observeContact,true);delete node.__observeContact;delete node.__contactEvents;}).catch(()=>{});await session.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]}).catch(()=>{});await session.detach();}
});
