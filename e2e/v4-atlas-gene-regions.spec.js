import {test,expect} from '@playwright/test';
import {initialState,applyAction,replay} from '../shared/model.js';

const chromosomes=[1,2,3,4].map(number=>({name:`chr${number}`,size:10000000}));
async function fixture(page,layout){
 const user={id:'atlas-gene-user',name:'Atlas gene tester',color:'#66dfb1'};
 const initial={...initialState(),genome:'hg38',chrom:'chr1',start:1000,sequence:'ACGT'.repeat(30),reference:'ACGT'.repeat(30),source:'UCSC'};
 initial.view={...initial.view,center:5000000,span:20000000,sceneLevel:'genome',dockOpen:false,camera:null};
 const work={id:'atlas-gene-fixture',owner:user.id,name:'Atlas gene fixture',initial,state:replay(initial,[]),revision:0,events:[],members:[user]};
 const errors=[],requests=[];let release;const gate=new Promise(resolve=>{release=resolve;});
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(layout=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:layout:atlas-gene-user',JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},layout);
 await page.route('**/api/**',async route=>{
  const url=new URL(route.request().url()),path=url.pathname;let data=work;
  if(path==='/api/auth/me')data={user};
  else if(path==='/api/organisms')data=[{id:'hg38',name:'Human'}];
  else if(path==='/api/workspaces')data=[work];
  else if(path.endsWith('/chromosomes'))data=chromosomes;
  else if(path.endsWith('/chromosome-overview')){
   const chrom=url.searchParams.get('chrom');requests.push(chrom);await gate;
   if(chrom==='chr3')return route.fulfill({status:503,json:{error:'Fixture annotation provider unavailable'}});
   data={genome:'hg38',chrom,size:10000000,track:{id:'fixtureGenes',label:'Synthetic annotation fixture'},genes:chrom==='chr4'?[]:[{name:`FIXTURE_${chrom}`,start:3000000,end:7000000,strand:'+'}],bins:[],truncated:chrom==='chr1',warnings:chrom==='chr1'?['Partial fixture annotation']:[]};
  }else if(path.endsWith('/events')){
   const body=route.request().postDataJSON(),event={...body,revision:++work.revision,time:Date.now(),userId:user.id};
   work.events.push(event);work.state=applyAction(work.state,event);data={workspace:work,event};
  }else if(path==='/api/region')data={genome:'hg38',chrom:url.searchParams.get('chrom'),start:Number(url.searchParams.get('start')),end:Number(url.searchParams.get('end')),sequence:'ACGT'.repeat(30),source:'UCSC',tracks:[],warnings:[]};
  else if(path.endsWith('/models')||path.endsWith('/alphafold/jobs')||path.endsWith('/alphafold/similarity'))data=[];
  await route.fulfill({json:data});
 });
 await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
 await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 await expect.poll(()=>requests.length).toBe(2);
 await expect(page.getByRole('button',{name:'Select chr1',exact:true})).toContainText('Loading genes');
 expect(requests).toEqual(['chr1','chr2']);release();
 await expect(page.getByRole('button',{name:'Select chr1',exact:true})).toContainText('Partial · 1 gene regions');
 await expect(page.getByRole('button',{name:'Select chr2',exact:true})).toContainText('1 gene regions');
 await expect(page.getByRole('button',{name:'Select chr3',exact:true})).toContainText('Genes unavailable');
 await expect(page.getByRole('button',{name:'Select chr4',exact:true})).toContainText('0 gene regions');
 return {work,errors,requests};
}

async function genePoint(page){
 const canvas=page.locator('.scene canvas');
 const snapshot=await canvas.evaluate(node=>{const detail={point:[-7,0,.255],inspectGeometry:true};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));return detail.snapshot;});
 expect(snapshot.geometry.hits[0]).toMatchObject({type:'Mesh',instanceId:0,diagnosticRole:'atlas-gene-region',trackId:'fixtureGenes',recordId:'FIXTURE_chr2'});
 const bounds=await canvas.boundingBox();return {x:bounds.x+(snapshot.projected[0]+1)*bounds.width/2,y:bounds.y+(1-snapshot.projected[1])*bounds.height/2};
}

for(const layout of ['studio','immersive'])for(const navigation of ['ctrl-click','wheel'])test(`${layout} atlas gene spans are inspectable and ${navigation} opens their chromosome`,async({page})=>{
 const {work,errors,requests}=await fixture(page,layout),span=work.state.view.span;
 const point=await genePoint(page);await page.mouse.move(point.x,point.y);
 await expect(page.getByRole('tooltip')).toContainText('FIXTURE_chr2');
 await expect(page.getByRole('tooltip')).toContainText('Synthetic annotation fixture');
 await page.mouse.click(point.x,point.y);
 await expect(page.getByRole('article',{name:'Anchored feature details'})).toContainText('FIXTURE_chr2');
 expect(work.state.view.sceneLevel).toBe('genome');expect(work.state.view.span).toBe(span);expect(work.state.chrom).toBe('chr1');
 expect(work.events.some(event=>event.type==='browse'||event.type==='load')).toBe(false);
 await page.getByRole('button',{name:'Close feature card',exact:true}).click();
 await page.mouse.move(point.x,point.y);
 if(navigation==='ctrl-click'){await page.keyboard.down('Control');await page.mouse.click(point.x,point.y);await page.keyboard.up('Control');}
 else await page.mouse.wheel(0,-100);
 await expect.poll(()=>work.state.browseLocation?.chrom).toBe('chr2');
 await expect.poll(()=>work.state.view.sceneLevel).toBe('chromosome');
 expect(work.events.filter(event=>event.type==='browse')).toHaveLength(1);
 expect(requests.slice(0,4).sort()).toEqual(['chr1','chr2','chr3','chr4']);expect(errors).toEqual([]);
});
