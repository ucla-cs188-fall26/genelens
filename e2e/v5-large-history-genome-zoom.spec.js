import {test,expect} from '@playwright/test';
import {EventEmitter} from 'node:events';
import {createHash} from 'node:crypto';
import {initialState} from '../shared/model.js';
import {workspaceSourceReservation} from '../src/owned-workspace-publication.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {installWorkspaceMutationRoutes} from '../server/workspace-mutation-routes.js';
import {publicGenerationWorkspace} from '../server/generation-recovery-contract.js';
import {workspaceSummary,publicWorkspaceMembers} from '../server/workspace-summary.js';
import {indexWorkspaceHistory} from '../server/store.js';
import {sendChromosomeOverviewJSON,workspaceJSONShape} from '../server/workspace-json-publication.js';
import {serializedWorkspaceResponse} from '../tests/helpers/serialized-workspace-response.js';
import {fulfillPublishedWorkspaceFixture} from './helpers/published-workspace-fixture.js';
import {chooseNavigationInput} from './helpers/navigation-input-profile.js';
import {expectWorkspaceSaved} from './helpers/workspace-save-status.js';

const sizes=[248956422,242193529,198295559,190214555,181538259,170805979,159345973,145138636,138394717,133797422,135086622,133275309,114364328,107043718,101991189,90338345,83257441,80373285,58617616,64444167,46709983,50818468,156040895,57227415];
const chromosomes=sizes.map((size,index)=>({name:'chr'+(index<22?index+1:index===22?'X':'Y'),size})),destination=chromosomes[10];
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

for(const layout of ['studio','immersive'])test(`${layout}: whole-genome hover wheel retains125k unrelated history rows without capacity error`,async({page},testInfo)=>{
 const user={id:'large-zoom-owner',name:'SIMULATED large history zoom owner',color:'#66dfb1',guest:false};
 const initial={...initialState(),genome:'hg38',chrom:'chr1',start:1000,end:1120,sequence:'ACGT'.repeat(30),reference:'ACGT'.repeat(30),source:'UCSC',tracks:[],unknownState:{complete:['KEEP',null,{value:17}]}};
 initial.view={...initial.view,center:sizes[0]/2,span:sizes[0]*2,sceneLevel:'genome',dockOpen:false,camera:null};
 // Unrelated ROOT metadata, not events or biology. Keep it only once; do not
 // clone it into initial/state or manufacture125k biological/history events.
 const history=Array.from({length:125000},(_,index)=>({index,value:index+0.25}));
 const work={id:'large-history-zoom',owner:user.id,members:[user.id],roles:{[user.id]:'owner'},name:'SIMULATED large history zoom',initial,state:initial,revision:0,events:[],history,unknownRoot:{complete:['UNCHANGED',null]}};
 let workspaceGets=0;
 const oldWorkState=work.state,historyHash=digest(history),errors=[],posts=[],acknowledgements=[],regionRequests=[];
 const data=value=>{indexWorkspaceHistory(value);return {...publicGenerationWorkspace(value),invite:undefined,members:publicWorkspaceMembers(value,id=>id===user.id?user:null,value=>value)};};
 const shape=workspaceJSONShape(JSON.stringify(data(work))),nativeBudget=workspaceSourceReservation(shape),policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected');
 for(const key of ['readers','transientBytes','retainedBytes','rowSlots','keySlots'])expect(nativeBudget.reservation[key],`Original native full workspace ${key} must fit default selected policy`).toBeLessThanOrEqual(policy.evidence.capacity[key]);
 // Original server mutation handler invokes original applyAction/inverseAction
 // and captureEventAck, including its real compact/full selection and headers.
 const routes=[];installWorkspaceMutationRoutes({post:(path,...handlers)=>routes.push({path,handler:handlers.at(-1)})},{authorize(){},workspace:()=>work,save:async()=>{},data,broadcast(){},chromosomes:async()=>chromosomes});
 const eventRoute=routes.find(item=>item.path==='/api/workspaces/:id/events').handler;
 let rejectCapacity;const capacityFailure=new Promise((_,reject)=>{rejectCapacity=reject;});capacityFailure.catch(()=>{});
 await page.exposeFunction('reportLargeZoomCapacity',text=>rejectCapacity(Error('Actual App capacity notice: '+text)));
 await page.addInitScript(({actor,id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));
  localStorage.setItem('biolens:layout:v2:'+encodeURIComponent(actor)+':'+encodeURIComponent(id),JSON.stringify({schema:'biolens-workspace-layout/2',actorId:actor,workspaceId:id,legacyChoice:'kept',layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  window.largeZoomCapacity=[];
  const observe=()=>{const observer=new MutationObserver(()=>{for(const node of document.querySelectorAll('.toast,.notice,[role="alert"]')){const text=node.textContent||'';if(/reservation.*(?:cannot fit|exceeds)|resource.*(?:cannot fit|capacity limit)/i.test(text)&&!window.largeZoomCapacity.includes(text)){window.largeZoomCapacity.push(text);window.reportLargeZoomCapacity(text).catch(()=>{});}}});observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true});};
  if(document.documentElement)observe();else document.addEventListener('DOMContentLoaded',observe,{once:true});
 },{actor:user.id,id:work.id,layout});
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/api/**',async route=>{
  const request=route.request(),url=new URL(request.url()),path=url.pathname;
  if(path===`/api/workspaces/${work.id}/events`&&request.method()==='POST'){
   const body=request.postDataJSON();posts.push(body);const response=serializedWorkspaceResponse(Object.assign(new EventEmitter(),{statusCode:200,status(value){this.statusCode=value;return this;},json(value){this.wireBody=JSON.stringify(value);return this;}}));
   await eventRoute({params:{id:work.id},headers:request.headers(),body,auth:{userId:user.id,user}},response);
   acknowledgements.push({ownedSource:request.headers()['x-biolens-owned-source']??null,ownedAction:request.headers()['x-biolens-owned-action']??null,keys:Object.keys(response.body),bytes:Buffer.byteLength(response.wireBody),shape:response.headers.get('x-biolens-action-ack-shape')});
   return route.fulfill({status:response.statusCode,headers:Object.fromEntries(response.headers),body:response.wireBody});
  }
  if(request.method()==='GET'&&path===`/api/workspaces/${work.id}`){workspaceGets++;return fulfillPublishedWorkspaceFixture(route,data(work));}
  if(path.endsWith('/chromosome-overview')){const chrom=url.searchParams.get('chrom')||work.state.chrom,size=chromosomes.find(item=>item.name===chrom)?.size||sizes[0],response=serializedWorkspaceResponse({});sendChromosomeOverviewJSON(response,{genome:'hg38',chrom,size,genes:[],bins:[]});return route.fulfill({headers:Object.fromEntries(response.headers),body:response.wireBody});}
  let value;if(path==='/api/auth/me')value={user};
  if(value)return route.fulfill({json:value});
  if(path==='/api/workspaces')return route.fulfill({json:[workspaceSummary(work)]});
  if(path==='/api/organisms')return route.fulfill({json:[{id:'hg38',name:'Human'}]});
  if(path.endsWith('/chromosomes'))return route.fulfill({json:chromosomes});
  if(path.endsWith('/computation-policies'))return route.fulfill({json:{policies:[],runs:[]}});
  if(path==='/api/region'){const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end')),chrom=url.searchParams.get('chrom');regionRequests.push({chrom,start,end});return route.fulfill({json:{genome:'hg38',chrom,start,end,sequence:'C'.repeat(Math.min(100000,Math.max(0,end-start))),source:'UCSC',tracks:[],warnings:[]}});}
  if(path.endsWith('/models')||path.includes('/alphafold/')||path.endsWith('/conflicts'))return route.fulfill({json:[]});
  return route.fulfill({json:data(work)});
 });
 // HTTP records above belong to this controlled room, not the live server's
 // durable session database. Use the original owned-get handshake for exactly
 // that room; an escaped socket would correctly fail real server authorization.
 const socketRooms=[];
 await page.routeWebSocket(url=>url.pathname==='/socket'&&url.searchParams.get('workspace')===work.id,socket=>{
  const url=new URL(socket.url());socketRooms.push({workspaceId:url.searchParams.get('workspace'),source:url.searchParams.get('source')});
  expect(url.searchParams.get('source')).toBe('owned-get');
  const record=socketRooms.at(-1);socket.onClose((code,reason)=>{record.closed={code:code??null,reason:reason??null};void socket.close({...(code===undefined?{}:{code}),...(reason===undefined?{}:{reason})});});socket.onMessage(()=>{record.messages=(record.messages||0)+1;});
  socket.send(JSON.stringify({type:'sync',workspaceId:work.id}));
  socket.send(JSON.stringify({type:'presence',peers:[]}));
 });
 let canvas;
 try{
  await Promise.race([(async()=>{
   await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);const view=page.locator('.scene canvas').first();await expect(view).toHaveAttribute('data-interaction-ready','true');await chooseNavigationInput(page,'mouse');await page.getByRole('button',{name:'Select chr11',exact:true}).hover();canvas=await view.elementHandle();
   await expect.poll(()=>socketRooms.length).toBeGreaterThan(0);await expectWorkspaceSaved(page,layout);await page.getByRole('button',{name:'Select chr11',exact:true}).hover();
   await page.mouse.wheel(0,-100);
   await expect.poll(()=>posts.filter(item=>item.type==='browse').length).toBe(1);await expect.poll(()=>work.state.browseLocation).toMatchObject({genome:'hg38',chrom:'chr11',start:0,end:destination.size});
   await expect(page.locator('[data-current-location]')).toHaveAttribute('title','Reference context \u00b7 hg38 / chr11:1\u2013'+destination.size.toLocaleString('en-US')+' \u00b7 + strand');
   await expect(page.getByRole('button',{name:'Select chr11',exact:true})).toHaveCount(0);
   const chromosomeLabel=page.locator('.scene strong').filter({hasText:/^chr11$/});await expect(chromosomeLabel).toBeVisible();await expect(chromosomeLabel.locator('..')).toContainText((destination.size/1e6).toFixed(2)+' Mb');await expectWorkspaceSaved(page,layout);
   expect(posts).toHaveLength(1);expect(posts[0]).toMatchObject({type:'browse',payload:{genome:'hg38',chrom:'chr11',start:0,end:destination.size}});expect(work.state.view.sceneLevel).toBe('chromosome');expect(work.state.view.span).toBe(destination.size);
   expect(acknowledgements).toHaveLength(1);expect(acknowledgements[0].keys.sort()).toEqual(['event','revision']);expect(acknowledgements[0].ownedAction).toBe('browse-v1');expect(acknowledgements[0].ownedSource).not.toBe('current-action-v1');
   expect(await view.evaluate((node,original)=>node===original&&node.isConnected,canvas)).toBe(true);expect(await page.evaluate(()=>window.largeZoomCapacity)).toEqual([]);expect(errors).toEqual([]);
  })(),capacityFailure]);
  expect(work.history).toBe(history);expect(work.history).toHaveLength(125000);expect(digest(work.history)).toBe(historyHash);expect(work.unknownRoot).toEqual({complete:['UNCHANGED',null]});expect(work.state.sequence).toBe(oldWorkState.sequence);expect(work.state.reference).toBe(oldWorkState.reference);expect(work.state.tracks).toBe(oldWorkState.tracks);expect(work.state.unknownState).toBe(oldWorkState.unknownState);expect(oldWorkState.view.sceneLevel).toBe('genome');expect(oldWorkState.browseLocation).toBeNull();expect(regionRequests.filter(item=>item.chrom==='chr11')).toEqual([]);
 }finally{
  await testInfo.attach('large-history-genome-zoom',{body:await page.screenshot({path:testInfo.outputPath('large-history-genome-zoom.png')}),contentType:'image/png'});
  await testInfo.attach('large-history-genome-zoom-receipt',{body:JSON.stringify({layout,scope:'Actual App/Canvas and original controlled HTTP serializers/model and exact-room controlled socket handshake (not live collaboration); synthetic unrelated metadata, no biology or performance claim.',historyRows:history.length,historyHash,shape,nativeBudget,posts,acknowledgements,socketRooms,workspaceGets,toLocus:work.state.browseLocation,errors,capacity:await page.evaluate(()=>window.largeZoomCapacity||[]),regionRequests}),contentType:'application/json'});await canvas?.dispose();
 }
});
