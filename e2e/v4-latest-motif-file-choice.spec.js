import {test,expect} from '@playwright/test';
import {JASPAR_LIBRARY} from '../shared/jaspar-library.js';
import {installFileTextDelay,hold as holdFileText,pending,release as releaseFileText} from './helpers/deferred-file-text.js';
const key='biolens:automatic-local:v1',archive=key+':quarantined-import';
const collection=id=>({id,label:id,version:'1',taxon:9606,source:'Declared synthetic browser latest-choice fixture; not measured binding',motifs:[{id:'one-base-A',version:'1',pfm:{A:[9],C:[0],G:[0],T:[0]},threshold:1}]});
const upload=(input,name,id)=>input.setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(collection(id)))});
async function slowUpload(page,input,name,id){await holdFileText(page,name);await upload(input,name,id);await pending(page,name);}
async function json(response){expect(response.ok(),await response.text()).toBeTruthy();return response.json();}
async function fixture(page,layout,{quarantined=false}={}){
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));let work=await json(await page.request.post('/api/workspaces',{data:{name:`Motif latest choice ${layout}`}}));
 async function command(type,payload){work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;}
 await command('load',{genome:'custom',chrom:'latest-profile',start:0,sequence:'GAATTC',source:'SIMULATED',tracks:[]});await command('view',{center:3,span:12,sceneLevel:'sequence',dockOpen:false,camera:null});
 const malformed=collection('restriction-v1');malformed.motifs[0].version={invalid:'not scalar'};
 const raw=JSON.stringify({motifs:true,collection:'restriction-v1',...(quarantined?{importedCollection:malformed}:{}),orfs:false,guides:false,primers:false});
 await page.addInitScript(({id,user,layout,key,raw})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));localStorage.setItem(key,raw);},{id:work.id,user:user.id,layout,key,raw});
 await installFileTextDelay(page);const errors=[],scientific=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/\/optimize\/|\/research\/|\/train$|\/generate$|\/alphafold\/(?:jobs|similarity)$/.test(new URL(request.url()).pathname))scientific.push(request.url());});
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 await page.locator('.studio-menu > summary').filter({hasText:/^Tools$/}).click();await page.getByRole('button',{name:'Automatic local context',exact:true}).click();
 const context=page.getByRole('region',{name:'Automatic local analysis',exact:true});await context.locator('summary').filter({hasText:'Import versioned profile collection'}).click();
 const input=context.getByLabel('Profile collection file',{exact:true}),preferences=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
 return {context,input,raw,preferences,errors,scientific};
}
async function unchangedAfterRelease(page,name,preferences,expected){await releaseFileText(page,name);await expect.poll(preferences).toEqual(expected);}
for(const layout of ['studio','immersive']){
 test(`${layout}: newer validated profile file and collection choice supersede a slow older file`,async({page})=>{
  const f=await fixture(page,layout);await slowUpload(page,f.input,'slow-A.json','slow-A');await upload(f.input,'new-B.json','new-B');
  await expect.poll(async()=>(await f.preferences()).collection).toBe('new-B');await expect(f.context.getByRole('region',{name:'Active motif collection provenance'})).toContainText('new-B');const expected=await f.preferences();await unchangedAfterRelease(page,'slow-A.json',f.preferences,expected);
  await slowUpload(page,f.input,'slow-C.json','slow-C');await f.context.getByRole('combobox',{name:'Motif collection',exact:true}).selectOption('restriction-v1');await expect.poll(async()=>(await f.preferences()).collection).toBe('restriction-v1');await unchangedAfterRelease(page,'slow-C.json',f.preferences,await f.preferences());expect(f.errors).toEqual([]);expect(f.scientific).toEqual([]);
 });
 test(`${layout}: selecting real JASPAR profiles supersedes a pending synthetic profile import`,async({page})=>{
  const f=await fixture(page,layout);await f.context.getByRole('combobox',{name:'Motif collection',exact:true}).selectOption(JASPAR_LIBRARY.id);await f.context.locator('summary').filter({hasText:'Choose regulatory profiles'}).click();
  await slowUpload(page,f.input,'slow-profile.json','slow-profile');await f.context.getByRole('button',{name:'Clear profile selection',exact:true}).click();await expect.poll(async()=>(await f.preferences()).profileIds).toEqual([]);const expected=await f.preferences();await unchangedAfterRelease(page,'slow-profile.json',f.preferences,expected);expect((await f.preferences()).collection).toBe(JASPAR_LIBRARY.id);expect(f.errors).toEqual([]);expect(f.scientific).toEqual([]);
 });
 test(`${layout}: discarding preserved recovery supersedes pending import without resurrecting recovery or collection`,async({page})=>{
  const f=await fixture(page,layout,{quarantined:true}),recovery=f.context.getByRole('region',{name:'Saved motif collection recovery',exact:true});await expect(recovery.getByRole('alert')).toContainText('scalar version');
  await recovery.getByRole('button',{name:'Use bundled Restriction recognition sequences v1',exact:true}).click();await expect.poll(()=>page.evaluate(archive=>localStorage.getItem(archive),archive)).toBe(f.raw);
  await slowUpload(page,f.input,'slow-recovery.json','slow-recovery');await recovery.getByRole('button',{name:'Discard saved collection recovery',exact:true}).click();await expect(recovery).toHaveCount(0);const expected=await f.preferences();await unchangedAfterRelease(page,'slow-recovery.json',f.preferences,expected);expect(await page.evaluate(archive=>localStorage.getItem(archive),archive)).toBeNull();expect(f.errors).toEqual([]);expect(f.scientific).toEqual([]);
 });
 test(`${layout}: committed historical inspection disables and discards pending profile import`,async({page})=>{
  const f=await fixture(page,layout),expected=await f.preferences();await slowUpload(page,f.input,'slow-history.json','slow-history');
  await page.getByRole('button',{name:'Version history',exact:true}).click();const slider=page.getByRole('slider',{name:'History revision',exact:true}).first();await slider.focus();await slider.press('ArrowLeft');await expect(page.getByRole('region',{name:'Historical playback',exact:true})).toBeVisible();
  await page.locator('.studio-menu > summary').filter({hasText:/^Tools$/}).click();await page.getByRole('button',{name:'Automatic local context',exact:true}).click();await expect(f.input).toBeDisabled();await unchangedAfterRelease(page,'slow-history.json',f.preferences,expected);expect(f.errors).toEqual([]);expect(f.scientific).toEqual([]);
 });
}
