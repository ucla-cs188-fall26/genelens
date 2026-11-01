import {chromium} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
const output=process.env.BIOLENS_BLINK_OUTPUT||'D:/BioLens-Verification-Archive/audits/live-zoom-blink-20261101';
const baseURL=process.env.BIOLENS_BLINK_URL||'http://127.0.0.1:5173';
await mkdir(output,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--use-angle=d3d11','--ignore-gpu-blocklist','--enable-webgl']});
try {
 const context=await browser.newContext({baseURL,viewport:{width:1440,height:1000}}),page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const network=[];page.on('requestfailed',request=>{if(network.length<128)network.push({kind:'failed',url:request.url(),error:request.failure()?.errorText});});
 page.on('response',response=>{if(response.status()>=400&&network.length<128)network.push({kind:'http',url:response.url(),status:response.status()});});
 const json=async response=>{if(!response.ok())throw Error(await response.text());return response.json();};
 const {user}=await json(await context.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await context.request.post('/api/workspaces',{data:{name:'Loading and zoom blink investigation'}}));
 for(const [type,payload] of [['load',{demonstration:true}],['view',{center:5226267,span:1800,sceneLevel:'sequence',dockOpen:false,camera:null}]])work=(await json(await context.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;
 await page.addInitScript(({actor,id})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));}, {actor:user.id,id:work.id});
 await page.goto('/');await page.locator('.scene canvas').waitFor({state:'visible',timeout:60000});
 await page.screenshot({path:output+'/initial.png'});
 await page.evaluate(()=>{
  const canvas=document.querySelector('.scene canvas'),key=Object.keys(canvas).find(k=>k.startsWith('__reactFiber$'));let f=canvas[key],root;
  for(let depth=0;f&&depth<80;depth++,f=f.return){for(let h=f.memoizedState,i=0;h&&i<256;h=h.next,i++){if(h.memoizedState?.current?.gl?.domElement===canvas)root=h.memoizedState.current;}}
  if(!root?.scene)throw Error('Canvas scene unavailable');
  window.blinkFrames=[];window.blinkPhase='initial';window.blinkDone=false;
  const frame=()=>{const roles={},hidden={};root.scene.traverse(o=>{if(!o.isMesh&&!o.isLine)return;const role=o.userData?.diagnosticRole||o.userData?.genomicTarget||o.type;let visible=true;for(let p=o;p;p=p.parent)if(!p.visible)visible=false;const target=visible?roles:hidden;target[role]=(target[role]||0)+(o.isInstancedMesh?o.count:1);});window.blinkFrames.push({t:performance.now(),phase:window.blinkPhase,roles,hidden,canvasVisible:getComputedStyle(canvas).visibility,camera:root.camera.position.toArray()});if(!window.blinkDone&&window.blinkFrames.length<2400)requestAnimationFrame(frame);};requestAnimationFrame(frame);
 });
 const box=await page.locator('.scene canvas').boundingBox();await page.mouse.move(box.x+box.width*.5,box.y+box.height*.5);
 for(const [phase,delta] of [['zoom-in',-120],['zoom-out',120],['zoom-in-again',-120]]){
  await page.evaluate(phase=>window.blinkPhase=phase,phase);
  for(let i=0;i<16;i++){await page.mouse.wheel(0,delta);await page.waitForTimeout(140);}
  await page.screenshot({path:output+'/'+phase+'.png'});
 }
 await page.waitForTimeout(1500);const frames=await page.evaluate(()=>{window.blinkDone=true;return window.blinkFrames;});
 await writeFile(output+'/frames.json',JSON.stringify({baseURL,errors,network,frames}));
 console.log(JSON.stringify({output,errors,network,frames:frames.length,phases:[...new Set(frames.map(f=>f.phase))]}));
}finally{await browser.close();}
