import {test,expect} from '@playwright/test';

// Real application, API queue and backend. Biological inputs are simulated.
for(const layout of ['studio','immersive'])for(const mode of ['highlight','text'])test(`${layout}: ${mode} cannot save an old range while a disjoint target is pending or acknowledged`,async({page},testInfo)=>{
 const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED disjoint annotation target'}}));
 for(const [type,payload] of [['load',{genome:'custom',chrom:'SIMULATED-disjoint',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}],['selection',{kind:'base',start:0,end:1}],['view',{center:48,span:96,sceneLevel:'sequence',dockOpen:false}]])work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;
 const read=async()=>json(await page.request.get(`/api/workspaces/${work.id}`)),writes=[],errors=[];let overflow=false,releaseSelection,selectionHeld=false;
 const keep=(rows,value)=>{if(rows.length>=64)overflow=true;else rows.push(value);};
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,id:work.id,layout});
 page.on('pageerror',error=>keep(errors,error.message));
 await page.route(`**/api/workspaces/${work.id}/events`,async route=>{
  const request=route.request();if(request.method()!=='POST')return route.continue();
  const body=request.postDataJSON();keep(writes,{type:body.type,payload:body.payload});
  if(body.type==='selection'&&body.payload.kind==='interval-set'){
   selectionHeld=true;await new Promise(resolve=>{releaseSelection=resolve;});
  }
  return route.continue();
 });
 const saveName=mode==='text'?'Add anchored text':'Save highlight';
 try{
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();await page.keyboard.press('Control+k');
  const palette=page.getByRole('dialog',{name:'Command palette',exact:true}),command=mode==='text'?'Anchored text':'Highlight interval';
  await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill(command);await palette.getByRole('button',{name:command,exact:true}).click();
  const tools=page.getByRole('region',{name:'Exact genomic tools',exact:true}),save=tools.getByRole('button',{name:saveName,exact:true});
  await tools.getByLabel('Genomic annotation text',{exact:true}).fill('SIMULATED explicit target');
  await expect(save).toBeEnabled();
  await tools.getByLabel('Disjoint selection intervals',{exact:true}).fill('1-3, 6-8');await tools.getByRole('button',{name:'Select disjoint intervals',exact:true}).click();
  await expect.poll(()=>selectionHeld).toBe(true);await expect(save).toBeDisabled();
  expect(writes.filter(row=>row.type==='annotation')).toEqual([]);expect((await read()).state.annotations).toHaveLength(0);
  releaseSelection();releaseSelection=null;
  await expect.poll(async()=>(await read()).state.selection?.kind).toBe('interval-set');
  expect((await read()).state.selection.intervals.map(row=>[row.start,row.end])).toEqual([[0,3],[5,8]]);await expect(save).toBeDisabled();
  // A new explicit contiguous choice is a selection, never an implicit save or
  // silent envelope over the gap. Save remains a separate deliberate operation.
  await tools.getByLabel('Selection first base',{exact:true}).fill('2');await tools.getByLabel('Selection last base',{exact:true}).fill('5');
  await tools.getByRole('button',{name:'Select exact interval',exact:true}).click();
  await expect.poll(async()=>{const selection=(await read()).state.selection;return [selection.kind,selection.start,selection.end];}).toEqual(['interval',1,5]);
  expect(writes.filter(row=>row.type==='annotation')).toEqual([]);await expect(save).toBeEnabled();await save.click();
  await expect.poll(async()=>(await read()).state.annotations.length).toBe(1);
  const annotation=(await read()).state.annotations[0];expect({kind:annotation.kind,start:annotation.start,end:annotation.end,label:annotation.label}).toEqual({kind:mode==='text'?'text':'highlight',start:1,end:5,label:'SIMULATED explicit target'});
  expect(writes.filter(row=>row.type==='annotation')).toHaveLength(1);expect(errors).toEqual([]);expect(overflow).toBe(false);
 }finally{
  releaseSelection?.();await testInfo.attach('bounded-disjoint-annotation-ledger',{body:JSON.stringify({layout,mode,writes,errors,overflow}),contentType:'application/json'});
 }
});
