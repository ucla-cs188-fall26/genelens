import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';

for(const layout of ['Studio','Immersive'])test(`${layout}: native editor selection anchors toolbar zoom without a document selection event`,async({page})=>{
  const user={guest:false,id:'local-selection-user',name:'Local selection',color:'#66dfb1'};
  const sequence='ACGT'.repeat(750),initial={...initialState(),genome:'custom',chrom:'local-selection',start:1000,end:4000,sequence,reference:sequence,source:'SIMULATED'};
  initial.view={...initial.view,center:2000,span:200,sceneLevel:'sequence',dockOpen:true,rotation:0,camera:null};
  initial.selection=null;
  const work={id:'local-selection-work',name:'Local selection zoom',initial,state:structuredClone(initial),revision:0,events:[],members:[user]},errors=[],unexpected=[];
  await page.addInitScript(({id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:layout:'+id,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},{id:user.id,layout});
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/api/**',async route=>{
    const request=route.request(),path=new URL(request.url()).pathname;let data=[];
    if(path==='/api/auth/me')data={user};
    else if(path==='/api/workspaces')data=[work];
    else if(path===`/api/workspaces/${work.id}`)data=work;
    else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};
    else if(path===`/api/workspaces/${work.id}/events`){const body=request.postDataJSON(),event={...body,revision:++work.revision,userId:user.id};work.events.push(event);work.state=applyAction(work.state,event);data={workspace:work,event};}
    else if(request.method()!=='GET'){unexpected.push({method:request.method(),path});return route.fulfill({status:400,json:{error:'Unexpected scientific write'}});}
    await route.fulfill({json:data});
  });
  await page.goto('/');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout.toLowerCase());
  const editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});await expect(editor).toHaveValue(sequence.slice(900,1100));
  await editor.focus();await page.keyboard.press('Control+Home');
  for(let i=0;i<20;i++)await page.keyboard.press('ArrowRight');
  await page.keyboard.down('Shift');for(let i=0;i<10;i++)await page.keyboard.press('ArrowRight');await page.keyboard.up('Shift');
  await expect.poll(()=>editor.evaluate(node=>[node.selectionStart,node.selectionEnd])).toEqual([20,30]);
  await expect(page.locator('.inline-sequence-editor .sequence-focus-status')).toContainText('Replace bases 921–930 (10 bp)');
  expect(work.state.selection).toBeNull();expect(work.events.filter(event=>event.type==='selection')).toEqual([]);
  // Canonical selection [1920,1930), midpoint1925; halving span preserves
  // its screen-relative offset:1925+(2000-1925)*.5=1962.5, not old center2000.
  await page.getByRole('button',{name:'Zoom in',exact:true}).click();
  await expect.poll(()=>work.state.view.span).toBe(100);
  await expect.poll(()=>work.state.view.center).toBe(1962.5);
  expect(work.state.sequence).toBe(sequence);expect(work.state.selection).toBeNull();
  expect(work.events.filter(event=>['selection','edit','annotation','analysis','research'].includes(event.type))).toEqual([]);
  expect(unexpected).toEqual([]);expect(errors).toEqual([]);
});
