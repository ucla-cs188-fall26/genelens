import {fulfillEvidenceFixture} from './helpers/evidence-progress-fixture.js';
import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';

async function fixture(page,{wide=false}={}){
 const user={guest:false,id:'evidence-user',name:'Evidence tester',color:'#66dfb1'};
 const state=applyAction(initialState(),{type:'load',id:'seed',payload:{genome:'hg38',chrom:'chr1',start:1000,sequence:'ACGT'.repeat(30),source:'UCSC',tracks:[]}});
 state.view={...state.view,center:1060,span:72,sceneLevel:'sequence',dockOpen:true};
 const work={id:'evidence-work',owner:user.id,name:'Evidence workspace',state,initial:structuredClone(state),events:[],revision:0,members:[user]};
 const sources=Array.from({length:105},(_,i)=>({id:'source'+i,label:'Source '+i,description:'Explicit fixture metadata',type:i===104?'bam':'bigWig',sample:null,source:'UCSC',compatibility:{state:i===104?'unsupported':'available',renderer:i===104?null:'signal',failureReason:i===104?'No registered alignment adapter.':null}}));
 if(wide){state.view={...state.view,center:2500000,span:5000000,sceneLevel:'chromosome'};state.tracks=[{...sources[0],kind:'signal',features:[]}];state.trackIntents=[{...sources[0],kind:'signal'}];work.initial=structuredClone(state);}
 const hub={...sources[0],id:'hub-fixture.assay',sourceTrack:'assay',label:'Explicit hub assay',hubUrl:'https://example.org/hub.txt'};
 const queries=[],trackRequests=[];
 await page.addInitScript(()=>localStorage.setItem('biolens:hints-dismissed','1'));
 await page.route('**/api/**',async route=>{
  const url=new URL(route.request().url()),path=url.pathname;let data=work;
  if(path==='/api/auth/me')data={user};
  else if(path==='/api/organisms')data=[];
  else if(path==='/api/workspaces')data=[work];
  else if(path.endsWith('/chromosomes'))data=[{name:'chr1',size:10000000}];
  else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};
  else if(path.endsWith('/tracks'))data=url.searchParams.has('hubUrl')?[hub]:sources;
  else if(path.endsWith('/schema')){queries.push(Object.fromEntries(url.searchParams));data={id:url.searchParams.get('id'),schema:{columns:[{name:'value',description:'Observed unit unspecified'}]}};}
  else if(path.endsWith('/events')){const body=route.request().postDataJSON(),event={...body,revision:++work.revision,userId:user.id,time:Date.now()};if(event.type==='track')event.payload={...hub,...event.payload,features:[],status:'empty'};work.events.push(event);work.state=applyAction(work.state,event);data={workspace:work,event};}
  else if(path==='/api/track'){trackRequests.push({start:Number(url.searchParams.get('start')),end:Number(url.searchParams.get('end'))});const definition=url.searchParams.get('id')===hub.id?hub:sources.find(item=>item.id===url.searchParams.get('id'));expect(definition,'requested fixture catalog source exists').toBeTruthy();data={...definition,features:[],status:'empty',completeness:{complete:true}};}
  else if(path.endsWith('/chromosome-overview'))data={genome:'hg38',chrom:'chr1',size:10000000,genes:[],bins:[],source:'UCSC'};
  else if(path==='/api/region'){const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));data={genome:'hg38',chrom:'chr1',start,end,sequence:'A'.repeat(Math.min(100000,end-start)),tracks:[],source:'UCSC'};}
  else if(path.endsWith('/models')||path.includes('/alphafold/')||path.includes('/search'))data=[];
  await fulfillEvidenceFixture(route,data);
 });
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 return {work,queries,trackRequests};
}
for(const layout of ['Studio','Immersive'])test(`${layout}: catalog pagination, missing sample, hub schema and exact source selection`,async({page})=>{
 const {work,queries}=await fixture(page);
 await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();
 if(!await page.getByRole('button',{name:'Add UCSC track',exact:true}).isVisible())await page.getByRole('button',{name:'Toggle navigation'}).click();
 await page.getByRole('button',{name:'Add UCSC track',exact:true}).click();
 const catalog=page.getByRole('region',{name:'Evidence source catalog'});
 await expect(catalog.getByText('105 matching sources; showing 100.')).toBeVisible();
 await catalog.getByRole('button',{name:'Show next 100 sources'}).click();
 await expect(catalog.getByRole('button',{name:'Add Source 104',exact:true})).toBeDisabled();
 await expect(catalog.getByText('No registered alignment adapter.')).toBeVisible();
 await catalog.getByRole('combobox',{name:/Task/}).selectOption('methylation');
 await expect(catalog.getByText(/Choose an explicit sample or tissue/)).toBeVisible();
 await expect(catalog.getByRole('button',{name:'Add preset sources'})).toBeDisabled();
 await catalog.getByRole('textbox',{name:/Public HTTPS UCSC hub URL/}).fill('https://example.org/hub.txt');
 await catalog.getByRole('button',{name:'Load source catalog'}).click();
 await catalog.getByRole('button',{name:'Inspect schema: Explicit hub assay'}).click();
 await expect(catalog.getByText(/Observed unit unspecified/)).toBeVisible();
 expect(queries.at(-1)).toEqual({id:'hub-fixture.assay',hubUrl:'https://example.org/hub.txt'});
 await catalog.getByRole('button',{name:'Add Explicit hub assay',exact:true}).click();
 await expect.poll(()=>work.events.filter(event=>event.type==='track').length).toBe(1);
 expect(work.events.find(event=>event.type==='track').payload).toMatchObject({id:'hub-fixture.assay',hubUrl:'https://example.org/hub.txt',kind:'signal'});
});
test('wide-scale enabled evidence requests the complete viewport without loading a central-only window',async({page})=>{
 const {trackRequests}=await fixture(page,{wide:true});
 await expect.poll(()=>{
  let right=0;
  for(const tile of [...trackRequests].sort((a,b)=>a.start-b.start)){if(tile.start>right)break;right=Math.max(right,tile.end);}
  return right;
 }).toBeGreaterThanOrEqual(5000000);
 expect(trackRequests.some(tile=>tile.end-tile.start>1000000)).toBe(true);
 expect(trackRequests.length).toBeLessThanOrEqual(6);
});
