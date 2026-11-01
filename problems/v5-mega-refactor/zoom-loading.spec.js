import {ownedReferenceLoadingFixture} from '../../e2e/helpers/owned-reference-loading-fixture.js';
import {test,expect} from '@playwright/test';
const json=async response=>{expect(response.ok(),await response.text()).toBe(true);return response.json();};
async function setup(page,{genome='custom',level='sequence'}={}){
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED v5 refactor browser'}}));
 for(const[type,payload]of [['load',{genome,chrom:genome==='custom'?'refactor-fixture':'chr1',start:0,sequence:'ACGT'.repeat(150),source:'SIMULATED v5 fixture',tracks:[]}],['view',{center:level==='genome'?150000000:100,span:level==='genome'?300000000:72,sceneLevel:level,dockOpen:false,panel:'explore',camera:null}]])work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;
 await page.addInitScript(({userId,workspaceId})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+userId,JSON.stringify({workspaceId}));localStorage.setItem('biolens:layout:'+userId,JSON.stringify({layout:'studio',arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{userId:user.id,workspaceId:work.id});
 const errors=[],requests=[];page.on('pageerror',e=>errors.push(e.message));page.on('requestfailed',r=>requests.push({url:r.url(),error:r.failure()?.errorText}));
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');return{work,user,errors,requests,read:()=>page.request.get(`/api/workspaces/${work.id}`).then(json)};
}
test('native inward/outward wheel stays responsive through repeated direction reversal',async({page},info)=>{
 const f=await setup(page),canvas=page.locator('.scene canvas'),original=await canvas.elementHandle();await page.waitForLoadState('networkidle');let previous=(await f.read()).state.view.span;const observations=[];
 for(const delta of [-40,-40,40,-40,40,-40,40,-40]){
  const b=await canvas.boundingBox();await page.mouse.move(b.x+b.width*.8,b.y+b.height*.72);await page.mouse.wheel(0,delta);let current;await expect.poll(async()=>{current=(await f.read()).state.view.span;return delta<0?current<previous:current>previous;}).toBe(true);observations.push({delta,before:previous,after:current});previous=current;
 }
 expect(await canvas.evaluate((n,old)=>n===old,original)).toBe(true);expect((await f.read()).state.sequence).toBe(f.work.state.sequence);expect(f.errors).toEqual([]);await info.attach('native-wheel-observations',{body:JSON.stringify({observations,errors:f.errors,requests:f.requests}),contentType:'application/json'});await page.screenshot({path:info.outputPath('wheel-direction-reversal.png')});
});

test('trusted rapid wheel bursts preserve all admitted inward and outward deltas',async({page},info)=>{
 const f=await setup(page),canvas=page.locator('.scene canvas');await page.waitForLoadState('networkidle');
 await page.evaluate(()=>{window.v5MegaWheel=[];window.addEventListener('wheel',event=>{if(event.target?.tagName==='CANVAS')window.v5MegaWheel.push({delta:event.deltaY,mode:event.deltaMode,trusted:event.isTrusted,time:event.timeStamp});},{capture:true,passive:true});});
 let start=(await f.read()).state.view.span;const b=await canvas.boundingBox();await page.mouse.move(b.x+b.width*.8,b.y+b.height*.72);
 for(const delta of [-2,2]){
  const count=await page.evaluate(()=>window.v5MegaWheel.length);for(let i=0;i<40;i++)await page.mouse.wheel(0,delta);
  await page.waitForTimeout(500);const native=await page.evaluate(count=>window.v5MegaWheel.slice(count),count);expect(native.length).toBeGreaterThan(0);expect(native.every(event=>event.trusted&&event.mode===0)).toBe(true);const expected=start*Math.exp(native.reduce((sum,event)=>sum+Math.max(-250,Math.min(250,event.delta))*.0018,0));let current;
  await info.attach('trusted-wheel-burst-'+delta,{body:JSON.stringify({start,native,expected}),contentType:'application/json'});
  await expect.poll(async()=>{current=(await f.read()).state.view.span;return Math.abs(current-expected);}).toBeLessThan(1e-6);start=current;
 }
 expect(f.errors).toEqual([]);await page.screenshot({path:info.outputPath('rapid-wheel-bursts.png')});
});

test('historical atlas refuses chromosome opening while wheel adjusts local inspection',async({page},info)=>{
 const f=await ownedReferenceLoadingFixture(page,'studio');let work=await f.read();
 const post=async payload=>{const r=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'view',payload}});work=(await json(r)).workspace;};
 await post({center:1000000,span:300000000,sceneLevel:'genome',panel:'explore',camera:null});const historicalRevision=work.revision;await post({panel:'history'});
 await page.goto('/');const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');await page.getByRole('button',{name:'Open history timeline',exact:true}).click();const revision=page.locator('input[aria-label="History revision"]:visible').first();await expect(revision).toBeVisible();await revision.press('Home');await expect(page.getByRole('region',{name:'Historical playback'})).toContainText('Revision 0 of');for(let i=0;i<historicalRevision;i++){await revision.press('ArrowRight');await expect(page.getByRole('region',{name:'Historical playback'})).toContainText('Revision '+(i+1)+' of');}work=await f.read();await expect(page.getByRole('region',{name:'Historical playback'})).toBeVisible();await expect(page.getByRole('region',{name:'Historical playback'})).toContainText('Revision '+historicalRevision);
 const target=page.getByRole('button',{name:'Select chr1',exact:true});await expect(target).toBeVisible();
 const zoom=page.locator('.zoom-level').first(),before=await zoom.innerText(),label=await target.boundingBox();
 await page.evaluate(()=>{window.__historyWheel=[];window.addEventListener('wheel',event=>{const row={trusted:event.isTrusted,delta:event.deltaY,target:event.target?.outerHTML?.slice(0,600)};window.__historyWheel.push(row);queueMicrotask(()=>{row.prevented=event.defaultPrevented;row.atlasConsumed=!!event.biolensChromosomeZoom;});},{capture:true,passive:true});});
 await page.mouse.move(label.x+label.width/2,label.y+label.height/2);const hit=await page.evaluate(p=>document.elementFromPoint(p.x,p.y)?.outerHTML?.slice(0,800),{x:label.x+label.width/2,y:label.y+label.height/2});await page.mouse.wheel(0,-40);
 try{await expect(zoom).not.toHaveText(before);}finally{await info.attach('historical-native-wheel',{body:JSON.stringify({hit,before,after:await zoom.innerText(),events:await page.evaluate(()=>window.__historyWheel)}),contentType:'application/json'});}const current=await f.read();expect(current.revision).toBe(work.revision);expect(current.state.sequence).toBe(f.baseline.state.sequence);expect(f.errors).toEqual([]);await page.screenshot({path:info.outputPath('historical-atlas-wheel.png')});

});
