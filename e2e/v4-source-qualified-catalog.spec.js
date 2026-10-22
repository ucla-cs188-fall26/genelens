import {fulfillEvidenceFixture} from './helpers/evidence-progress-fixture.js';
import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';

// Explicit synthetic HTTP catalog fixtures isolate UI payload/ownership. The
// companion evidence-routes test exercises actual server source-ID resolution.
for(const layout of ['Studio','Immersive'])test(`${layout}: catalog preset preserves foreign pins and explicit samples with same provider ID`,async({page})=>{
 const user={guest:false,id:'source-user',name:'Source tester',color:'#66dfb1'};
 const pinned={id:'ensGene',sourceTrack:'ensGene',assembly:'hg38',source:'UCSC',sample:'brain',pinned:true,kind:'genes',features:[]};
 const state=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'construct',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[pinned]}});
 state.browseLocation={genome:'mm39',chrom:'chr1',start:0,end:96};state.view={...state.view,center:48,span:96,sceneLevel:'sequence'};
 const work={id:'source-work',owner:user.id,name:'Source identity fixture',state,initial:structuredClone(state),events:[],revision:0,members:[user]};
 const definition={id:'ensGene',sourceTrack:'ensGene',source:'UCSC',assembly:'mm39',sample:'heart',label:'Mouse gene fixture',type:'genePred',compatibility:{state:'available',renderer:'gene'}};
 const requests=[],unexpected=[];
 await page.addInitScript(()=>localStorage.setItem('biolens:hints-dismissed','1'));
 await page.route('**/api/**',async route=>{
  const u=new URL(route.request().url()),p=u.pathname;let data;
  if(p==='/api/auth/me')data={user};else if(p==='/api/organisms')data=[];
  else if(p==='/api/workspaces')data=[work];else if(p===`/api/workspaces/${work.id}`)data=work;
  else if(p.endsWith('/chromosomes'))data=[{name:'chr1',size:10000}];
  else if(p.endsWith('/tracks'))data=[definition];
  else if(p.endsWith('/events')){const body=route.request().postDataJSON();requests.push(body);const event={...body,revision:++work.revision,userId:user.id,time:Date.now()};if(body.type==='track')event.payload={...definition,id:'source-mm39-fixture',catalogId:definition.id,sourceSample:'heart',kind:'genes',features:[]};work.state=applyAction(work.state,event);work.events.push(event);data={workspace:work,event};}
  else if(p==='/api/region')data={genome:'mm39',chrom:'chr1',start:Number(u.searchParams.get('start')),end:Number(u.searchParams.get('end')),sequence:'ACGT'.repeat(24),source:'UCSC',tracks:[]};
  else if(p==='/api/track'){expect(u.searchParams.get('id')).toBe('ensGene');data={...definition,features:[],status:'empty',completeness:{complete:true}};}
  else if(p.endsWith('/computation-policies'))data={policies:[],runs:[]};
  else if(p.endsWith('/models')||p.includes('/alphafold/')||p.includes('/search'))data=[];
  else{unexpected.push(p);return route.fulfill({status:404,json:{error:'Unexpected fixture route'}});}
  await fulfillEvidenceFixture(route,data);
 });
 await page.goto('/');await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();
 if(!await page.getByRole('button',{name:'Add UCSC track',exact:true}).isVisible())await page.getByRole('button',{name:'Toggle navigation'}).click();
 await page.getByRole('button',{name:'Add UCSC track',exact:true}).click();
 const catalog=page.getByRole('region',{name:'Evidence source catalog'});
 await expect(catalog.getByText('resolved: 2 sources; existing enabled and pinned sources are preserved.')).toBeVisible();
 await catalog.getByRole('textbox',{name:'Explicit sample or tissue'}).fill('chosen tissue');
 await catalog.getByRole('button',{name:'Add preset sources',exact:true}).click();
 await expect.poll(()=>requests.filter(e=>e.type==='track').length).toBe(1);
 expect(requests.find(e=>e.type==='track').payload).toMatchObject({catalogSelection:true,id:'ensGene',catalogId:'ensGene',assembly:'mm39'});
 expect(work.state.tracks.find(t=>t.id==='ensGene')).toEqual(pinned);
 expect(work.state.tracks.find(t=>t.id==='source-mm39-fixture')).toMatchObject({assembly:'mm39',sample:'heart'});
 await expect(catalog.getByRole('textbox',{name:'Explicit sample or tissue'})).toHaveValue('chosen tissue');
 await catalog.getByRole('button',{name:'Add preset sources',exact:true}).click();
 expect(requests.filter(e=>e.type==='track')).toHaveLength(1);expect(work.state.sequence).toBe('ACGT'.repeat(24));expect(unexpected).toEqual([]);
});
