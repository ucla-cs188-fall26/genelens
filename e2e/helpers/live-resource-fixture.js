import {expect} from '@playwright/test';
import {fulfillEvidenceFixture} from './evidence-progress-fixture.js';
import {initialState,applyAction,inverseAction} from '../../shared/model.js';
import {evidenceTiles} from '../../shared/evidence-viewport.js';

export const RESOURCE_OWNER='live-resource-work';
export const SOURCE_VERSION='synthetic-resource-v1';
export const SOURCE_ID='fixture-signal';
export const CONTIG_SIZE=16*1024*1024;
export const sourceKey=tile=>`${SOURCE_ID}:hg38:chrFixture:${tile.start}:${tile.end}`;
export const sortedTiles=(center,span)=>evidenceTiles(center,span,CONTIG_SIZE).sort((a,b)=>Number(!(a.end>center-span/2&&a.start<center+span/2))-Number(!(b.end>center-span/2&&b.start<center+span/2))||Math.abs((a.start+a.end)/2-center)-Math.abs((b.start+b.end)/2-center));

export async function resourceSnapshot(page){
 return page.evaluate(owner=>{const detail={requestId:'live-resource-check',expectedOwner:owner};window.dispatchEvent(new CustomEvent('biolens:resource-snapshot',{detail}));return detail.snapshot;},RESOURCE_OWNER);
}
export async function openDetails(summary){if(await summary.locator('..').getAttribute('open')===null)await summary.click();}
export async function visibleEvidence(page){
 const outer=page.locator('summary').filter({hasText:/^Evidence sources and coverage/});
 if(!await outer.isVisible())await page.getByRole('button',{name:'Toggle navigation',exact:true}).click();
 await openDetails(outer);
 const source=page.locator('summary').filter({hasText:/^Synthetic signal ·/});await openDetails(source);
 const detail=source.locator('..');await openDetails(detail.locator('summary').filter({hasText:/^Tile coverage and recovery$/}));
 return detail;
}
export async function settleTiles(page,fixture,{failed=false}={}){
 await expect.poll(async()=>{const s=await resourceSnapshot(page);return s?.status;}).toBe('ready');
 const snapshot=await resourceSnapshot(page),tiles=sortedTiles(snapshot.view.center,snapshot.view.span);
 const detail=await visibleEvidence(page);
 const rows=detail.locator('li');
 await expect(rows).toHaveCount(tiles.length);
 for(const tile of tiles)await expect(rows.filter({hasText:`${tile.start}–${tile.end}: ${failed?'failed':'complete'}`})).toHaveCount(1);
 await expect.poll(()=>fixture.pending).toBe(0);
 // Completion of every margin row, not only the viewport summary, is required.
 const metadata=detail.locator('summary').filter({hasText:'Source metadata and completeness'});await openDetails(metadata);
 if(!failed)await expect(metadata.locator('..').locator('pre')).toContainText(`"sourceVersion": "${SOURCE_VERSION}"`);
 return {snapshot:await resourceSnapshot(page),tiles};
}
export async function navigateWindow(page,index){
 const start=8192+index*16384,center=start+1024;
 await page.getByRole('combobox',{name:'Search genome',exact:true}).fill(`resource-window-${index}`);
 await page.getByRole('option').filter({hasText:`Resource window ${index}`}).click();
 await expect.poll(async()=> (await resourceSnapshot(page))?.view.center).toBe(center);
 return center;
}
export async function liveResourceFixture(page,layout,observations={}, {historyEdit=false}={}){
 const user={guest:false,id:'live-resource-user',name:'Resource observer',color:'#66dfb1'};
 const intent={id:SOURCE_ID,label:'Synthetic signal',kind:'signal',source:'UCSC',sourceVersion:SOURCE_VERSION,type:'bigWig',assembly:'hg38',compatibility:{state:'available',renderer:'signal'}};
 let state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'hg38',chrom:'chrFixture',start:8192,sequence:'ACGT'.repeat(24),source:'Synthetic reference-shaped fixture (not actual hg38)',tracks:[{...intent,features:[]}]}});
 if(historyEdit){state=applyAction(state,{id:'project-note',type:'annotation',payload:{start:4,end:8,label:'Saved project interval'}});state=applyAction(state,{id:'reference-note',type:'annotation',payload:{domain:'reference',assembly:'hg38',contig:'chrIndependent',start:200000,end:200008,strand:'-',label:'Independent reference interval'}});}
 state.trackIntents=[intent];state.view={...state.view,center:9216,span:2048,sceneLevel:'sequence',dockOpen:false};
 const work={id:RESOURCE_OWNER,owner:user.id,name:'Live mounted resource fixture',state,initial:structuredClone(state),events:[],revision:0,members:[user]};
 if(historyEdit){const event={id:'stored-edit',type:'edit',payload:{start:0,end:1,sequence:'T'},revision:1,userId:user.id,userName:user.name,color:user.color,time:Date.now()-1000};event.inverse=inverseAction(work.state,event);work.state=applyAction(work.state,event);work.events.push(event);work.revision=1;}
 const original=structuredClone(work.state),fixture=Object.assign(observations,{work,original,requests:[],pending:0,fail:false,unexpected:[],errors:[]});
 page.on('pageerror',error=>fixture.errors.push(error.message));
 await page.addInitScript(({layout,userId,owner})=>{
  window.__BIOLENS_RESOURCE_DIAGNOSTIC__={enabled:true};
  localStorage.setItem('biolens:hints-dismissed','1');
  localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:owner}));
  localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:false,orfs:false,guides:false,primers:false}));
 },{layout,userId:user.id,owner:work.id});
 await page.route('**/api/**',async route=>{
  const request=route.request(),url=new URL(request.url()),path=url.pathname,method=request.method();let data;
  if(method==='GET'&&path==='/api/auth/me')data={user};
  else if(method==='GET'&&path==='/api/organisms')data=[{id:'hg38',name:'Synthetic fixture assembly'}];
  else if(method==='GET'&&path==='/api/workspaces')data=[work];
  else if(method==='GET'&&path===`/api/workspaces/${work.id}`)data=work;
  else if(method==='GET'&&path.endsWith('/chromosomes'))data=[{name:'chrFixture',size:CONTIG_SIZE}];
  else if(method==='GET'&&path.endsWith('/chromosome-overview'))data={genome:'hg38',chrom:'chrFixture',size:CONTIG_SIZE,genes:[],bins:[]};
  else if(method==='GET'&&path.endsWith('/search')){const match=/resource-window-(\d+)/.exec(url.searchParams.get('q')||'');const index=Number(match?.[1]);data=match?[{name:`Resource window ${index}`,chrom:'chrFixture',start:8192+index*16384,end:10240+index*16384}]:[];}
  else if(method==='GET'&&path==='/api/region'){const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));if(url.searchParams.get('genome')!=='hg38'||url.searchParams.get('chrom')!=='chrFixture'||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>CONTIG_SIZE){fixture.unexpected.push(`${method} invalid region ${url.search}`);return route.fulfill({status:400,json:{error:'Invalid synthetic reference range'}});}data={genome:'hg38',chrom:'chrFixture',start,end,sequence:'ACGT'.repeat(Math.ceil((end-start)/4)).slice(0,end-start),source:'Synthetic reference fixture',sourceVersion:SOURCE_VERSION,tracks:[],warnings:[]};}
  else if(method==='GET'&&path==='/api/track'){
   const tile={start:Number(url.searchParams.get('start')),end:Number(url.searchParams.get('end'))};
   const observation={key:sourceKey(tile),query:Object.fromEntries(url.searchParams),failed:fixture.fail,fulfilled:false};fixture.requests.push(observation);fixture.pending++;
   try{if(fixture.fail)await route.fulfill({status:503,json:{error:'Deliberate synthetic source outage'}});else await fulfillEvidenceFixture(route,{...intent,sourceVersion:SOURCE_VERSION,status:'complete',features:[{id:`signal-${tile.start}`,start:tile.start,end:tile.end,value:1}],completeness:{complete:true},fetchedAt:'2026-10-09T00:00:00Z'});observation.fulfilled=true;}finally{fixture.pending--;}return;
  }
  else if(method==='GET'&&path.endsWith('/computation-policies'))data={policies:[],runs:[]};
  else if(method==='GET'&&path.endsWith('/alphafold/config'))data={configured:false,providerIdentity:null};
  else if(method==='GET'&&['/models','/alphafold/jobs','/alphafold/similarity','/structure-evidence','/tracks'].some(suffix=>path.endsWith(suffix)))data=[];
  else if(method==='POST'&&path===`/api/workspaces/${work.id}/events`){
   const body=request.postDataJSON();if(!['view','browse','selection'].includes(body.type)||body.compact!==true||body.revision!==work.revision||typeof body.id!=='string'||!body.id||!body.payload||typeof body.payload!=='object'){fixture.unexpected.push(`${method} ${path} invalid event contract ${body.type}`);return route.fulfill({status:409,json:{error:'Invalid or stale synthetic event request'}});}
   const event={id:body.id,type:body.type,payload:body.payload,userId:user.id,userName:user.name,color:user.color,time:Date.now(),revision:work.revision+1};event.inverse=inverseAction(work.state,event);work.revision=event.revision;work.events.push(event);work.state=applyAction(work.state,event);data={event,revision:work.revision};
  }else{fixture.unexpected.push(`${method} ${path}`);return route.fulfill({status:400,json:{error:'Unexpected fixture request'}});}
  await route.fulfill({json:data});
 });
 await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout.toLowerCase());
 await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 return fixture;
}
