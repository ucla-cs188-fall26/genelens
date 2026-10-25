import {openExactPrecision} from './helpers/exact-precision.js';
import {test,expect} from '@playwright/test';
for(const layout of ['studio','immersive'])test(`${layout}: returning from reference browsing preserves construct selection across collaborator insertion`,async({page,request})=>{
 const {user}=await(await page.request.post('/api/auth/guest',{data:{}})).json();let work=await(await page.request.post('/api/workspaces',{data:{name:`Working target ${layout}`}})).json();
 async function command(type,payload){const current=await(await page.request.get(`/api/workspaces/${work.id}`)).json();const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:current.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;}
 await command('load',{genome:'custom',chrom:'chrA',start:1000,sequence:'ACGT'.repeat(30),source:'SIMULATED',tracks:[]});await command('view',{center:1040,span:120,sceneLevel:'sequence',dockOpen:false});const original=work.state.sequence;
 const peer=await(await request.post('/api/auth/guest',{data:{}})).json(),invite=await(await page.request.post(`/api/workspaces/${work.id}/invite`,{data:{role:'editor'}})).json();const joined=await request.post('/api/join',{data:{invite:invite.invite}});expect(joined.ok()).toBeTruthy();expect(peer.user.id).not.toBe(user.id);
 // Custom constructs deliberately bypass chromosome metadata in production.
 // Exercise the actual search-adapter endpoint instead of a dormant metadata
 // route. These explicit synthetic suggestions make no public-genome claim.
 const simulatedSearches=[];
 await page.route('**/api/genome/custom/search?**',route=>{const query=new URL(route.request().url()).searchParams.get('q')||'',match=query.match(/^(chr[AB]):(\d+)-(\d+)$/);simulatedSearches.push(query);return route.fulfill({json:match?[{name:match[1],genome:'custom',chrom:match[1],start:Number(match[2])-1,end:Number(match[3]),source:'SIMULATED',description:'Synthetic coordinate test adapter; not public reference DNA'}]:[]});});
 await page.route('**/api/region?**',route=>{const query=new URL(route.request().url()).searchParams,start=Number(query.get('start')),end=Number(query.get('end'));return route.fulfill({json:{genome:'custom',chrom:query.get('chrom'),start,end,sequence:'A'.repeat(Math.min(100000,end-start)),source:'SIMULATED',tracks:[]}});});
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,id:work.id,layout});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 await page.getByRole('button',{name:'Select DNA in 3D',exact:true}).click();
 await openExactPrecision(page);
 const first=page.getByLabel('Selection first base',{exact:true}),last=page.getByLabel('Selection last base',{exact:true});await first.fill('3');await last.fill('4');await page.getByRole('button',{name:'Select exact interval',exact:true}).click();
 await expect.poll(async()=>{const current=await(await page.request.get(`/api/workspaces/${work.id}`)).json();return [current.state.selection?.start,current.state.selection?.end];}).toEqual([2,4]);
 async function browse(query,chrom){const search=page.getByLabel('Search genome',{exact:true});await search.fill(query);await search.press('Enter');const suggestion=page.getByRole('option').filter({has:page.locator('strong').filter({hasText:new RegExp('^'+chrom+'$')})});await expect(suggestion).toContainText('SIMULATED');await suggestion.click();expect(simulatedSearches).toContain(query);await expect.poll(async()=>{const current=await(await page.request.get(`/api/workspaces/${work.id}`)).json();return current.state.browseLocation?.chrom;}).toBe(chrom);}
 await browse('chrB:1-100','chrB');
 const parent=await(await request.get(`/api/workspaces/${work.id}`)).json();const remote=await request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:parent.revision,type:'edit',payload:{start:0,end:0,sequence:'AAA'}}});expect(remote.ok(),await remote.text()).toBeTruthy();work=(await remote.json()).workspace;expect(work.events.at(-1).userId).toBe(peer.user.id);const edited=work.state.sequence;
 await browse('chrA:1001-1123','chrA');await expect(first).toHaveValue('6');await expect(last).toHaveValue('7');
 const current=await(await page.request.get(`/api/workspaces/${work.id}`)).json();expect(current.state.sequence).toBe(edited);expect(current.state.sequence.slice(5,7)).toBe(original.slice(2,4));expect(current.state.genome).toBe('custom');expect(current.state.chrom).toBe('chrA');
});
