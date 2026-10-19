import {test,expect} from '@playwright/test';
for(const layout of ['studio','immersive'])test(`${layout}: saved annotation inspection follows identity and preserves project DNA across reference browsing`,async({page})=>{
 const {user}=await(await page.request.post('/api/auth/guest',{data:{}})).json();
 let work=await(await page.request.post('/api/workspaces',{data:{name:`Inspector ${layout}`}})).json();
 async function command(type,payload){const current=await(await page.request.get(`/api/workspaces/${work.id}`)).json();const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:current.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;}
 await command('load',{genome:'custom',chrom:'inspector',start:100,sequence:'ACGT'.repeat(60),source:'SIMULATED',tracks:[]});
 await command('annotation',{kind:'pin',boundary:0,start:0,end:0,label:'Before first'});const pin=work.state.annotations.at(-1).id;
 await command('annotation',{kind:'highlight',label:'Remote reference',anchor:{domain:'reference',kind:'interval',assembly:'hg19',contig:'chr11',start:500,end:520}});const ref=work.state.annotations.at(-1).id;
 const dna=work.state.sequence;
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,id:work.id,layout});
 await page.goto('/');
 await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);
 await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 async function inspect(id){await page.locator('.studio-menu > summary').filter({hasText:/^Annotate$/}).click();await page.getByRole('button',{name:'Search and manage annotations',exact:true}).click();const row=page.getByRole('region',{name:'Project annotations',exact:true}).locator('article').filter({has:page.getByLabel(`Rename annotation ${id}`,{exact:true})});await row.locator('button[title="Inspect annotation; Ctrl-click to frame"]').click();}
 const inspector=page.getByLabel('Saved annotation inspection',{exact:true});
 await inspect(pin);await expect(inspector).toContainText('Before the first base');await expect(inspector.getByRole('link',{name:'Open in UCSC',exact:true})).toHaveCount(0);
 await command('updateAnnotation',{id:pin,label:'Renamed boundary'});await expect(inspector.getByRole('heading',{name:'Renamed boundary',exact:true})).toBeVisible();
 await command('removeAnnotation',{id:pin});await expect(inspector).toContainText('Deleted annotation');await expect(inspector.getByRole('button')).toHaveCount(0);
 await command('restoreAnnotation',{id:pin});await expect(inspector.getByRole('button',{name:'Show in working construct',exact:true})).toBeEnabled();
 await inspect(ref);const link=inspector.getByRole('link',{name:'Open in UCSC',exact:true});
 const url=new URL(await link.getAttribute('href'));expect(url.searchParams.get('db')).toBe('hg19');expect(url.searchParams.get('position')).toBe('chr11:501-520');
 const outgoing=page.waitForRequest(request=>request.method()==='POST'&&request.url().endsWith(`/workspaces/${work.id}/events`)&&request.postDataJSON()?.type==='browse');
 await inspector.getByRole('button',{name:'Browse reference interval',exact:true}).click();
 const payload=(await outgoing).postDataJSON().payload;expect({genome:payload.genome,chrom:payload.chrom,start:payload.start,end:payload.end}).toEqual({genome:'hg19',chrom:'chr11',start:500,end:520});
 await expect.poll(async()=>{const current=await(await page.request.get(`/api/workspaces/${work.id}`)).json();return current.state.browseLocation;}).toMatchObject({genome:'hg19',chrom:'chr11',start:500,end:520});
 await expect(inspector.getByRole('heading',{name:'Remote reference',exact:true})).toBeVisible();
 const current=await(await page.request.get(`/api/workspaces/${work.id}`)).json();expect(current.state.sequence).toBe(dna);expect(current.state.genome).toBe('custom');expect(current.state.chrom).toBe('inspector');
 expect(current.state.annotations.find(a=>a.id===ref).anchor).toMatchObject({domain:'reference',assembly:'hg19',contig:'chr11',start:500,end:520});
});
