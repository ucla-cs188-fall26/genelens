import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';
import {writeFile} from 'node:fs/promises';

// Native geometry with controlled API/socket records, not live collaboration,
// physical touch, human usability, scientific or GPU performance evidence.
for(const viewport of [{width:1280,height:800},{width:390,height:844}])test(`Immersive resting chrome and primary hit regions at ${viewport.width}x${viewport.height}`,async({page},testInfo)=>{
 await page.setViewportSize(viewport);
 const user={id:'geometry-owner',name:'SIMULATED geometry',guest:false},state=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'SIMULATED-geometry',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}});
 const work={id:'geometry-work',owner:user.id,members:[user.id],roles:{[user.id]:'owner'},state,initial:structuredClone(state),revision:0,events:[]},before=structuredClone(work),errors=[],writes=[];
 await page.addInitScript(id=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:layout:'+id,JSON.stringify({layout:'immersive',arrangements:{immersive:{dockOpen:false}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},user.id);
 page.on('pageerror',error=>{if(errors.length<16)errors.push(error.message.slice(0,2000));});
 let socketOpened=false;
 await page.routeWebSocket('**/socket?workspace=geometry-work',socket=>{socketOpened=true;socket.send(JSON.stringify({type:'presence',peers:[]}));});
 await page.route('**/api/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname;
  if(req.method()!=='GET'){if(writes.length<16)writes.push({path,body:(req.postData()||'').slice(0,8192)});return route.fulfill({status:500,json:{error:'Geometry must not mutate the document.'}});}
  let data=work;if(path==='/api/auth/me')data={user};else if(path==='/api/workspaces')data=[work];else if(path==='/api/organisms'||path.endsWith('/chromosomes'))data=[];else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};else if(path.endsWith('/models')||path.includes('/alphafold/'))data=[];
  await route.fulfill({json:data});
 });
 await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout','immersive');await expect.poll(()=>socketOpened).toBe(true);
 await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 await expect(page.locator('.workspace-quiet-status')).toHaveCount(0);
 const menu=page.getByRole('button',{name:'Workspace menu',exact:true}),frame=page.getByRole('button',{name:'Frame view',exact:true}),search=page.getByRole('combobox',{name:'Search genome',exact:true});
 await expect(menu).toBeVisible();await expect(frame).toBeVisible();await expect(search).toBeVisible();
 const geometry=await page.evaluate(()=>{
  const root=document.querySelector('[data-layout]'),area=root.getBoundingClientRect(),visible=node=>{const s=getComputedStyle(node),r=node.getBoundingClientRect();return s.display!=='none'&&s.visibility!=='hidden'&&r.width>0&&r.height>0&&node.getClientRects().length>0;};
  const rectangle=node=>{const r=node.getBoundingClientRect();return {label:node.getAttribute('aria-label')||node.textContent.trim(),left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};
  // The keyboard-operable scientific viewport is content, not a chrome widget.
  const interactive=[...root.querySelectorAll('button,input,select,textarea,summary,[tabindex="0"]')].filter(node=>!node.matches('[role="region"][aria-label="3D genome viewport"]')).filter(visible).map(rectangle);
  const chrome=[...root.querySelectorAll('.immersive-topbar,.immersive-frame')].filter(visible).map(rectangle);
  const rects=chrome.map(r=>({left:Math.max(area.left,r.left),right:Math.min(area.right,r.right),top:Math.max(area.top,r.top),bottom:Math.min(area.bottom,r.bottom)})).filter(r=>r.right>r.left&&r.bottom>r.top);
  const xs=[...new Set(rects.flatMap(r=>[r.left,r.right]))].sort((a,b)=>a-b);let union=0;
  for(let i=1;i<xs.length;i++){const ys=rects.filter(r=>r.left<xs[i]&&r.right>xs[i-1]).map(r=>[r.top,r.bottom]).sort((a,b)=>a[0]-b[0]);let start=0,end=0,total=0;for(const [a,b]of ys){if(a>end){total+=end-start;start=a;end=b;}else end=Math.max(end,b);}total+=end-start;union+=(xs[i]-xs[i-1])*total;}
  return {area:{width:area.width,height:area.height},chrome,interactive,union,fraction:union/(area.width*area.height)};
 });
 const geometryPath=testInfo.outputPath('resting-geometry.json'),screenshotPath=testInfo.outputPath('resting-view.png');
 await writeFile(geometryPath,JSON.stringify(geometry,null,2),{flag:'wx'});
 await page.screenshot({path:testInfo.outputPath('resting-view.png')});
 await testInfo.attach('resting-geometry',{path:geometryPath,contentType:'application/json'});
 await testInfo.attach('resting-view',{path:screenshotPath,contentType:'image/png'});
 expect(geometry.interactive.map(r=>r.label).sort()).toEqual(['Workspace menu','Frame view','Search genome','Search'].sort());
 if(viewport.width>=1280)expect(geometry.fraction).toBeLessThanOrEqual(.05);
 for(const r of geometry.interactive){expect(r.left).toBeGreaterThanOrEqual(0);expect(r.right).toBeLessThanOrEqual(viewport.width);expect(r.top).toBeGreaterThanOrEqual(0);expect(r.bottom).toBeLessThanOrEqual(viewport.height);expect(r.height,`${r.label} hit height`).toBeGreaterThanOrEqual(44);expect(r.width,`${r.label} hit width`).toBeGreaterThanOrEqual(44);}
 expect(errors).toEqual([]);expect(writes).toEqual([]);expect(work).toEqual(before);
});
