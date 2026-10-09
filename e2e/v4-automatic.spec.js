import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';

async function fixture(page,{delayEdit=false}={}) {
  const user={id:'automatic-user',name:'Automatic tester',color:'#66dfb1'};
  const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'local-context',start:0,sequence:'GAATTC'+'C'.repeat(54),source:'Custom',tracks:[]}});
  state.view={...state.view,span:60,center:30,sceneLevel:'sequence',dockOpen:true};
  const work={id:'automatic-document',owner:user.id,name:'Automatic document',state,initial:structuredClone(state),events:[],revision:0,members:[user]};
  const errors=[],scientificRequests=[];let release;
  const gate=delayEdit?new Promise(resolve=>release=resolve):Promise.resolve();
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    localStorage.setItem('biolens:hints-dismissed','1');
    localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({motifs:true,collection:'restriction-v1',orfs:false,guides:false,primers:false}));
  });
  await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname;let data=work;
    if(route.request().method()==='POST'&&/train|generate|optimiz|research|predict|submit/.test(path))scientificRequests.push(path);
    if(path==='/api/auth/me')data={user};
    else if(path==='/api/organisms')data=[];
    else if(path==='/api/workspaces')data=[work];
    else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};
    else if(path.endsWith('/events')){
      const body=route.request().postDataJSON();if(body.type==='edit')await gate;
      const event={...body,revision:++work.revision,userId:user.id,time:Date.now()};work.events.push(event);work.state=applyAction(work.state,event);data={workspace:work,event};
    } else if(path.endsWith('/models')||path.includes('/alphafold/')||path.includes('/search'))data=[];
    await route.fulfill({json:data});
  });
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  return {work,errors,scientificRequests,release};
}
const panel=page=>page.getByRole('region',{name:'Automatic local analysis'});
async function openAutomatic(page){await page.locator('.studio-menu > summary').filter({hasText:/^Tools$/}).click();await page.getByRole('button',{name:'Automatic local context',exact:true}).click();await expect(panel(page)).toBeVisible();}

test('automatic motif scan breaks and restores after native edits, survives layouts, submits no scientific jobs',async({page})=>{
  const {work,errors,scientificRequests}=await fixture(page);
  await openAutomatic(page);
  await expect(panel(page).getByText(/Motifs · 1 sites/)).toBeVisible();
  const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
  await editor.fill('GACTTC'+'C'.repeat(54));
  await expect.poll(()=>work.state.sequence.slice(0,6)).toBe('GACTTC');
  await expect(panel(page).getByText(/Motifs · 0 sites/)).toBeVisible();
  await expect(panel(page).getByText(/1 lost/)).toBeVisible();
  await editor.fill('GAATTC'+'C'.repeat(54));
  await expect(panel(page).getByText(/Motifs · 1 sites/)).toBeVisible();
  const events=work.events.filter(event=>event.type==='edit').length;
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:'Immersive',exact:true}).click();
  await expect(panel(page).getByText(/Motifs · 1 sites/)).toBeVisible();
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:'Studio',exact:true}).click();
  expect(work.events.filter(event=>event.type==='edit')).toHaveLength(events);
  await panel(page).getByRole('combobox',{name:/Motif collection/}).selectOption('');
  await expect(panel(page).getByText(/Motifs · 1 sites/)).toHaveCount(0);
  await expect(page.locator('.scene')).not.toContainText('Automatic motifs · predictions');
  expect(scientificRequests).toEqual([]);expect(errors).toEqual([]);
});

test('local draft motif consequences appear while durable edit acknowledgment is blocked',async({page})=>{
  const {work,errors,release}=await fixture(page,{delayEdit:true});
  try {
    await openAutomatic(page);await expect(panel(page).getByText(/Motifs · 1 sites/)).toBeVisible();
    await page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true}).fill('GACTTC'+'C'.repeat(54));
    await expect(panel(page).getByText(/Intended local draft/)).toBeVisible();
    await expect(panel(page).getByText(/Motifs · 0 sites/)).toBeVisible();
    expect(work.state.sequence.slice(0,6)).toBe('GAATTC');
  } finally {release();}
  await expect.poll(()=>work.state.sequence.slice(0,6)).toBe('GACTTC');expect(errors).toEqual([]);
});
