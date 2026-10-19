import {test,expect} from '@playwright/test';
import {PerspectiveCamera,Vector3} from 'three';
import {initialState,applyAction} from '../shared/model.js';
test('rotated off-center base retains pose, locus and selection across layouts and aspect changes',async({page})=>{
  const user={guest:false,id:'camera-user',name:'Camera tester'},state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'sequence',start:0,sequence:'ACGT'.repeat(30),tracks:[]}});
  state.view={...state.view,center:60,span:72,sceneLevel:'sequence',camera:{position:[8,5,24],target:[0,0,0]},dockOpen:true};
  const work={id:'camera-work',owner:user.id,name:'Camera fixture',state,initial:structuredClone(state),events:[],revision:0,members:[user]},errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:layout:camera-user',JSON.stringify({layout:'studio',arrangements:{studio:{dockOpen:true,dockHeight:28},immersive:{dockOpen:true,dockHeight:40}}}));});
  const unexpected=[];
  await page.route('**/api/**',async route=>{const path=new URL(route.request().url()).pathname,method=route.request().method();let data;
    if(method==='GET'&&path==='/api/auth/me')data={user};else if(method==='GET'&&path==='/api/workspaces')data=[work];else if(method==='GET'&&path===`/api/workspaces/${work.id}`)data=work;
    else if(method==='GET'&&path===`/api/workspaces/${work.id}/computation-policies`)data={policies:[],runs:[]};
    else if(method==='GET'&&['/api/organisms','/api/genome/hg38/chromosomes',`/api/genome/custom/chromosomes`,`/api/genome/custom/search`,`/api/workspaces/${work.id}/models`,`/api/workspaces/${work.id}/alphafold/jobs`,`/api/workspaces/${work.id}/alphafold/similarity`].includes(path))data=[];
    else if(method==='POST'&&path===`/api/workspaces/${work.id}/events`){const body=route.request().postDataJSON();if(!['view','selection'].includes(body.type)){unexpected.push(`${method} ${path} ${body.type}`);return route.fulfill({status:400,json:{error:'Unexpected document mutation'}});}const event={...body,revision:++work.revision,userId:user.id};work.events.push(event);work.state=applyAction(work.state,event);data={workspace:work,event};}
    else{unexpected.push(`${method} ${path}`);return route.fulfill({status:400,json:{error:'Unexpected fixture request'}});}await route.fulfill({json:data});});
  await page.goto('/');const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');
  const retained=await canvas.elementHandle(),editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});await editor.focus();await editor.evaluate(node=>{node.setSelectionRange(72,73);node.dispatchEvent(new Event('select',{bubbles:true}));});
  const point=[(72.5-60)/72*22,0,0],expectedCamera=new PerspectiveCamera(36,1,.1,1000);expectedCamera.position.set(8,5,24);expectedCamera.lookAt(0,0,0);expectedCamera.updateMatrixWorld();
  for(const [name,width,height,dockHeight] of [['Studio',1440,1000,28],['Immersive',1280,900,40],['Studio',1100,800,28]]){
    await page.setViewportSize({width,height});await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name,exact:true}).click();
    await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',name.toLowerCase());
    // DOM layout, ResizeObserver and the renderer commit are asynchronous.
    // Read both in one browser task, retaining the exact precision assertions.
    // Former two-RAF sampling caught 1100/708 before final Studio 1100/670.
    let measurement;
    await expect.poll(async()=>{
      measurement=await canvas.evaluate((node,point)=>{const detail={point};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));const rect=node.getBoundingClientRect();return {snapshot:detail.snapshot,bounds:{width:rect.width,height:rect.height}};},point);
      const {snapshot,bounds}=measurement,offset=snapshot?.viewOffset;
      return !!snapshot&&bounds.width>0&&bounds.height>0&&Math.abs(snapshot.aspect-bounds.width/bounds.height)<.0000005&&offset?.fullWidth===bounds.width&&offset?.fullHeight===bounds.height&&Math.abs(offset.offsetY-bounds.height*dockHeight/200)<.0000005;
    },{timeout:2000,message:'Camera projection and dock offset must settle to current canvas dimensions'}).toBe(true);
    const {snapshot,bounds}=measurement;
    expect(snapshot).toBeTruthy();snapshot.position.forEach((value,index)=>expect(value).toBeCloseTo([8,5,24][index],8));snapshot.target.forEach(value=>expect(value).toBeCloseTo(0,8));
    const expectedQ=expectedCamera.quaternion.toArray(),dot=snapshot.quaternion.reduce((sum,value,index)=>sum+value*expectedQ[index],0);expect(Math.abs(dot)).toBeCloseTo(1,8);expect(snapshot.aspect).toBeCloseTo(bounds.width/bounds.height,6);
    expectedCamera.aspect=bounds.width/bounds.height;expectedCamera.setViewOffset(bounds.width,bounds.height,0,bounds.height*dockHeight/200,bounds.width,bounds.height);expectedCamera.updateProjectionMatrix();
    const expectedProjection=new Vector3(...point).project(expectedCamera).toArray();snapshot.projected.forEach((value,index)=>expect(value).toBeCloseTo(expectedProjection[index],6));expect(Math.abs(snapshot.projected[0])).toBeLessThan(1);expect(Math.abs(snapshot.projected[1])).toBeLessThan(1);expect(snapshot.projected[2]).toBeGreaterThan(-1);expect(snapshot.projected[2]).toBeLessThan(1);
    expect(await retained.evaluate(node=>node===document.querySelector('.scene canvas'))).toBe(true);expect(await editor.evaluate(node=>[node.selectionStart,node.selectionEnd])).toEqual([72,73]);expect(work.state.view.center).toBe(60);expect(work.state.view.span).toBe(72);
  }
  expect(work.events.filter(event=>['edit','load','restore'].includes(event.type))).toEqual([]);expect(errors).toEqual([]);expect(unexpected).toEqual([]);
});
