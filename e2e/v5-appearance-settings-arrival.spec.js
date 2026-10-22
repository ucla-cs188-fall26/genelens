import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';

// Actual App/Menu/palette/native fields with SIMULATED read-only API records.
// No account/source transition is fabricated; their native coverage stays open.
for(const layout of ['studio','immersive'])test(`${layout}: exact appearance arrival reveals existing controls without toggling and preserves source`,async({page})=>{
 const user={id:'appearance-'+layout,name:'SIMULATED appearance fixture',guest:false,color:'#66dfb1'},state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-appearance',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}}),original=structuredClone(state);
 const work={id:'appearance-work-'+layout,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},state,initial:structuredClone(state),revision:0,events:[]},errors=[],writes=[];let overflow=false;
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.addInitScript(({id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');
  localStorage.setItem('biolens:layout:'+id,JSON.stringify({layout,arrangements:{studio:{dockOpen:false,theme:'dark',reducedMotion:false},immersive:{dockOpen:false,theme:'dark',reducedMotion:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{id:user.id,layout});
 page.on('pageerror',error=>{if(errors.length<32)errors.push(error.message.slice(0,2000));else overflow=true;});
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()!=='GET'){const body=request.postData()||'';if(writes.length>=32||Buffer.byteLength(body)>8192)overflow=true;else writes.push({path,body});return route.fulfill({status:500,json:{error:'Appearance must not write scientific or view events.'}});}
  let data=work;if(path==='/api/auth/me')data={user};else if(path==='/api/organisms'||path.endsWith('/chromosomes'))data=[];else if(path==='/api/workspaces')data=[work];else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};else if(path.endsWith('/models')||path.includes('/alphafold/'))data=[];
  await route.fulfill({json:data});
 });
 await page.goto('/');const root=page.locator('[data-layout]');try{await expect(root).toHaveAttribute('data-layout',layout);}catch(error){error.message+='\nBounded page errors: '+JSON.stringify({errors,overflow});throw error;}
 const search=page.getByRole('combobox',{name:'Search genome',exact:true});
 await expect(root).toHaveAttribute('data-theme','dark');await expect(root).toHaveAttribute('data-reduced-motion','false');
 async function palette(){await search.focus();await page.keyboard.press('Control+k');const dialog=page.getByRole('dialog',{name:'Command palette',exact:true});await expect(dialog).toBeVisible();return dialog;}
 async function choose(dialog,label){await dialog.getByRole('searchbox',{name:'Search commands',exact:true}).fill(label);await dialog.getByRole('button',{name:label,exact:true}).click();await expect(dialog).toHaveCount(0);}
 async function arrive(label,id,throughMenu){
  let command=await palette();
  if(throughMenu){await choose(command,'Workspace menu');const menu=page.getByRole('dialog',{name:'Workspace menu',exact:true});await expect(menu).toBeVisible();await menu.getByRole('button',{name:'Find a setting',exact:true}).click();command=page.getByRole('dialog',{name:'Command palette',exact:true});await expect(command).toBeVisible();}
  await choose(command,label);const menu=page.getByRole('dialog',{name:'Workspace menu',exact:true}),field=menu.locator(`[data-settings-control="${id}"]`);await expect(menu).toBeVisible();await expect(field).toBeVisible();await expect(field).toBeFocused();await expect(field.locator('xpath=ancestor::details[1]')).toHaveAttribute('open','');return {menu,field};
 }
 const theme=await arrive('Theme control','settings.appearance.theme',true);
 await expect(root).toHaveAttribute('data-theme','dark');await expect(root).toHaveAttribute('data-reduced-motion','false');
 await expect(theme.field).toHaveText('Light theme');await theme.field.click();await expect(root).toHaveAttribute('data-theme','light');
 await expect(theme.menu).toHaveCount(0);await expect(search).toBeFocused();
 const themeClose=await arrive('Theme control','settings.appearance.theme',false);await expect(themeClose.field).toHaveAccessibleName('Dark theme');await expect(themeClose.field).toHaveAttribute('aria-pressed','true');await expect(root).toHaveAttribute('data-theme','light');await expect(root).toHaveAttribute('data-reduced-motion','false');
 await themeClose.menu.getByRole('button',{name:'Close dialog',exact:true}).click();await expect(themeClose.menu).toHaveCount(0);await expect(search).toBeFocused();
 const motion=await arrive('Reduced motion control','settings.appearance.motion',false);
 await expect(root).toHaveAttribute('data-theme','light');await expect(root).toHaveAttribute('data-reduced-motion','false');
 await expect(motion.field).toHaveText('Reduce motion');await motion.field.click();await expect(root).toHaveAttribute('data-reduced-motion','true');
 await expect(motion.menu).toHaveCount(0);await expect(search).toBeFocused();
 const motionClose=await arrive('Reduced motion control','settings.appearance.motion',false);await expect(motionClose.field).toHaveAccessibleName('Allow motion');await expect(motionClose.field).toHaveAttribute('aria-pressed','true');await expect(root).toHaveAttribute('data-theme','light');await expect(root).toHaveAttribute('data-reduced-motion','true');
 await motionClose.menu.getByRole('button',{name:'Close dialog',exact:true}).focus();await page.keyboard.press('Escape');await expect(motionClose.menu).toHaveCount(0);await expect(search).toBeFocused();
 expect(overflow).toBe(false);expect(errors).toEqual([]);expect(writes).toEqual([]);expect(work.state).toEqual(original);expect(work.events).toEqual([]);expect(work.revision).toBe(0);
});
