import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';

for(const layout of ['studio','immersive'])test(`${layout}: actual resize release, browser capture loss and held-pointer keyboard ownership`,async({page},testInfo)=>{
 await page.setViewportSize({width:1440,height:1000});
 const user={id:'SIMULATED-resize-'+layout,name:'SIMULATED resize viewer',guest:false},state=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'SIMULATED-resize',sequence:'ACGT'.repeat(24),source:'SIMULATED'}}),work={id:'SIMULATED-resize-'+layout,owner:'other',members:[user.id],roles:{[user.id]:'viewer'},state,initial:structuredClone(state),revision:0,events:[]},before=structuredClone(work),writes=[],errors=[],unknown=[];let overflow=false;
 const keep=(rows,value)=>{if(rows.length>=32)overflow=true;else rows.push(value);};
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,id:work.id,layout});
 page.on('pageerror',error=>keep(errors,error.message.slice(0,2000)));
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;if(request.method()!=='GET'){const body=request.postData()||'';if(Buffer.byteLength(body)>8192)overflow=true;keep(writes,{method:request.method(),path,body:body.slice(0,8192)});return route.fulfill({status:400,json:{error:'Resize authorizes no scientific or shared writes'}});}
  let value;if(path==='/api/auth/me')value={user};else if(path==='/api/workspaces')value=[work];else if(path===`/api/workspaces/${work.id}`)value=work;else if(path==='/api/organisms'||path.endsWith('/chromosomes')||path.endsWith('/models')||path.includes('/alphafold/'))value=[];else if(path.endsWith('/computation-policies'))value={policies:[],runs:[]};else{keep(unknown,path);return route.fulfill({status:404,json:{error:'Undeclared resize read'}});}return route.fulfill({json:value});
 });
 const geometry=handle=>handle.evaluate(node=>{const panel=node.parentElement,box=panel.getBoundingClientRect();return {styles:Object.fromEntries(['width','height','max-height','left','top','bottom'].map(key=>[key,{value:panel.style.getPropertyValue(key),priority:panel.style.getPropertyPriority(key)}])),width:box.width,height:box.height};});
 const saved=()=>page.evaluate(({actor,layout})=>JSON.parse(localStorage.getItem('biolens:layout:'+actor)||'null')?.arrangements?.[layout]?.windowSizes?.['scene-collection']??null,{actor:user.id,layout});
 let handle,hitIndex=0;
 async function drag(){
  await handle.focus();const box=await handle.boundingBox();expect(box).not.toBeNull();const point={x:box.x+box.width/2,y:box.y+box.height/2};
  const hit=await handle.evaluate((node,p)=>{const target=document.elementFromPoint(p.x,p.y),rect=value=>{const box=value.getBoundingClientRect();return {x:box.x,y:box.y,width:box.width,height:box.height};},brief=value=>value?{tag:value.tagName,class:String(value.className??'').slice(0,200),label:value.getAttribute('aria-label'),rect:rect(value),zIndex:getComputedStyle(value).zIndex}:null,root=node.closest('.studio-app');return {point:p,eligible:target===node||node.contains(target),handle:brief(node),panel:brief(node.parentElement),target:brief(target),primary:brief(root?.querySelector('.immersive-topbar')),status:brief(root?.querySelector('.workspace-quiet-status')),viewport:{width:innerWidth,height:innerHeight}};},point);
  await testInfo.attach('resize-hit-'+(++hitIndex),{body:JSON.stringify(hit),contentType:'application/json'});expect(hit.eligible).toBe(true);await page.mouse.move(point.x,point.y);await page.mouse.down();await page.mouse.move(point.x+24,point.y+16,{steps:2});return point;
 }
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);const search=page.getByRole('combobox',{name:'Search genome',exact:true});await search.focus();await page.keyboard.press('Control+k');const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill('Open workspace controls');await palette.getByRole('button',{name:'Open workspace controls',exact:true}).click();await expect(palette).toHaveCount(0);
  const collection=page.locator('[data-ordinary-surface="collection"]');await expect(collection).toBeVisible();handle=collection.getByRole('button',{name:'Resize scene collection',exact:true});await expect(handle).toBeVisible();
  await handle.evaluate(node=>{const value={events:[],overflow:false,pointer:null};window.__resizeIntentNative=value;const events=['pointerdown','gotpointercapture','lostpointercapture','pointerup','pointercancel'];const record=event=>{if(value.events.length>=32)value.overflow=true;else value.events.push({type:event.type,trusted:event.isTrusted,pointer:event.pointerId});if(event.type==='pointerdown')value.pointer=event.pointerId;};events.forEach(type=>node.addEventListener(type,record));value.cleanup=()=>events.forEach(type=>node.removeEventListener(type,record));});
  // Real mouse input starts a preview. Browser API release below generates the
  // real lostpointercapture event: this is NOT physical-device cancellation.
  const original=await geometry(handle),savedBefore=await saved(),point=await drag(),preview=await geometry(handle);expect(preview.styles).not.toEqual(original.styles);await page.keyboard.press('ArrowRight');expect((await geometry(handle)).styles).toEqual(preview.styles);expect(await saved()).toEqual(savedBefore);
  await handle.evaluate(node=>{const id=window.__resizeIntentNative.pointer;if(!node.hasPointerCapture(id))throw Error('Expected actual browser pointer capture');node.releasePointerCapture(id);});await page.mouse.move(point.x+25,point.y+17);await expect.poll(async()=>(await geometry(handle)).styles).toEqual(original.styles);expect(await saved()).toEqual(savedBefore);await page.mouse.up();
  const afterLoss=await page.evaluate(()=>window.__resizeIntentNative.events);expect(afterLoss.some(event=>event.type==='lostpointercapture'&&event.trusted)).toBe(true);
  // A fresh real mouse release commits exactly the current pointer preview.
  await drag();const release=await geometry(handle);await page.mouse.up();await expect.poll(saved).toEqual({width:Math.round(release.width),height:Math.round(release.height)});
  const width=release.width;await handle.press('ArrowRight');await expect.poll(async()=>(await geometry(handle)).width).toBe(width+10);await handle.press('Shift+ArrowRight');await expect.poll(async()=>(await geometry(handle)).width).toBe(width+50);
  await testInfo.attach('resize-after-native-input',{body:await page.screenshot({path:testInfo.outputPath('resize-after-native-input.png')}),contentType:'image/png'});
  expect(work).toEqual(before);expect(writes).toEqual([]);expect(errors).toEqual([]);expect(unknown).toEqual([]);expect(overflow).toBe(false);expect(await page.evaluate(()=>window.__resizeIntentNative.overflow)).toBe(false);
 }finally{
  await page.mouse.up();if(handle)await handle.evaluate(()=>window.__resizeIntentNative?.cleanup?.()).catch(()=>{});await testInfo.attach('bounded-resize-ledger',{body:JSON.stringify({writes,errors,unknown,overflow}),contentType:'application/json'});
 }
});
