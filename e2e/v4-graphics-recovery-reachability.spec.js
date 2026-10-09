import {test,expect} from '@playwright/test';

for(const layout of ['studio','immersive'])for(const size of [{name:'desktop',width:1440,height:1000},{name:'mobile',width:390,height:844}]){
  test(`${layout} ${size.name}: graphics recovery stays pointer reachable above a maximum-height dock`,async({page})=>{
    await page.setViewportSize({width:size.width,height:size.height});
    const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();
    let work=await(await page.request.post('/api/workspaces',{data:{name:'Maximum dock graphics recovery'}})).json();
    const sequence='ACGT'.repeat(24);
    for(const [type,payload]of [['load',{genome:'custom',chrom:'recovery-reachability',start:0,sequence,source:'SIMULATED',tracks:[]}],['view',{center:48,span:72,sceneLevel:'sequence'}]]){
      const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok()).toBeTruthy();work=(await response.json()).workspace;
    }
    await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:true,dockHeight:50},immersive:{dockOpen:true,dockHeight:50}}}));},{user:user.id,id:work.id,layout});
    await page.goto('/');const canvas=page.locator('.scene canvas'),dock=page.locator('.studio-bottom-dock');await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect(dock).toBeVisible();await expect(page.getByRole('slider',{name:'Conventional browser height',exact:true})).toHaveValue('50');
    expect(await canvas.evaluate(node=>{const gl=node.getContext('webgl2')||node.getContext('webgl'),extension=gl?.getExtension('WEBGL_lose_context');if(!extension)return false;extension.loseContext();return true;})).toBe(true);
    const retry=page.getByRole('button',{name:'Retry 3D',exact:true});await expect(retry).toBeVisible();await retry.scrollIntoViewIfNeeded();
    await expect.poll(()=>retry.evaluate(node=>{const rect=node.getBoundingClientRect(),x=rect.x+rect.width/2,y=rect.y+rect.height/2;return x>=0&&x<innerWidth&&y>=0&&y<innerHeight&&node.contains(document.elementFromPoint(x,y));})).toBe(true);
    await retry.click();await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('.scene-fallback')).toHaveCount(0);await expect(dock).toBeVisible();
    const after=await(await page.request.get(`/api/workspaces/${work.id}`)).json();expect(after.state.sequence).toBe(sequence);expect(after.events).toEqual(work.events);
  });
}
