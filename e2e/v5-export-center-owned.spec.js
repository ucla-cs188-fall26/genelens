import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
import {verifyProjectArchive} from '../shared/project-archive.js';

for(const layout of ['studio','immersive'])test(`${layout}: Export reviews exact original artifacts before browser download without workspace mutations`,async({page},testInfo)=>{
 const user={id:'SIMULATED-export-'+layout,name:'SIMULATED export viewer',guest:false};
 const originals=[{id:'observed-1',start:0,end:1,unknown:{retained:'first'}},{id:'observed-1',start:0,end:1,unknown:{retained:'repeat'}}];
 const summary={id:'summary',name:'SIMULATED observed export summary',kind:'gene',start:0,end:4,details:{unknownSummary:'KEEP',aggregation:{method:'overlapping-record-count',count:3,originalFeatures:originals}}};
 const initial=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'SIMULATED-export',start:0,sequence:'ACGT',source:'SIMULATED',tracks:[{id:'supplied-observations',name:'SIMULATED imported observations',kind:'genes',source:'user',assembly:'custom',features:[summary]}]}});
 const record={id:'SIMULATED-original-run',kind:'tissue',manifest:{id:'SIMULATED-run',scope:'scenario',inputs:{note:'ORIGINAL recorded input'}},input:{note:'ORIGINAL recorded input'},result:{unknown:[1,2,3]},extra:{retained:true}};
 initial.researchRuns=[record];
 initial.annotations=[{id:'SIMULATED-boundary',label:'SIMULATED boundary note',start:2,end:2},{id:'SIMULATED-interval',label:'SIMULATED interval',start:1,end:3}];
 const work={id:'SIMULATED-export-'+layout,owner:'SIMULATED-other-owner',members:['SIMULATED-other-owner',user.id],roles:{[user.id]:'viewer'},initial,state:structuredClone(initial),revision:0,events:[]},canonical=structuredClone(work);
 const writes=[],unknown=[],errors=[];let structureReads=0,overflow=false;
 const keep=(rows,value)=>{if(rows.length>=32)overflow=true;else rows.push(value);};
 await page.addInitScript(({actor,id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));
  localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{actor:user.id,id:work.id,layout});
 page.on('pageerror',error=>keep(errors,error.message.slice(0,2000)));
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()!=='GET'){keep(writes,{path,method:request.method(),bytes:Buffer.byteLength(request.postData()||'')});return route.fulfill({status:403,json:{error:'Export fixture authorizes no mutation'}});}
  let value;
  if(path==='/api/auth/me')value={user};else if(path==='/api/workspaces')value=[work];else if(path===`/api/workspaces/${work.id}`)value=work;
  else if(path===`/api/workspaces/${work.id}/structure-evidence`){structureReads++;value=[];}
  else if(path==='/api/organisms'||path.endsWith('/chromosomes')||path.endsWith('/models')||path.includes('/alphafold/'))value=[];
  else if(path.endsWith('/computation-policies'))value={policies:[],runs:[]};
  else{keep(unknown,path);return route.fulfill({status:404,json:{error:'Undeclared export fixture read'}});}
  return route.fulfill({json:value});
 });
 const command=async label=>{
  await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');
  const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill(label);await palette.getByRole('button',{name:label,exact:true}).click();await expect(palette).toHaveCount(0);
 };
 let downloadOrdinal=0;
 const download=async(dialog,label,filename)=>{
  await dialog.getByRole('button',{name:label,exact:true}).click();
  const pending=page.waitForEvent('download');await dialog.getByRole('button',{name:'Download selected artifact',exact:true}).click();
  const result=await pending;expect(result.suggestedFilename()).toBe(filename);expect(await result.failure()).toBeNull();
  const path=testInfo.outputPath(`export-${++downloadOrdinal}-${filename}`);await result.saveAs(path);
  await expect(dialog.getByRole('status').filter({hasText:`Download requested: ${filename}`})).toBeVisible();return readFile(path,'utf8');
 };
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  await command('Accessible feature list');const evidence=page.getByRole('dialog',{name:'Genomic evidence records',exact:true});
  await evidence.getByRole('button',{name:/SIMULATED observed export summary /}).click();await expect(evidence).toHaveCount(0);
  await command('Export…');const dialog=page.getByRole('dialog',{name:'Export',exact:true});await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(work.id);await expect(dialog).toContainText('saved revision 0');expect(structureReads).toBe(0);expect(writes).toEqual([]);
  for(const name of ['Workspace','Selected evidence','Sequence','Analysis run','Recovery originals'])await expect(dialog.getByRole('button',{name,exact:true})).toBeVisible();
  const archive=JSON.parse(await download(dialog,'Workspace archive','biolens-workspace.json'));expect(archive.workspace.id).toBe(work.id);expect(await verifyProjectArchive(archive)).toBe(true);expect(structureReads).toBe(1);
  await dialog.getByRole('button',{name:'Selected evidence',exact:true}).click();
  const observed=JSON.parse(await download(dialog,'Selected retained original observations','biolens-retained-original-records.json'));expect(observed.originalRecords).toEqual(originals);expect(observed.summary.details.unknownSummary).toBe('KEEP');expect(observed.summary.details.aggregation.count).toBe(3);expect(observed.summary.details.aggregation.originalFeatures).toBeUndefined();
  await dialog.getByRole('button',{name:'Sequence',exact:true}).click();
  await dialog.getByRole('button',{name:'Compatible working-copy difference',exact:true}).click();await expect(dialog.getByRole('button',{name:'Download selected artifact',exact:true})).toBeDisabled();await expect(dialog.getByRole('region',{name:'Export scope',exact:true})).toContainText('requires a verified reference window');
  await expect(dialog.getByRole('region',{name:'VCF compatibility review',exact:true})).toContainText('requires a verified reference window');
  expect(await download(dialog,'Working DNA','sequence.fasta')).toContain('ACGT');
  await dialog.getByRole('button',{name:'Mapped interval annotations',exact:true}).click();const omissions=dialog.getByRole('region',{name:'BED omission review',exact:true});await expect(omissions).toContainText('1 of 2 annotation occurrences omitted');await expect(omissions).toContainText('SIMULATED boundary note');await expect(omissions).toContainText('Zero-length');
  const bed=await download(dialog,'Mapped interval annotations','annotations.bed');expect(bed).toContain('SIMULATED interval');expect(bed).not.toContain('SIMULATED boundary note');
  await dialog.getByRole('button',{name:'Analysis run',exact:true}).click();expect(JSON.parse(await download(dialog,'Research: tissue','biolens-researchRuns-1.json'))).toEqual(record);
  await dialog.getByRole('button',{name:'Recovery originals',exact:true}).click();expect(JSON.parse(await download(dialog,'Original retained operations','biolens-pending-operations.json'))).toEqual([]);
  await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();await expect(dialog).toHaveCount(0);await expect(page.getByRole('combobox',{name:'Search genome',exact:true})).toBeFocused();
  expect(work).toEqual(canonical);expect(writes).toEqual([]);expect(errors).toEqual([]);expect(unknown).toEqual([]);expect(overflow).toBe(false);
 }finally{await testInfo.attach('export-terminal-ledger',{body:JSON.stringify({layout,writes,unknown,errors,overflow,structureReads,downloads:downloadOrdinal,qualification:'SIMULATED controlled read-only workspace; real browser downloads and original producers, no scientific/provider execution'}),contentType:'application/json'});}
});
