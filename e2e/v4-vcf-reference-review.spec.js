import {test,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';

// Actual parser worker and authoritative import route. Synthetic custom DNA,
// not a claim about any public reference assembly or provider correctness.
for(const layout of ['Studio','Immersive'])test(`${layout}: VCF review checks original baseline rather than edited DNA`,async({page})=>{
 const auth=await(await page.request.post('/api/auth/guest',{data:{}})).json();
 let work=await(await page.request.post('/api/workspaces',{data:{name:'VCF original baseline'}})).json();
 const event=async(type,payload)=>{const r=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(r.ok(),await r.text()).toBeTruthy();work=(await r.json()).workspace;};
 await event('load',{genome:'custom',chrom:'fixture',start:0,sequence:'ACGT'.repeat(24),source:'Imported',tracks:[]});
 await event('edit',{start:0,end:1,sequence:'T'});
 const saved=work.state.sequence,errors=[],requests=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',r=>{if(r.url().endsWith('/import-tracks')&&r.method()==='POST')requests.push(r.postDataJSON());});
 await page.addInitScript(({user,id})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+user,JSON.stringify({workspaceId:id}));},{user:auth.user.id,id:work.id});
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 const layouts=page.getByRole('group',{name:'Workspace layout'});await layouts.getByRole('button',{name:layout,exact:true}).click();await expect(page.locator('.app')).toHaveAttribute('data-layout',layout.toLowerCase());
 await invokeWorkspaceCommand(page,'Import sequence, tracks or project');
 const dialog=page.getByRole('dialog',{name:'Import into BioLens',exact:true});
 await dialog.getByRole('textbox',{name:'Import content'}).fill('##fileformat=VCFv4.5\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\nfixture\t1\tmatch\tA\tG\t.\tPASS\t.\nfixture\t2\tmismatch\tA\tG\t.\tPASS\t.\n');
 const review=dialog.getByRole('region',{name:'VCF reference review'});
 await expect(review).toContainText('original custom fixture [0, 96)');
 await expect(review).toContainText('match: REF matches');await expect(review).toContainText('mismatch: Reference allele mismatch');
 expect(requests).toHaveLength(0);
 await expect(dialog.getByLabel('Import destination',{exact:true})).toContainText(`Working workspace ID ${work.id}`);
 await dialog.getByRole('button',{name:'Attach 2 evidence records',exact:true}).click();await expect(dialog).toHaveCount(0);
 work=await(await page.request.get(`/api/workspaces/${work.id}`)).json();
 expect(work.state.sequence).toBe(saved);expect(work.state.reference).toBe('ACGT'.repeat(24));
 expect(work.state.tracks.at(-1).features.flatMap(f=>f.details.variantRecords).map(v=>v.referenceMatch)).toEqual([true,false]);
 expect(requests[0].context.referenceBaselineHash).toMatch(/^[a-f0-9]{64}$/);
 expect(errors).toEqual([]);
});
