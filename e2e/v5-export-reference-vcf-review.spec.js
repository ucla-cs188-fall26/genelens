import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';

for(const layout of ['studio','immersive'])test(`${layout}: VCF review distinguishes unchanged reference DNA from a boundary edit before download`,async({page},testInfo)=>{
 const user={id:'SIMULATED-vcf-review-'+layout,name:'SIMULATED VCF viewer',guest:false};
 const initial=applyAction(initialState(),{id:'SIMULATED-load',type:'load',payload:{genome:'hg38',chrom:'chr11',start:100,sequence:'ACGT',source:'SIMULATED reference fixture',tracks:[]}});
 let work={id:'SIMULATED-vcf-'+layout,owner:user.id,members:[user.id],roles:{[user.id]:'viewer'},initial,state:structuredClone(initial),revision:0,events:[]};
 const writes=[],unknown=[],errors=[];let downloads=0,overflow=false;const keep=(rows,value)=>{if(rows.length>=32)overflow=true;else rows.push(value);};page.on('download',()=>downloads++);page.on('pageerror',error=>keep(errors,error.message.slice(0,2000)));
 await page.addInitScript(({actor,id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));
  localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{actor:user.id,id:work.id,layout});
 await page.route('**/api/**',async route=>{
  const request=route.request(),url=new URL(request.url()),path=url.pathname;
  if(request.method()!=='GET'){keep(writes,{path,method:request.method()});return route.fulfill({status:403,json:{error:'Review authorizes no mutation'}});}
  let value;if(path==='/api/auth/me')value={user};else if(path==='/api/workspaces')value=[work];else if(path===`/api/workspaces/${work.id}`)value=work;
  else if(path==='/api/organisms'||path==='/api/genome/hg38/tracks'||path.endsWith('/chromosomes')||path.endsWith('/models')||path.includes('/alphafold/'))value=[];
  else if(path.endsWith('/computation-policies'))value={policies:[],runs:[]};
  else if(path==='/api/region'){const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));expect(end-start).toBeLessThanOrEqual(100000);value={genome:'hg38',chrom:'chr11',start,end,sequence:'N'.repeat(end-start),source:'SIMULATED browsing scaffold',sourceVersion:'SIMULATED-v1',tracks:[]};}
  else{keep(unknown,path);return route.fulfill({status:404,json:{error:'Undeclared VCF fixture read'}});}return route.fulfill({json:value});
 });
 async function open(){
  await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');
  const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill('Export…');await palette.getByRole('button',{name:'Export…',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Export',exact:true});
  await dialog.getByRole('button',{name:'Sequence',exact:true}).click();await dialog.getByRole('button',{name:'Compatible working-copy difference',exact:true}).click();return dialog;
 }
 try{
  const unchanged=structuredClone(work);await page.goto('/');let dialog=await open();const review=dialog.getByRole('region',{name:'VCF compatibility review',exact:true});await expect(review).toContainText('headers with no variant rows');await expect(dialog.getByRole('button',{name:'Download selected artifact',exact:true})).toBeEnabled();
  const pending=page.waitForEvent('download');await dialog.getByRole('button',{name:'Download selected artifact',exact:true}).click();const download=await pending;expect(download.suggestedFilename()).toBe('working-copy-difference.vcf');const output=testInfo.outputPath('unchanged-reference.vcf');await download.saveAs(output);const text=await readFile(output,'utf8');expect(text).toContain('##fileformat=VCFv4.3');expect(text.split('\n').filter(line=>line&&!line.startsWith('#'))).toEqual([]);expect(work).toEqual(unchanged);
  const event={id:'SIMULATED-boundary-edit',revision:1,type:'edit',payload:{start:0,end:1,sequence:''}};work={...work,state:applyAction(initial,event),revision:1,events:[event]};const boundary=structuredClone(work);
  await page.reload();dialog=await open();await expect(dialog.getByRole('region',{name:'VCF compatibility review',exact:true})).toContainText('additional verified reference flank');await expect(dialog.getByRole('button',{name:'Download selected artifact',exact:true})).toBeDisabled();expect(downloads).toBe(1);expect(work).toEqual(boundary);expect(writes).toEqual([]);expect(unknown).toEqual([]);expect(errors).toEqual([]);expect(overflow).toBe(false);
 }finally{await testInfo.attach('vcf-reference-review-ledger',{body:JSON.stringify({layout,downloads,writes,unknown,errors,overflow,qualification:'SIMULATED reference-backed document and read-only API, actual original VCF plan/browser download; no provider or biological validation'}),contentType:'application/json'});}
});
