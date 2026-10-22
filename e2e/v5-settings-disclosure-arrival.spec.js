import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';

for(const layout of ['studio','immersive'])test(`${layout}: command search reveals and focuses actual hidden settings without executing them`,async({page})=>{
 const user={id:'v5-settings-'+layout,name:'Settings browser fixture',guest:false,color:'#66dfb1'},state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-settings',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}});
 const work={id:'v5-settings-work-'+layout,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},state,initial:structuredClone(state),revision:0,events:[]},errors=[],mutations=[];
 await page.addInitScript(({userId,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');
  localStorage.setItem('biolens:layout:'+userId,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:true,collection:'jaspar-core-vertebrates-2026',orfs:true,guides:false,primers:false,transcripts:false}));
 },{userId:user.id,layout});
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()!=='GET'){mutations.push({path,body:request.postData()});return route.fulfill({status:500,json:{error:'This settings-arrival case must not mutate or execute science.'}});}
  let data=work;
  if(path==='/api/auth/me')data={user};
  else if(path==='/api/organisms')data=[];
  else if(path==='/api/workspaces')data=[work];
  else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};
  else if(path.includes('/alphafold/')||path.endsWith('/models'))data=[];
  await route.fulfill({json:data});
 });
 await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
 await expect(page.getByRole('button',{name:'Toggle navigation',exact:true})).toBeAttached();
 async function arrive(label,id){
  await page.keyboard.press('Control+k');const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await expect(palette).toBeVisible();
  await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill(label);
  await palette.getByRole('button',{name:label,exact:true}).click();await expect(palette).toHaveCount(0);
  const field=page.locator(`[data-settings-control="${id}"]`);await expect(field).toBeVisible();await expect(field).toBeFocused();return field;
 }
 const file=await arrive('Profile collection file','settings.motifs.profile-file');await expect(file).toHaveAttribute('type','file');await expect(file).toHaveValue('');
 await expect(file.locator('xpath=ancestor::details[1]')).toHaveAttribute('open','');
 const why=await arrive('Why this orfs result','settings.automatic.orfs.why');await expect(why).toHaveText('Why this result?');
 const ancestors=why.locator('xpath=ancestor::details');await expect(ancestors).toHaveCount(2);for(let index=0;index<2;index++)await expect(ancestors.nth(index)).toHaveAttribute('open','');
 const pause=await arrive('Pause local refresh control','settings.automatic.pause');await expect(pause).toBeChecked();
 const query=await arrive('Find JASPAR profiles','settings.jaspar.query');await expect(query).toHaveValue('');await expect(query.locator('xpath=ancestor::details[1]')).toHaveAttribute('open','');
 expect(mutations).toEqual([]);expect(errors).toEqual([]);expect(work.state.sequence).toBe('ACGT'.repeat(24));expect(work.events).toEqual([]);
});
