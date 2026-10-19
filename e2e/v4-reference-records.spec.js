import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';
import {normalizeEvidence} from '../shared/evidence.js';

// Isolate the broker's actual normalized anchor shape and rendering semantics;
// synthetic API snapshots do not claim a live assay or remote-source result.
for(const mode of ['Studio','Immersive'])test(`${mode}: normalized reference card and independent unspecified-unit signal axes`,async({page})=>{
  const user={guest:false,id:'reference-record-user',name:'Reference record tester'};
  const feature=normalizeEvidence({chromStart:50,chromEnd:58,name:'Immutable source observation',value:1},{assembly:'custom',chrom:'fixture',track:'small',sourceVersion:'v1',family:'signal'});
  const tracks=[{id:'small',kind:'signal',type:'bigWig',label:'Small synthetic signal',units:'unspecified',features:[feature],status:'complete'},{id:'large',kind:'signal',type:'bigWig',label:'Large synthetic signal',units:'unspecified',features:[{...feature,id:'large-observation',value:100}],status:'complete'}];
  const initial=applyAction(initialState(),{id:'source',type:'load',payload:{genome:'custom',chrom:'fixture',start:0,sequence:'ACGT'.repeat(30),source:'SIMULATED',tracks}});initial.view={...initial.view,center:54,span:72,sceneLevel:'sequence'};
  const work={id:'reference-record-work',owner:user.id,name:'Reference record fixture',initial,state:initial,revision:0,events:[],members:[user]},errors=[],unexpected=[];
  await page.addInitScript(({user,work,mode,feature})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:layout:'+user.id,JSON.stringify({layout:mode.toLowerCase(),arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));localStorage.setItem('biolens:resume:'+user.id,JSON.stringify({workspaceId:work.id}));localStorage.setItem('biolens:resume:'+user.id+':'+work.id,JSON.stringify({revision:0,sequenceRevision:'source',genome:'custom',chrom:'fixture',start:0,range:{start:50,end:58},selected:{...feature,kind:'Signal'},view:work.state.view,browseLocation:null}));},{user,work,mode,feature});
  page.on('pageerror',error=>errors.push(error.message));await page.route('**/api/**',async route=>{const request=route.request(),path=new URL(request.url()).pathname;let json;if(request.method()!=='GET'){unexpected.push(path);return route.fulfill({status:400,json:{error:'No mutations expected'}});}if(path==='/api/auth/me')json={user};else if(path==='/api/organisms')json=[];else if(path==='/api/workspaces')json=[work];else if(path===`/api/workspaces/${work.id}`)json=work;else if(path.endsWith('/computation-policies'))json={policies:[],runs:[]};else if(['/models','/alphafold/jobs','/alphafold/similarity','/chromosomes','/search'].some(suffix=>path.endsWith(suffix)))json=[];else{unexpected.push(path);return route.fulfill({status:400,json:{error:'Unexpected fixture request'}});}await route.fulfill({json});});
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',mode.toLowerCase());await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  const card=page.getByRole('article',{name:'Anchored feature details',exact:true});await expect(card).toContainText('Immutable source observation');await expect(card).toContainText('Reference: custom fixture:51–58');
  await expect(page.locator('.scene')).toContainText(/Small synthetic signal.*independent scale \+\/-1 \(automatic\)/);await expect(page.locator('.scene')).toContainText(/Large synthetic signal.*independent scale \+\/-100 \(automatic\)/);await expect(page.locator('.scene')).not.toContainText('shared scale');
  expect(unexpected).toEqual([]);expect(errors).toEqual([]);
});
