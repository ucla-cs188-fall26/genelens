import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';

// Real workspace/import routes and authoritative cached chromosome catalogs.
// Only reference DNA/evidence reads are synthetic, not claims about hg38/mm39 bases.
for(const layout of ['Studio','Immersive'])test(`${layout}: previewed foreign assembly keeps every contig and unknown imports stay unmapped`,async({page})=>{
 const auth=await (await page.request.post('/api/auth/guest',{data:{}})).json();
 let work=await (await page.request.post('/api/workspaces',{data:{name:'Synthetic source-context import'}})).json();
 const event=async(type,payload)=>{const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;};
 const read=async()=>(await page.request.get(`/api/workspaces/${work.id}`)).json();
 await event('load',{genome:'hg38',chrom:'chr1',start:0,sequence:'ACGT'.repeat(24),source:'UCSC',tracks:[]});
 await event('browse',{genome:'mm39',chrom:'chr1',start:0,end:96});
 const original=work.state.sequence,requests=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().includes('/import-tracks')&&r.method()==='POST')requests.push(r.postDataJSON());});
 await page.route('**/api/region?*',route=>{const u=new URL(route.request().url()),start=Number(u.searchParams.get('start')),end=Number(u.searchParams.get('end'));return route.fulfill({json:{genome:u.searchParams.get('genome'),chrom:u.searchParams.get('chrom'),start,end,sequence:'A'.repeat(end-start),source:'Synthetic reference fixture',tracks:[],warnings:[]}});});
 await page.route('**/api/genome/*/tracks*',r=>r.fulfill({json:[]}));
 await page.addInitScript(({user,id})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+user,JSON.stringify({workspaceId:id}));},{user:auth.user.id,id:work.id});
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 const layouts=page.getByRole('group',{name:'Workspace layout'});await layouts.getByRole('button',{name:layout,exact:true}).click();await expect(layouts.getByRole('button',{name:layout,exact:true})).toHaveAttribute('aria-pressed','true');
 async function openImport(){await page.locator('.studio-menu > summary').filter({hasText:/^File$/}).click();await page.getByRole('button',{name:'Import sequence, tracks or project',exact:true}).click();return page.getByRole('dialog',{name:'Import into BioLens',exact:true});}
 let dialog=await openImport();await expect(dialog.getByRole('combobox',{name:'Import assembly'})).toContainText('mm39');
 const text='chr1\t2\t8\tmouse-one\nchr2\t10\t20\tmouse-two';await dialog.getByRole('textbox',{name:'Import content'}).fill(text);await expect(dialog).toContainText('2 intervals');
 expect((await read()).state.tracks).toEqual([]);
 await dialog.getByRole('button',{name:'Import previewed data',exact:true}).click();await expect(dialog).toHaveCount(0);
 work=await read();expect(work.state.sequence).toBe(original);expect(work.state.genome).toBe('hg38');expect(work.state.tracks.map(t=>[t.assembly,t.contig,t.features[0].name])).toEqual([['mm39','chr1','mouse-one'],['mm39','chr2','mouse-two']]);
 expect(requests[0].context).toMatchObject({workspaceId:work.id,assembly:'mm39',coordinatePolicy:'declared-assembly',format:'bed'});
 async function records(){await page.locator('.studio-menu > summary').filter({hasText:/^View$/}).click();await page.getByRole('button',{name:'Accessible feature list',exact:true}).click();return page.getByRole('dialog',{name:'Genomic evidence records',exact:true});}
 let list=await records();await expect(list.getByRole('button',{name:/mouse-one/})).toBeVisible();await expect(list.getByRole('button',{name:/mouse-two/})).toHaveCount(0);await list.getByRole('button',{name:'Close dialog',exact:true}).click();
 const search=page.getByRole('combobox',{name:'Search genome',exact:true});await search.fill('chr2:1-96');await search.press('Enter');
 const destination=page.getByRole('listbox').getByRole('option').filter({hasText:'chr2:1'});
 await expect(destination).toHaveCount(1);await destination.click();
 await expect.poll(async()=>(await read()).state.browseLocation?.chrom).toBe('chr2');
 list=await records();await expect(list.getByRole('button',{name:/mouse-two/})).toBeVisible();await expect(list.getByRole('button',{name:/mouse-one/})).toHaveCount(0);await list.getByRole('button',{name:'Close dialog',exact:true}).click();
 await page.locator('.studio-menu > summary').filter({hasText:/^View$/}).click();await page.locator('.studio-menu[open]').getByRole('button',{name:'Frame opened DNA',exact:true}).click();
 list=await records();await expect(list.getByRole('button',{name:/mouse-(one|two)/})).toHaveCount(0);await list.getByRole('button',{name:'Close dialog',exact:true}).click();
 work=await read();expect(work.state.sequence).toBe(original);
 const captured=structuredClone(work.state.tracks);await event('edit',{start:4,end:4,sequence:'AA'});expect(work.state.tracks).toEqual(captured);
 const stale=await page.request.post(`/api/workspaces/${work.id}/import-tracks`,{data:requests[0]});expect(stale.status()).toBe(409);
 dialog=await openImport();await dialog.getByRole('combobox',{name:'Import assembly'}).selectOption('unresolved');await dialog.getByRole('textbox',{name:'Import content'}).fill('unknownContig\t0\t5\tunplaced');await expect(dialog).toContainText('Assembly unresolved — unmapped');
 await dialog.getByRole('button',{name:'Import previewed data',exact:true}).click();await expect(dialog).toHaveCount(0);work=await read();expect(work.state.tracks.at(-1)).toMatchObject({assembly:null,status:'unavailable',contig:'unknownContig'});expect(work.state.tracks.at(-1).features[0].anchor.assembly).toBeNull();expect(work.state.sequence).toBe(original.slice(0,4)+'AA'+original.slice(4));expect(errors).toEqual([]);
 await page.locator('.studio-menu > summary').filter({hasText:/^File$/}).click();const download=page.waitForEvent('download');await page.getByRole('button',{name:'Export workspace',exact:true}).first().click();const bundle=JSON.parse(await fs.readFile(await(await download).path(),'utf8'));const exported=bundle.workspace.state.tracks;
 expect(exported.flatMap(t=>t.features).map(f=>f.name).sort()).toEqual(['mouse-one','mouse-two','unplaced']);expect(exported.at(-1).features[0].anchor.assembly).toBeNull();
});
