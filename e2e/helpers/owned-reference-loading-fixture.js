import {expect} from '@playwright/test';
import {applyAction} from '../../shared/model.js';
import {createProjectArchive,verifyProjectArchive} from '../../shared/project-archive.js';
import {validateProjectBundle} from '../../shared/import-format.js';
import {WORKSPACE_SHAPE_HEADER} from '../../server/workspace-json-publication.js';

// Real original workspace HTTP/source headers; external UCSC data alone is SIMULATED.
export async function ownedReferenceLoadingFixture(page,layout){
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBe(true);const {user}=await auth.json();
 const created=await page.request.post('/api/workspaces',{data:{name:'Owned reference loading '+layout}});expect(created.ok()).toBe(true);let work=await created.json();
 const original='A'.repeat(120),load={id:crypto.randomUUID(),revision:++work.revision,userId:user.id,time:Date.now(),type:'load',payload:{genome:'hg38',chrom:'chr1',start:1000,sequence:original,source:'UCSC',tracks:[]}};
 work.state=applyAction(work.state,load);work.events.push(load);
 const archive=await createProjectArchive(work);validateProjectBundle(archive);expect(await verifyProjectArchive(archive)).toBe(true);
 const imported=await page.request.post('/api/workspaces/import',{data:archive});expect(imported.ok(),await imported.text()).toBe(true);work=await imported.json();
 const viewed=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type:'view',payload:{center:1060,span:120,sceneLevel:'sequence',dockOpen:true,geneView:false,camera:null,reducedMotion:true}}});expect(viewed.ok(),await viewed.text()).toBe(true);
 const read=async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok()).toBe(true);return response.json();};
 const baseline=await read(),requests=[],errors=[],unintended=[],nativeReads=[];
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/\/api\/.*(?:optimize|research|train|generate|alphafold|similarity)/.test(new URL(request.url()).pathname))unintended.push(request.url());});
 page.on('response',response=>{if(new URL(response.url()).pathname===`/api/workspaces/${work.id}`&&response.request().method()==='GET')nativeReads.push(response.headers()[WORKSPACE_SHAPE_HEADER.toLowerCase()]);});
 await page.route('**/api/organisms',route=>route.fulfill({json:[{id:'hg38',name:'SIMULATED external reference'}]}));
 await page.route('**/api/genome/hg38/**',route=>{
  const url=new URL(route.request().url());let json;
  if(url.pathname.endsWith('/chromosomes'))json=[{name:'chr1',size:2000000},{name:'chr2',size:2000000}];
  else if(url.pathname.endsWith('/search'))json=[];
  else if(url.pathname.endsWith('/chromosome-overview'))json={genome:'hg38',chrom:url.searchParams.get('chrom'),size:2000000,genes:[],bins:[]};
  else if(url.pathname.endsWith('/tracks'))json=[];
  else return route.fulfill({status:400,json:{error:'Unexpected controlled external endpoint'}});
  return route.fulfill({json});
 });
 await page.route('**/api/region?*',route=>{const url=new URL(route.request().url()),start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end')),chrom=url.searchParams.get('chrom');requests.push({chrom,start,end,purpose:url.searchParams.get('purpose'),tracks:url.searchParams.get('tracks')});return route.fulfill({json:{genome:'hg38',chrom,start,end,sequence:'C'.repeat(end-start),source:'UCSC',sourceVersion:'controlled-reference-v1',tracks:[],warnings:[],fetchedAt:'2026-10-31T00:00:00Z'}});});
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:false,motifs:true,orfs:false,guides:false,primers:false,transcripts:false}));localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},{actor:user.id,id:work.id,layout});

 return {work,user,baseline,read,requests,errors,unintended,nativeReads};
}
