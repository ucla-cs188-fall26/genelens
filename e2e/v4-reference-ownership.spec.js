import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';
for(const layout of ['Studio','Immersive'])test(`${layout}: streamed reference B cannot reuse project A editing ownership`,async({page})=>{
  const user={guest:false,id:'reference-owner',name:'Reference ownership tester'};
  let state=applyAction(initialState(),{id:'initial',type:'load',payload:{genome:'hg38',chrom:'chr1',start:1000,sequence:'ACGT'.repeat(30),source:'Synthetic pinned A',tracks:[]}});
  state=applyAction(state,{id:'deliberate-edit',type:'edit',payload:{start:4,end:5,sequence:'NNR'}});state=applyAction(state,{id:'note',type:'annotation',payload:{start:2,end:8,label:'Keep project A note'}});state.view={...state.view,center:1060,span:72,sceneLevel:'sequence',dockOpen:true};
  const original=structuredClone(state),work={id:'reference-project-a',owner:user.id,name:'Edited A',state,initial:structuredClone(state),events:[],revision:0,members:[user]},works=[work],unexpected=[],scientific=[],errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(layout=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:layout:reference-owner',JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:true,collection:'restriction-v1',orfs:false,guides:false,primers:false}));window.referenceAnalysis=[];const Original=Worker;window.Worker=class extends Original{constructor(...args){super(...args);this.addEventListener('message',({data})=>{if(data.result?.source)window.referenceAnalysis.push({source:data.result.source,summary:data.result.summary,owner:data.result.owner});});}};},layout);
  await page.route('**/api/**',async route=>{const url=new URL(route.request().url()),path=url.pathname,method=route.request().method();let data;
    if(method==='GET'&&path==='/api/auth/me')data={user};else if(method==='GET'&&path==='/api/organisms')data=[{id:'hg38',name:'Human fixture'}];else if(method==='GET'&&path==='/api/workspaces')data=works;
    else if(method==='POST'&&path==='/api/workspaces'){const initial=initialState();data={...work,id:'reference-project-b',name:'Explicit B',initial,state:structuredClone(initial),revision:0,events:[]};works.push(data);}
    else if(method==='GET'&&path==='/api/genome/hg38/chromosomes')data=[{name:'chr1',size:100000},{name:'chr2',size:100000}];
    else if(method==='GET'&&path==='/api/genome/hg38/search')data=[{name:'Reference locus B',chrom:'chr2',start:2000,end:2120}];
    else if(method==='GET'&&path==='/api/genome/hg38/chromosome-overview')data={genome:'hg38',chrom:url.searchParams.get('chrom'),genes:[],bins:[]};
    else if(method==='GET'&&path==='/api/region'){const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end')),chrom=url.searchParams.get('chrom');data={genome:'hg38',chrom,start,end,sequence:(chrom==='chr2'?'C':'A').repeat(end-start),source:'Synthetic reference fixture',tracks:[],warnings:[]};}
    else if(method==='GET'&&path==='/api/genome/hg38/tracks')data=[];
    else {const target=works.find(item=>path===`/api/workspaces/${item.id}`||path.startsWith(`/api/workspaces/${item.id}/`));
      if(target&&method==='GET'&&path===`/api/workspaces/${target.id}`)data=target;
      else if(target&&method==='GET'&&path.endsWith('/computation-policies'))data={policies:[],runs:[]};
      else if(target&&method==='GET'&&['/models','/alphafold/jobs','/alphafold/similarity'].some(suffix=>path.endsWith(suffix)))data=[];
      else if(target&&method==='POST'&&path.endsWith('/events')){const body=route.request().postDataJSON();if(!['view','browse','selection','load'].includes(body.type)||body.type==='load'&&target===work){unexpected.push(`${method} ${path} ${body.type}`);return route.fulfill({status:400,json:{error:'Forbidden implicit mutation'}});}const event={...body,revision:++target.revision,userId:user.id};target.events.push(event);target.state=applyAction(target.state,event);data={workspace:target,event};}
      else {if(method==='POST')scientific.push(path);unexpected.push(`${method} ${path}`);return route.fulfill({status:400,json:{error:'Unexpected fixture request'}});}
    }await route.fulfill({json:data});
  });
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout.toLowerCase());
  const retainedEditor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});await expect(retainedEditor).toBeEditable();
  const retainedNode=await retainedEditor.elementHandle(),retainedText=await retainedEditor.inputValue();
  await page.getByRole('combobox',{name:'Search genome',exact:true}).fill('locusB');await page.getByRole('option').filter({hasText:'Reference locus B'}).click();await expect.poll(()=>work.state.browseLocation?.chrom).toBe('chr2');
  await page.locator('.studio-menu > summary').filter({hasText:/^Tools$/}).click();await page.getByRole('button',{name:'Automatic local context',exact:true}).click();const panel=page.getByRole('region',{name:'Automatic local analysis'});
  await expect(panel.locator('[role=status]').first()).toContainText('ready · Reference tile hg38/chr2');await expect(panel).toContainText('loaded reference tile');
  const analyzed=await page.evaluate(()=>window.referenceAnalysis.findLast(item=>item.source.domain==='reference'&&item.source.chrom==='chr2'));expect(analyzed).toBeTruthy();expect(analyzed.owner).toBe(work.id);expect(analyzed.source.sequence).toMatch(/^C+$/);expect(analyzed.summary.counts.C).toBe(analyzed.summary.length);expect(analyzed.source.coverage.scope).toContain('reference tile');
  await page.keyboard.press('Escape');const canvas=page.locator('.scene canvas'),box=await canvas.boundingBox();
  const projected=await canvas.evaluate(node=>[-3,3].map(x=>{const detail={point:[x,0,0]};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));return detail.snapshot.projected;}));
  const screen=point=>({x:box.x+(point[0]+1)*box.width/2,y:box.y+(1-point[1])*box.height/2}),start=screen(projected[0]),end=screen(projected[1]);await page.mouse.move(start.x,start.y);await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:10});await page.mouse.up();
  await expect(page.getByRole('article',{name:'Anchored feature details'})).toContainText('Selected reference region');await expect(page.getByRole('region',{name:'Local sequence lens'})).toBeHidden();
  const preview=page.getByRole('textbox',{name:'Visible reference DNA',exact:true});await expect(preview).toBeVisible();await expect(preview).toHaveAttribute('readonly','');const previewText=await preview.inputValue();await preview.focus();await preview.press('T');await expect(preview).toHaveValue(previewText);
  await expect(retainedEditor).toBeVisible();await expect(retainedEditor).toHaveAttribute('readonly','');await expect(retainedEditor).not.toBeEditable();await expect(retainedEditor).toHaveValue(retainedText);
  expect(await retainedEditor.evaluate((node,original)=>node===original,retainedNode)).toBe(true);
  await retainedEditor.focus();await retainedEditor.press('T');await expect(retainedEditor).toHaveValue(retainedText);
  await expect(page.getByRole('region',{name:'Visible reference preview'})).toContainText('Open this region as a new construct');
  expect(work.state.sequence).toBe(original.sequence);expect(work.state.reference).toBe(original.reference);expect(work.state.sequenceRevision).toEqual(original.sequenceRevision);expect(work.state.annotations).toEqual(original.annotations);expect(work.events.filter(event=>['edit','load','selection'].includes(event.type))).toEqual([]);
  await page.getByRole('button',{name:'Open this region for editing',exact:true}).click();await expect.poll(()=>works.length).toBe(2);await expect.poll(()=>works[1].state.chrom).toBe('chr2');await expect(page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true})).toBeEditable();
  expect(works[1].state.sequence).toMatch(/^C+$/);expect(work.state.sequence).toBe(original.sequence);expect(work.state.annotations).toEqual(original.annotations);expect(scientific).toEqual([]);expect(unexpected).toEqual([]);expect(errors).toEqual([]);
});
