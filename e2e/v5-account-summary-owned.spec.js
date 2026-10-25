import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';

const terminal=new WeakMap();
test.afterEach(async({page},testInfo)=>{const read=terminal.get(page);if(read)await testInfo.attach('account-summary-terminal-ledger',{body:JSON.stringify(read()),contentType:'application/json'});});

for(const layout of ['studio','immersive'])test(`${layout}: Account summary reveals the same private credential preparation only after explicit switching`,async({page},testInfo)=>{
 await page.setViewportSize({width:1440,height:1000});
 const user={id:'SIMULATED-account-'+layout,name:'SIMULATED signed-in researcher',guest:false};
 let state=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'SIMULATED-account',start:0,sequence:'ACGT'.repeat(60),source:'SIMULATED'}});
 state=applyAction(state,{type:'rename',payload:{name:'SIMULATED Account workspace'}});state=applyAction(state,{type:'view',payload:{center:120,span:200,sceneLevel:'sequence',dockOpen:false,camera:null,strand:'+'}});
 const work={id:'SIMULATED-account-'+layout,owner:user.id,members:[user.id],roles:{[user.id]:'owner'},initial:state,state,revision:0,events:[]},before=structuredClone(work),writes=[],reads=[],unknown=[],errors=[];let overflow=false;
 const keep=(rows,value,limit=32)=>{if(rows.length>=limit)overflow=true;else rows.push(value);};
 terminal.set(page,()=>({writes,reads,unknown,errors,overflow}));
 page.on('pageerror',error=>keep(errors,{message:error.message.slice(0,2000),stack:String(error.stack||'').slice(0,4000)}));
 await page.addInitScript(({actor,id,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));
  localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));
  localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));
 },{actor:user.id,id:work.id,layout});
 await page.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()!=='GET'){const body=request.postData()||'';if(Buffer.byteLength(body)>8192)overflow=true;keep(writes,{path,method:request.method(),body:body.slice(0,8192)});return route.fulfill({status:400,json:{error:'Account preparation authorizes no auth or workspace mutation'}});}
  keep(reads,path,64);let value;if(path==='/api/auth/me')value={user};else if(path==='/api/workspaces')value=[work];else if(path===`/api/workspaces/${work.id}`)value=work;
  else if(path==='/api/organisms'||path.endsWith('/chromosomes')||path.endsWith('/models')||path.includes('/alphafold/'))value=[];else if(path.endsWith('/computation-policies'))value={policies:[],runs:[]};
  else{keep(unknown,path);return route.fulfill({status:404,json:{error:'Undeclared Account preparation read'}});}return route.fulfill({json:value});
 });
 async function open(){
  const search=page.getByRole('combobox',{name:'Search genome',exact:true});await search.focus();await page.keyboard.press('Control+k');const palette=page.getByRole('dialog',{name:'Command palette',exact:true});await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill('Account');await palette.getByRole('button',{name:'Account',exact:true}).click();await expect(palette).toHaveCount(0);const dialog=page.getByRole('dialog',{name:'Your account',exact:true});await expect(dialog).toBeVisible();return dialog;
 }
 await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 let dialog=await open();await expect(dialog).toContainText('Signed in as '+user.name);await expect(dialog.getByRole('button',{name:'Switch account',exact:true})).toBeVisible();await expect(dialog.getByRole('button',{name:'Sign out',exact:true})).toBeEnabled();await expect(dialog.getByLabel('Email',{exact:true})).toBeHidden();await expect(dialog.locator('.auth-tabs')).toHaveCount(0);expect(writes).toEqual([]);
 await testInfo.attach('initial-account-summary',{body:await page.screenshot({path:testInfo.outputPath('initial-account-summary.png')}),contentType:'image/png'});
 await dialog.getByRole('button',{name:'Switch account',exact:true}).click();const email=dialog.getByLabel('Email',{exact:true}),password=dialog.getByLabel('Password',{exact:true}),originalEmail=await email.elementHandle();await expect(email).toBeVisible();await email.fill('SIMULATED-private-'+layout+'@example.test');await password.fill('SIMULATED retained password');
 // The tab choice is scoped to existing native mode buttons, distinct from
 // the explicit form submit button, which must never be activated in this case.
 await dialog.locator('.auth-tabs').getByRole('button',{name:'Create account',exact:true}).click();await dialog.getByLabel('Your name',{exact:true}).fill('SIMULATED retained name');expect(await email.evaluate((node,prior)=>node===prior,originalEmail)).toBe(true);await expect(email).toHaveValue('SIMULATED-private-'+layout+'@example.test');await expect(password).toHaveValue('SIMULATED retained password');
 await dialog.getByRole('button',{name:'Cancel switching',exact:true}).click();await expect(email).toBeHidden();expect(await email.evaluate((node,prior)=>node===prior,originalEmail)).toBe(true);await dialog.getByRole('button',{name:'Switch account',exact:true}).click();await expect(email).toHaveValue('SIMULATED-private-'+layout+'@example.test');await expect(password).toHaveValue('SIMULATED retained password');await expect(dialog.getByLabel('Your name',{exact:true})).toHaveValue('SIMULATED retained name');
 await dialog.locator('.auth-tabs').getByRole('button',{name:'Sign in',exact:true}).click();await expect(dialog.getByLabel('Your name',{exact:true})).toHaveCount(0);await expect(email).toHaveValue('SIMULATED-private-'+layout+'@example.test');await dialog.getByRole('button',{name:'Cancel switching',exact:true}).click();await expect(email).toBeHidden();
 await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();await expect(dialog).toHaveCount(0);await expect(page.getByRole('combobox',{name:'Search genome',exact:true})).toBeFocused();
 dialog=await open();await expect(dialog.getByLabel('Email',{exact:true})).toBeHidden();await dialog.getByRole('button',{name:'Switch account',exact:true}).click();await expect(dialog.getByLabel('Email',{exact:true})).toHaveValue('SIMULATED-private-'+layout+'@example.test');await expect(dialog.getByLabel('Password',{exact:true})).toHaveValue('SIMULATED retained password');
 expect(work).toEqual(before);expect(writes).toEqual([]);expect(unknown).toEqual([]);expect(errors).toEqual([]);expect(overflow).toBe(false);
 await testInfo.attach('retained-account-preparation',{body:await page.screenshot({path:testInfo.outputPath('retained-account-preparation.png')}),contentType:'image/png'});
});
