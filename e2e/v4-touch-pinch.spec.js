import {test,expect} from '@playwright/test';
import {initialState,applyAction,inverseAction} from '../shared/model.js';

// Chromium CDP dispatches real browser touch input through Pointer Events and
// the actual canvas. This does not certify physical touch hardware or mobile OS.
for(const layout of ['studio','immersive'])for(const strand of ['+','-'])test(`${layout} ${strand} two-touch genomic pinch preserves midpoint and selection`,async({page})=>{
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();
 let work=await (await page.request.post('/api/workspaces',{data:{name:`Pinch ${layout} ${strand}`}})).json();
 for(const [type,payload]of [['load',{genome:'custom',chrom:'pinch-fixture',start:0,sequence:'ACGT'.repeat(250),source:'SIMULATED',tracks:[]}],['view',{center:500,span:200,strand,sceneLevel:'sequence',dockOpen:false,camera:{position:[0,0,28],target:[0,0,0]}}]]){
  const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;
 }
 await page.addInitScript(({id,user,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{id:work.id,user:user.id,layout});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/');
 const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
 const read=async()=>(await page.request.get(`/api/workspaces/${work.id}`)).json();
 let middle;await expect.poll(async()=>{middle=await canvas.evaluate(node=>{const detail={point:[2,0,0]};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));const p=detail.snapshot?.projected,r=node.getBoundingClientRect();return p?{x:r.left+(p[0]+1)*r.width/2,y:r.top+(1-p[1])*r.height/2}:null;});return !!middle;}).toBe(true);
 for(const dx of [-60,0,60])expect(await canvas.evaluate((node,p)=>document.elementFromPoint(p.x,p.y)===node,{x:middle.x+dx,y:middle.y})).toBe(true);
 const session=await page.context().newCDPSession(page),point=(id,dx)=>({id,x:middle.x+dx,y:middle.y,radiusX:1,radiusY:1,force:1});
 try{
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(1,-30)]});
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(1,-30),point(2,30)]});
  await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point(1,-60),point(2,60)]});
  const expectedCenter=500+(strand==='-'?-1:1)*2*100/22;
  await expect.poll(async()=>Math.abs((await read()).state.view.span-100)).toBeLessThan(.01);
  expect((await read()).state.view.center).toBeCloseTo(expectedCenter,3);
  const next=layout==='studio'?'Immersive':'Studio';
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:next,exact:true}).evaluate(node=>node.click());
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[point(1,-60)]});
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',next.toLowerCase());
  // Browser touch cancellation must release controls and the gesture barrier;
  // a subsequent independent pinch (reusing contact IDs) must still zoom.
  middle=await canvas.evaluate(node=>{const detail={point:[0,0,0]};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));const p=detail.snapshot.projected,r=node.getBoundingClientRect();return {x:r.left+(p[0]+1)*r.width/2,y:r.top+(1-p[1])*r.height/2};});
  expect(await canvas.evaluate((node,p)=>document.elementFromPoint(p.x,p.y)===node,middle)).toBe(true);
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(1,-20),point(2,20)]});
  await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point(1,-25),point(2,25)]});
  await expect.poll(async()=>Math.abs((await read()).state.view.span-80)).toBeLessThan(.01);
  await session.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
  await expect(page.getByText(/Finish the active gesture or composition/)).toHaveCount(0);
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(1,-20),point(2,20)]});
  await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point(1,-40),point(2,40)]});
  await expect.poll(async()=>Math.abs((await read()).state.view.span-40)).toBeLessThan(.01);
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  const after=await read();expect(after.state.sequence).toBe(work.state.sequence);expect(after.state.annotations).toEqual(work.state.annotations);
  expect(after.events.filter(e=>e.revision>work.revision&&['edit','selection','annotation'].includes(e.type))).toEqual([]);expect(errors).toEqual([]);
 }finally{await session.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]}).catch(()=>{});await session.detach();}
});

// Explicit synthetic reference-shaped catalog isolates camera/source navigation;
// no claim that these sequences or contigs are biological hg38 measurements.
for(const layout of ['studio','immersive'])for(const level of ['genome','chromosome'])test(`${layout} ${level} touch pinch uses exact displayed chromosome axis`,async({page})=>{
 const user={id:'pinch-atlas-user',name:'Pinch atlas',color:'#66dfb1'},chromosomes=[{name:'chr1',size:16000000},{name:'chr2',size:8000000}];
 const initial={...initialState(),genome:'hg38',chrom:'chr1',start:1000,end:1120,sequence:'ACGT'.repeat(30),reference:'ACGT'.repeat(30),source:'UCSC'};
 initial.view={...initial.view,center:8000000,span:level==='genome'?32000000:16000000,sceneLevel:level,dockOpen:false,camera:null};
 const work={id:'pinch-atlas',owner:user.id,name:'Synthetic pinch atlas',initial,state:structuredClone(initial),events:[],revision:0,members:[user]},unexpected=[],errors=[];
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,id:work.id,layout});
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/**',async route=>{
  const request=route.request(),url=new URL(request.url()),path=url.pathname;let value;
  if(path==='/api/auth/me')value={user};else if(path==='/api/organisms')value=[{id:'hg38',name:'Synthetic catalog'}];
  else if(path==='/api/workspaces')value=[work];else if(path===`/api/workspaces/${work.id}`)value=work;
  else if(path.endsWith('/chromosomes'))value=chromosomes;
  else if(path.endsWith('/chromosome-overview'))value={genome:'hg38',chrom:url.searchParams.get('chrom'),size:16000000,genes:[],bins:[]};
  else if(path==='/api/region'){const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));value={genome:'hg38',chrom:url.searchParams.get('chrom'),start,end,sequence:'A'.repeat(Math.min(100000,end-start)),tracks:[],warnings:[],source:'UCSC'};}
  else if(path.endsWith('/events')&&request.method()==='POST'){const body=request.postDataJSON();expect(body.revision).toBe(work.revision);const event={...body,revision:work.revision+1,time:Date.now(),userId:user.id};event.inverse=inverseAction(work.state,event);work.state=applyAction(work.state,event);work.events.push(event);work.revision++;value=body.compact?{event,revision:work.revision}:{workspace:work,event};}
  else if(['/models','/alphafold/jobs','/alphafold/similarity','/computation-policies','/computations','/structure-evidence'].some(suffix=>path.endsWith(suffix)))value=[];
  else{unexpected.push(`${request.method()} ${path}`);await route.fulfill({status:404,json:{error:'Unexpected fixture endpoint'}});return;}
  await route.fulfill({json:value});
 });
 await page.goto('/');const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
 const world=level==='genome'?[-7,1.125,.85]:[-5.5,0,0];let p;
 await expect.poll(async()=>{p=await canvas.evaluate((node,point)=>{const detail={point};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));const r=node.getBoundingClientRect(),v=detail.snapshot?.projected;return v?{x:r.left+(v[0]+1)*r.width/2,y:r.top+(1-v[1])*r.height/2}:null;},world);return !!p;}).toBe(true);
 for(const dx of [-20,0,20])expect(await canvas.evaluate((node,p)=>document.elementFromPoint(p.x,p.y)===node,{x:p.x+dx,y:p.y})).toBe(true);
 const session=await page.context().newCDPSession(page),point=(id,dx)=>({id,x:p.x+dx,y:p.y,radiusX:1,radiusY:1,force:1});
 try{
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(1,-10),point(2,10)]});
  await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point(1,-20),point(2,20)]});
  if(level==='genome'){
   await expect.poll(()=>work.state.browseLocation?.chrom).toBe('chr2');
   expect(work.state.view.center).toBeCloseTo(2000000,0);expect(work.state.view.span).toBe(100000);
  }else{await expect.poll(()=>Math.abs(work.state.view.span-8000000)).toBeLessThan(1);expect(work.state.view.center).toBeCloseTo(6000000,0);}
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  expect(work.state.chrom).toBe('chr1');expect(work.state.sequence).toBe(initial.sequence);expect(work.events.filter(e=>['edit','annotation','selection','load'].includes(e.type))).toEqual([]);expect(unexpected).toEqual([]);expect(errors).toEqual([]);
 }finally{await session.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]}).catch(()=>{});await session.detach();}
});
