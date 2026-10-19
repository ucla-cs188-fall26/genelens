import {test,expect} from '@playwright/test';

for(const layout of ['studio','immersive'])for(const width of [1440,760,390])test(`${layout} ${width}: metadata retry and details remain reachable with dock and inspector`,async({page})=>{
 await page.setViewportSize({width,height:900});
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();
 const created=await page.request.post('/api/workspaces',{data:{name:`Metadata toolbar ${layout} ${width}`}});expect(created.ok()).toBeTruthy();const work=await created.json();
 let metadataGets=0;
 // Explicit transient provider failure, not a biological/scientific fixture.
 // Retry uses the same supported assembly GET and then a partial size response.
 await page.route('**/api/genome/hg38/chromosomes',route=>{metadataGets++;return metadataGets===1?route.fulfill({status:503,json:{error:'SIMULATED transient metadata failure with full touch-readable details'}}):route.fulfill({json:[{name:'chr1',size:248956422}]});});
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:true,propertiesOpen:true},immersive:{dockOpen:true,propertiesOpen:true}}}));},{user:user.id,id:work.id,layout});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 const status=page.getByRole('status',{name:'Chromosome metadata',exact:true});await expect(status).toContainText('SIMULATED transient metadata failure');await expect(status).toHaveCount(1);
 const dock=page.getByRole('button',{name:'Toggle sequence dock',exact:true}),properties=page.getByRole('button',{name:'Toggle properties',exact:true});
 if(await dock.getAttribute('aria-pressed')!=='true')await dock.click();if(await properties.getAttribute('aria-pressed')!=='true')await properties.click();
 await expect(dock).toHaveAttribute('aria-pressed','true');await expect(properties).toHaveAttribute('aria-pressed','true');
 async function ownsHit(button){await button.scrollIntoViewIfNeeded();await expect(button).toBeVisible();expect(await button.evaluate(node=>{const r=node.getBoundingClientRect();return node.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));})).toBe(true);}
 const details=status.getByRole('button',{name:'Metadata details',exact:true});await ownsHit(details);await details.click();
 const dialog=page.getByRole('dialog',{name:'Chromosome metadata details',exact:true});await expect(dialog).toBeVisible();await expect(dialog).toContainText('SIMULATED transient metadata failure with full touch-readable details');await expect(page.getByRole('status',{name:'Chromosome metadata',exact:true})).toHaveCount(1);
 await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(details).toBeFocused();
 await expect(page.locator('.save-state')).toContainText('all changes saved');const posts=[];const listener=request=>{if(request.method()==='POST')posts.push(request.url());};page.on('request',listener);
 const retry=status.getByRole('button',{name:'Retry chromosome metadata',exact:true});await ownsHit(retry);await retry.click();await expect.poll(()=>metadataGets).toBe(2);await expect(status).toHaveCount(0);expect(posts).toEqual([]);page.off('request',listener);
 const zoom=page.getByRole('button',{name:'Zoom out',exact:true});await ownsHit(zoom);await zoom.click();await expect(dock).toHaveAttribute('aria-pressed','true');await expect(properties).toHaveAttribute('aria-pressed','true');
});
