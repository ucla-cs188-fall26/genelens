import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';

for(const layout of ['Studio','Immersive'])for(const scenario of ['surviving-indel','internal-insertion'])test(`${layout}: resume ${scenario} preserves exact target context across reload`,async({page})=>{
  const user={guest:false,id:'resume-target-user',name:'Resume target fixture',color:'#66dfb1'};
  const initial=applyAction(initialState(),{id:'fixture-source',type:'load',payload:{genome:'custom',chrom:'resume-contig',start:0,sequence:'ACGT'.repeat(30),tracks:[]}});
  initial.view={...initial.view,center:60,span:72,sceneLevel:'sequence',dockOpen:true};
  const edit={id:'remote-indel',type:'edit',payload:{start:scenario==='surviving-indel'?10:54,end:scenario==='surviving-indel'?10:54,sequence:'AAA'},userId:'collaborator',revision:1};
  const work={id:'resume-target-work',owner:user.id,name:'Resume target fixture',initial,state:applyAction(initial,edit),events:[edit],revision:1,members:[user]};
  const saved={revision:0,sequenceRevision:'fixture-source',genome:'custom',chrom:'resume-contig',start:0,range:{start:50,end:58},selected:{name:'Previous selected interval',kind:'Selection',start:50,end:58},view:{...initial.view,center:54.5},browseLocation:null};
  const errors=[],unexpected=[],commands=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(({userId,workspaceId,saved,layout})=>{
    localStorage.setItem('biolens:hints-dismissed','1');
    localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId}));
    // Seed once only: a reload must exercise the application's persisted result.
    const key=`biolens:resume:${userId}:${workspaceId}`;
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(saved));
    localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));
  },{userId:user.id,workspaceId:work.id,saved,layout});
  await page.route('**/api/**',async route=>{
    const request=route.request(),path=new URL(request.url()).pathname,method=request.method();let data;
    if(method==='GET'&&path==='/api/auth/me')data={user};
    else if(method==='GET'&&path==='/api/organisms')data=[];
    else if(method==='GET'&&path==='/api/workspaces')data=[work];
    else if(method==='GET'&&path===`/api/workspaces/${work.id}`)data=work;
    else if(method==='GET'&&path.endsWith('/computation-policies'))data={policies:[],runs:[]};
    else if(method==='GET'&&['/models','/alphafold/jobs','/alphafold/similarity','/chromosomes','/search'].some(suffix=>path.endsWith(suffix)))data=[];
    else if(method==='POST'&&path===`/api/workspaces/${work.id}/events`){
      const body=request.postDataJSON();commands.push(body.type);
      if(body.type!=='view'){unexpected.push(`Unexpected resume command ${body.type}`);return route.fulfill({status:400,json:{error:'No target or DNA command allowed'}});}
      const event={...body,revision:++work.revision,userId:user.id};work.events.push(event);work.state=applyAction(work.state,event);data={workspace:work,event};
    }else{unexpected.push(`${method} ${path}`);return route.fulfill({status:400,json:{error:'Unexpected fixture request'}});}
    await route.fulfill({json:data});
  });
  const stored=()=>page.evaluate(({userId,id})=>JSON.parse(localStorage.getItem(`biolens:resume:${userId}:${id}`)||'null'),{userId:user.id,id:work.id});
  for(let opening=0;opening<2;opening++){
    if(opening===0)await page.goto('/');else await page.reload();
    await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout.toLowerCase());
    await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
    if(scenario==='surviving-indel'){
      await expect(page.getByRole('status',{name:'Unresolved previous target'})).toHaveCount(0);
      await expect.poll(async()=>{const snapshot=await stored();return {range:snapshot.range,start:snapshot.selected?.start,end:snapshot.selected?.end,center:snapshot.view.center};}).toEqual({range:{start:53,end:61},start:53,end:61,center:57.5});
      // Plain range selections deliberately have no anchored feature card;
      // verify their restored context in the existing properties inspector.
      const inspector=page.locator('.inspector');
      if(!await inspector.isVisible()){
        await page.locator('.studio-menu > summary').filter({hasText:/^View$/}).click();
        await page.getByRole('button',{name:/^Properties panel/}).click();
      }
      await expect(inspector.getByRole('heading',{name:'Previous selected interval',exact:true})).toBeVisible();
      await expect(inspector.locator('dt').filter({hasText:/^Start$/}).locator('xpath=following-sibling::dd[1]')).toHaveText('54');
      await expect(inspector.locator('dt').filter({hasText:/^End$/}).locator('xpath=following-sibling::dd[1]')).toHaveText('61');
    }else{
      const unresolved=page.getByRole('status',{name:'Unresolved previous target'});
      await expect(unresolved).toBeVisible();await expect(unresolved).toContainText('only partially survives');
      await unresolved.locator('summary').click();
      const prior=JSON.parse(await unresolved.locator('pre').innerText());
      expect(prior.range).toEqual(saved.range);expect(prior.selected).toEqual(saved.selected);expect(prior.sequenceRevision).toBe('fixture-source');
      await expect.poll(async()=>Boolean((await stored())?.unresolvedTarget)).toBe(true);
      expect((await stored()).unresolvedTarget.priorContext).toEqual(prior);
    }
  }
  if(scenario==='surviving-indel'){
    const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
    await editor.focus();
    await page.evaluate(userId=>{
      const original=Storage.prototype.setItem;
      window.resumeHeaderWrites=[];
      Storage.prototype.setItem=function(key,value){if(this===localStorage&&key===`biolens:resume:${userId}`)window.resumeHeaderWrites.push(value);return original.call(this,key,value);};
    },user.id);
    await editor.press('ArrowRight');
    const expected=await editor.evaluate(node=>({start:node.selectionStart,end:node.selectionEnd}));
    // This fixture's 123-base document is entirely inside the native window.
    await expect.poll(async()=>(await stored()).range).toEqual(expected);
    // Position persistence still runs, but the same workspace header is not
    // synchronously rewritten as well on the native selection event.
    expect(await page.evaluate(()=>window.resumeHeaderWrites.length)).toBe(1);
  }
  expect(work.state.sequence).toBe(applyAction(initial,edit).sequence);
  expect(commands.every(type=>type==='view')).toBe(true);
  expect(work.events.filter(event=>event.type==='edit')).toHaveLength(1);
  expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});
