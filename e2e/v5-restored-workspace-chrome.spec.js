import {test,expect} from '@playwright/test';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
for(const initialLayout of ['studio','immersive'])test(initialLayout+': original chrome retains both layout choices and the same live canvas',async({page},testInfo)=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:'Restored original workspace chrome'}}));
 work=(await json(await page.request.post('/api/workspaces/'+work.id+'/events',{data:{id:crypto.randomUUID(),revision:work.revision,type:'load',payload:{genome:'custom',chrom:'SIMULATED-chrome',sequence:'AACCGGTTAACC',start:0,source:'SIMULATED',tracks:[]}}}))).workspace;
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{actor:user.id,id:work.id,layout:initialLayout});
 const scientificRequests=[],errors=[];page.on('request',request=>{const path=new URL(request.url()).pathname;if(request.method()==='POST'&&(path.startsWith('/api/optimize/')||path.includes('/research/')))scientificRequests.push(path);});page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');const app=page.locator('.app'),canvas=page.locator('.scene canvas').first();await expect(app).toHaveAttribute('data-layout',initialLayout);await expect(canvas).toHaveAttribute('data-interaction-ready','true');const originalCanvas=await canvas.elementHandle();
 const assertChrome=async layout=>{
  await expect(app).toHaveAttribute('data-layout',layout);await expect(page.locator('.topbar .brand')).toContainText('BioLens');await expect(page.locator('.topbar .studio-menubar')).toBeVisible();await expect(page.locator('.topbar .header-actions')).toBeVisible();await expect(page.getByRole('navigation',{name:'Workspace modes',exact:true})).toBeVisible();await expect(page.getByRole('group',{name:'Workspace layout',exact:true})).toBeVisible();await expect(page.locator('.browser-card > .viewer-toolbar')).toBeVisible();await expect(page.locator('.browser-card > .short-scene-hud')).toHaveCount(1);await expect(page.locator('.immersive-topbar,.immersive-frame,.workspace-quiet-status')).toHaveCount(0);expect(await canvas.evaluate((node,original)=>node===original&&node.isConnected,originalCanvas)).toBe(true);
 };
 const other=initialLayout==='studio'?'immersive':'studio';
 for(const layout of [initialLayout,other]){
  if((await app.getAttribute('data-layout'))!==layout)await page.getByRole('group',{name:'Workspace layout',exact:true}).getByRole('button',{name:layout==='studio'?'Studio':'Immersive',exact:true}).click();await assertChrome(layout);
  const menu=page.locator('.studio-menubar details').filter({has:page.locator('summary').filter({hasText:/^View$/})});await menu.locator('summary').click();await menu.getByRole('button',{name:'Sequence dock',exact:true}).click();await expect(page.locator('.studio-bottom-dock')).toBeVisible();expect(await canvas.evaluate((node,original)=>node===original&&node.isConnected,originalCanvas)).toBe(true);
  await testInfo.attach('restored-'+layout,{body:await page.screenshot({path:testInfo.outputPath('restored-'+layout+'.png')}),contentType:'image/png'});
 }
 await page.getByRole('group',{name:'Workspace layout',exact:true}).getByRole('button',{name:initialLayout==='studio'?'Studio':'Immersive',exact:true}).click();await assertChrome(initialLayout);
 expect(scientificRequests).toEqual([]);expect(errors).toEqual([]);await originalCanvas.dispose();
});
