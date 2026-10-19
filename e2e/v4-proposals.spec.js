import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';

async function fixture(page,stale=false,layout){
  const user={guest:false,id:'proposal-user',name:'Proposal tester'};
  let state=applyAction(initialState(),{id:'source',type:'load',payload:{genome:'custom',chrom:'construct',start:0,sequence:'ATGGCTTAA',source:'Custom',tracks:[]}});
  const input={sequence:state.sequence,protein:'MA*'},result={sequence:'ATGGCCTAG',status:'optimal',feasible:true};
  const manifest=finishAnalysisRun(await createAnalysisRun({module:'codon',input,state,workspaceId:'proposal-document'}),'completed',{output:result});
  state=applyAction(state,{id:'saved-run',type:'analysis',payload:{kind:'codon',input,result,manifest}});
  if(stale)state=applyAction(state,{id:'intervening-edit',type:'edit',payload:{start:5,end:6,sequence:'A'}});
  state.view={...state.view,span:36,center:4.5,sceneLevel:'sequence',dockOpen:true};
  const work={id:'proposal-document',owner:user.id,name:'Original construct',initial:structuredClone(state),state,events:[],revision:0,members:[user]},works=[work],requests=[],errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname,post=route.request().method()==='POST';let data;
    if(post)requests.push({path,body:route.request().postDataJSON()});
    if(path==='/api/auth/me')data={user};
    else if(path==='/api/organisms')data=[];
    else if(path==='/api/workspaces'&&post){const initial=initialState();data={...work,id:'separate-candidate',name:route.request().postDataJSON().name,initial,state:initial,events:[],revision:0};works.push(data);}
    else if(path==='/api/workspaces')data=works;
    else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};
    else if(path.endsWith('/models')||path.endsWith('/alphafold/jobs')||path.endsWith('/alphafold/similarity')||path==='/api/guides')data=[];
    else if(path.endsWith('/events')){const target=works.find(item=>path.includes(`/workspaces/${item.id}/`)),body=route.request().postDataJSON(),event={...body,revision:++target.revision,userId:user.id,time:Date.now()};target.events.push(event);target.state=applyAction(target.state,event);data={workspace:target,event};}
    else data=works.find(item=>path===`/api/workspaces/${item.id}`)||work;
    await route.fulfill({json:data});
  });
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout.toLowerCase());
  await page.getByRole('button',{name:'Optimization studio',exact:true}).click();
  await page.locator('.saved-analyses').getByRole('button',{name:/Codon optimization/}).click();
  await expect(page.getByRole('region',{name:'Prepared sequence proposal'})).toBeVisible();
  return {work,works,requests,errors};
}

for(const layout of ['Studio','Immersive']){
test(`${layout}: saved codon proposal shows original comparison and applies exactly one deliberate edit`,async({page})=>{
  const {work,requests,errors}=await fixture(page,false,layout),panel=page.getByRole('region',{name:'Prepared sequence proposal'});
  await expect(panel.getByText(/Translation preserved/)).toBeVisible();
  await panel.getByText('Difference: original and candidate segments',{exact:true}).click();
  await expect(panel.getByText(/Replacement envelope/)).toBeVisible();
  expect(work.state.sequence).toBe('ATGGCTTAA');expect(work.events.filter(event=>event.type==='edit')).toHaveLength(0);
  await panel.getByRole('button',{name:'Apply reviewed proposal',exact:true}).click();
  await expect.poll(()=>work.state.sequence).toBe('ATGGCCTAG');
  expect(work.events.filter(event=>event.type==='edit')).toHaveLength(1);
  expect(requests.filter(request=>/\/optimize\//.test(request.path))).toEqual([]);expect(errors).toEqual([]);
});

test(`${layout}: stale proposal cannot overwrite newer DNA and opens as a separate construct without scientific rerun`,async({page})=>{
  const {work,works,requests,errors}=await fixture(page,true,layout),original=work.state.sequence,panel=page.getByRole('region',{name:'Prepared sequence proposal'});
  await expect(panel.getByRole('button',{name:'Apply reviewed proposal',exact:true})).toBeDisabled();
  await panel.getByRole('button',{name:'Open proposal as separate construct',exact:true}).click();
  await expect.poll(()=>works.find(item=>item.id==='separate-candidate')?.state.sequence).toBe('ATGGCCTAG');
  await expect(page.getByText('Candidate opened in a separate construct; the original DNA is unchanged.',{exact:true})).toBeVisible();
  expect(work.state.sequence).toBe(original);expect(work.events.filter(event=>event.type==='edit')).toHaveLength(0);
  expect(requests.filter(request=>/\/optimize\//.test(request.path))).toEqual([]);expect(errors).toEqual([]);
});
}
