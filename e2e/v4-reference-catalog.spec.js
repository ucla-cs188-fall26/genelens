import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';

// Synthetic reference-shaped provider/API fixture, not live UCSC data. Tests
// catalog UI navigation and preservation of the pinned editable construct;
// provider catalog completeness is separately covered by server/helper tests.
for(const layout of ['studio','immersive'])test(`A26 ${layout}: full reference catalog categories and exact contig navigation preserve working DNA`,async({page})=>{
  const user={guest:false,id:'catalog-user',name:'Catalog tester'},sequence='ACGT'.repeat(24);
  const state=applyAction(initialState(),{id:'catalog-source',type:'load',payload:{genome:'hg38',chrom:'chr1',start:0,sequence,source:'UCSC',tracks:[]}});
  state.view={...state.view,center:48,span:96,sceneLevel:'sequence',dockOpen:false};
  const work={id:'catalog-work',owner:user.id,name:'Synthetic reference catalog fixture',state,initial:structuredClone(state),events:[],revision:0,members:[user]};
  const catalog=[{name:'chr1',size:200},{name:'chr6_GL000250v2_alt',size:200},{name:'chrUn_KI270442v1',size:200},{name:'chr1_KI270706v1_random',size:200},...Array.from({length:55},(_,i)=>({name:`scaffold_fixture_${String(i).padStart(2,'0')}`,size:200}))];
  const before=structuredClone(state),requests=[],unexpected=[],errors=[];
  await page.addInitScript(({user,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{user:user.id,layout});
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/api/**',async route=>{
    const request=route.request(),url=new URL(request.url()),path=url.pathname,method=request.method();let data;
    if(method==='GET'&&path==='/api/auth/me')data={user};
    else if(method==='GET'&&path==='/api/organisms')data=[{id:'hg38',name:'Synthetic catalog assembly',defaultChrom:'chr1',start:0}];
    else if(method==='GET'&&path==='/api/workspaces')data=[work];
    else if(method==='GET'&&path===`/api/workspaces/${work.id}`)data=work;
    else if(method==='GET'&&path==='/api/genome/hg38/chromosomes')data=catalog;
    else if(method==='GET'&&path.endsWith('/computation-policies'))data={policies:[],runs:[]};
    else if(method==='GET'&&['/models','/alphafold/jobs','/alphafold/similarity','/structure-evidence','/search'].some(suffix=>path.endsWith(suffix)))data=[];
    else if(method==='GET'&&path==='/api/region'){
      const genome=url.searchParams.get('genome'),chrom=url.searchParams.get('chrom'),start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));
      expect(genome).toBe('hg38');expect(catalog.some(item=>item.name===chrom)).toBe(true);
      data={genome,chrom,start,end,sequence:'A'.repeat(end-start),source:'UCSC',tracks:[]};
    }else if(method==='POST'&&path===`/api/workspaces/${work.id}/events`){
      const body=request.postDataJSON();requests.push(body);
      if(!['browse','view','selection'].includes(body.type)){unexpected.push(`${method} ${path} ${body.type}`);return route.fulfill({status:400,json:{error:'Unexpected document mutation'}});}
      const event={...body,userId:user.id,revision:++work.revision};work.events.push(event);work.state=applyAction(work.state,event);data={event,workspace:work};
    }else{unexpected.push(`${method} ${path}`);return route.fulfill({status:404,json:{error:'Undeclared catalog fixture endpoint'}});}
    await route.fulfill({json:data});
  });
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  if(!await page.getByRole('button',{name:'Close workspace controls',exact:true}).isVisible())await page.getByRole('button',{name:'Workspace controls',exact:true}).first().click();
  await page.locator('summary').filter({hasText:/^Reference sequences$/}).click();
  const picker=page.getByRole('region',{name:'Reference sequence catalog',exact:true}),query=picker.getByLabel('Find reference sequence'),category=picker.getByLabel('Sequence category');
  await expect(picker).toContainText('59 matching sequences; showing 50.');
  await expect(picker.getByRole('button',{name:/^Open reference sequence /})).toHaveCount(50);
  await picker.getByRole('button',{name:'Show next 50 sequences',exact:true}).click();await expect(picker.getByRole('button',{name:/^Open reference sequence /})).toHaveCount(59);
  for(const [kind,name,term] of [['alternate','chr6_GL000250v2_alt','gl000250'],['unplaced','chrUn_KI270442v1','ki270442'],['unlocalized','chr1_KI270706v1_random','ki270706'],['other','scaffold_fixture_54','fixture_54']]){
    await category.selectOption(kind);await query.fill(term.toUpperCase());
    await expect(picker).toContainText('1 matching sequences; showing 1.');
    const button=picker.getByRole('button',{name:`Open reference sequence ${name}`,exact:true});await expect(button).toBeEnabled();
    const count=requests.filter(request=>request.type==='browse').length;await button.focus();await button.press('Enter');
    await expect.poll(()=>requests.filter(request=>request.type==='browse').length).toBe(count+1);
    expect(requests.filter(request=>request.type==='browse').at(-1).payload).toMatchObject({genome:'hg38',chrom:name,start:0,end:200});
    await expect.poll(()=>work.state.browseLocation?.chrom).toBe(name);
    expect(work.state.sequence).toBe(sequence);expect(work.state.reference).toBe(before.reference);expect(work.state.sequenceRevision).toEqual(before.sequenceRevision);expect(work.state.chrom).toBe('chr1');expect(work.state.source).toBe(before.source);
  }
  await query.fill('not_a_real_contig');await expect(picker).toContainText('0 matching sequences; showing 0.');await expect(picker.getByRole('button',{name:/^Open reference sequence /})).toHaveCount(0);
  expect(requests.filter(request=>!['browse','view','selection'].includes(request.type))).toEqual([]);expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});
