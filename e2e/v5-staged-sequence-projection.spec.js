import {test,expect} from '@playwright/test';
import {stagedProjectionWorkspaces,STAGED_RECORDS_PER_SOURCE} from './helpers/staged-projection-fixture.js';

// Real default staged scheduling and original viewer-local camera/inspection.
// No scheduler override, synthetic UI events, forced clicks or App-state writes.
for(const layout of ['studio','immersive'])test(`${layout}: replacement-owned 2D evidence remains pending during native input and publishes only current original records`,async({page},testInfo)=>{
 const user={id:'SIMULATED-staged-'+layout,name:'SIMULATED staged viewer',guest:false},works=stagedProjectionWorkspaces(user.id),[a,b]=works,before=JSON.stringify(works),reads=[],writes=[],unknown=[],errors=[];let overflow=false;
 const keep=(rows,value)=>{if(rows.length>=96)overflow=true;else rows.push(value);};
 await page.addInitScript(({actor,id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
  // Passive bounded diagnostics. No calls to UI handlers or scheduler, no DOM
  // mutation. Event snapshots prove pending at the real trusted native event.
  const trace={transitions:[],events:[],overflow:false};window.__stagedProjectionTrace=trace;const append=(rows,value)=>{if(rows.length>=128)trace.overflow=true;else rows.push(value);};
  const snapshot=()=>{const svg=document.querySelector('.sequence-svg');return {pending:svg?.querySelectorAll('[data-projection-status="pending"]').length||0,failed:svg?.querySelectorAll('[data-projection-status="failed"]').length||0,marks:svg?.querySelectorAll('.track-feature,[data-gene-hit-target],.track-overflow').length||0,labels:[...(svg?.querySelectorAll('.svg-label')||[])].map(node=>node.textContent).slice(0,8)};};
  let last='';new MutationObserver(()=>{const value=snapshot(),key=JSON.stringify(value);if(key!==last){last=key;append(trace.transitions,value);}}).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['data-projection-status']});
  for(const type of ['input','wheel'])window.addEventListener(type,event=>{if(type==='input'&&event.target?.getAttribute?.('aria-label')!=='Search genome'||type==='wheel'&&!event.target?.closest?.('.sequence-svg'))return;append(trace.events,{type,trusted:event.isTrusted,...snapshot(),...(type==='input'?{value:event.target.value}:{deltaY:event.deltaY})});},true);
 },{actor:user.id,id:a.id,layout});
 page.on('pageerror',error=>keep(errors,error.message.slice(0,2000)));
 await page.route('**/api/**',async route=>{
  const request=route.request(),url=new URL(request.url()),path=url.pathname;
  if(request.method()!=='GET'){const raw=request.postData()||'';if(Buffer.byteLength(raw)>8192)overflow=true;keep(writes,{path,method:request.method(),body:raw.slice(0,8192)});return route.fulfill({status:400,json:{error:'Viewer fixture authorizes no writes, computation or source mutation.'}});}
  keep(reads,{path,query:url.search});let value;
  if(path==='/api/auth/me')value={user};else if(path==='/api/workspaces')value=works;else if(path===`/api/workspaces/${a.id}`)value=a;else if(path===`/api/workspaces/${b.id}`)value=b;
  else if(path==='/api/organisms'||path.endsWith('/chromosomes')||path.endsWith('/models')||path.includes('/alphafold/'))value=[];
  else if(path.endsWith('/computation-policies'))value={policies:[],runs:[]};
  else if(path==='/api/genome/custom/search'&&url.searchParams.get('q')==='SIMULATED pending input')value=[];
  else{keep(unknown,{path,query:url.search});return route.fulfill({status:404,json:{error:'Undeclared staged fixture read'}});}
  return route.fulfill({json:value});
 });
 const search=page.getByRole('combobox',{name:'Search genome',exact:true}),svg=page.locator('.sequence-svg'),pending=svg.locator('[data-projection-status="pending"]'),marks=svg.locator('.track-feature');
 async function command(label){await search.focus();await page.keyboard.press('Control+k');const dialog=page.getByRole('dialog',{name:'Command palette',exact:true});await dialog.getByRole('searchbox',{name:'Search commands',exact:true}).fill(label);await dialog.getByRole('button',{name:label,exact:true}).click();await expect(dialog).toHaveCount(0);}
 try{
  await page.goto('/');try{await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);}catch(error){error.message+='\nBounded diagnostics '+JSON.stringify({errors,unknown,overflow});throw error;}
  await expect(svg).toBeVisible();await expect(svg.getByRole('button',{name:/SIMULATED A original/})).toHaveCount(1);await expect(pending).toHaveCount(0);
  await testInfo.attach('staged-initial-A',{body:await page.screenshot({path:testInfo.outputPath('staged-initial-A.png')}),contentType:'image/png'});
  await command('Open workspace controls');const collection=page.locator('[data-ordinary-surface="collection"]');await collection.getByRole('combobox',{name:'Select workspace',exact:true}).selectOption(b.id);
  await expect(pending).toHaveCount(4);await expect(marks).toHaveCount(0);await expect(svg.locator('[data-gene-hit-target]')).toHaveCount(0);await expect(svg.getByRole('button',{name:/SIMULATED A original/})).toHaveCount(0);
  await search.fill('SIMULATED pending input');await expect(search).toHaveValue('SIMULATED pending input');await expect(pending).toHaveCount(4);
  const box=await svg.boundingBox();expect(box).not.toBe(null);await page.mouse.move(box.x+box.width*.562,box.y+Math.min(90,box.height/2));await page.mouse.wheel(0,-100);
  const traceAfterInput=await page.evaluate(()=>window.__stagedProjectionTrace);expect(traceAfterInput.events.some(event=>event.type==='input'&&event.trusted&&event.pending===4&&event.marks===0&&event.value==='SIMULATED pending input')).toBe(true);expect(traceAfterInput.events.some(event=>event.type==='wheel'&&event.trusted&&event.pending===4&&event.marks===0&&event.deltaY===-100)).toBe(true);
  await expect(pending).toHaveCount(4);await expect(marks).toHaveCount(0);await testInfo.attach('staged-current-pending',{body:await page.screenshot({path:testInfo.outputPath('staged-current-pending.png')}),contentType:'image/png'});
  await expect(svg.locator('text[y="19"]').first()).toHaveText('9');await expect(pending).toHaveCount(0);await expect(svg.locator('[data-projection-status="failed"]')).toHaveCount(0);await expect.poll(()=>marks.count()).toBeGreaterThan(0);await expect.poll(()=>marks.count()).toBeLessThanOrEqual(4*140);await expect(search).toHaveValue('SIMULATED pending input');
  await expect(svg.getByRole('button',{name:/SIMULATED A original/})).toHaveCount(0);await expect(svg).toContainText('SIMULATED B source 0');await expect(svg).toContainText('SIMULATED B source 3');
  // Native ordinary inspection in viewer scope is read-only. Current source
  // summary retains every original occurrence, not invented measurements.
  const first=marks.first();await expect(first).toHaveAttribute('aria-label',new RegExp(STAGED_RECORDS_PER_SOURCE+' observed records'));await first.click();const inspector=page.locator('[data-ordinary-surface="inspector"]');await expect(inspector).toBeVisible();await expect(inspector).toContainText('Observed-record density summary');await expect(inspector).toContainText('SIMULATED-B-0-record-16383');await expect(inspector).toContainText('SIMULATED-B-v1');await expect(inspector).toContainText('"count": 16384');await expect(inspector).not.toContainText('SIMULATED-A-original');
  await testInfo.attach('staged-final-B-inspection',{body:await page.screenshot({path:testInfo.outputPath('staged-final-B-inspection.png')}),contentType:'image/png'});
  const trace=await page.evaluate(()=>window.__stagedProjectionTrace);expect(trace.overflow).toBe(false);expect(trace.transitions.filter(value=>value.pending===4).every(value=>value.marks===0)).toBe(true);expect(writes).toEqual([]);expect(JSON.stringify(works)).toBe(before);expect(unknown).toEqual([]);expect(errors).toEqual([]);expect(overflow).toBe(false);
 }finally{await testInfo.attach('bounded-staged-projection-diagnostics',{body:JSON.stringify({reads,writes,errors,unknown,overflow,projection:await page.evaluate(()=>window.__stagedProjectionTrace).catch(()=>null)}),contentType:'application/json'});}
});
