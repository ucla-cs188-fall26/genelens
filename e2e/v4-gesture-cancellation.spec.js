import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';
async function setup(page){
  const user={guest:false,id:'gesture-user',name:'Gesture tester'},state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'sequence',start:0,sequence:'ACGT'.repeat(30),source:'Custom',tracks:[]}});
  state.view={...state.view,span:72,center:60,sceneLevel:'sequence',dockOpen:true};
  const work={id:'gesture-work',owner:user.id,state,initial:structuredClone(state),events:[],revision:0,members:[user]},requests=[];
  await page.addInitScript(()=>localStorage.setItem('biolens:hints-dismissed','1'));
  await page.route('**/api/**',async route=>{const path=new URL(route.request().url()).pathname;requests.push(path);let data=work;
    if(path==='/api/auth/me')data={user};else if(path==='/api/workspaces')data=[work];
    else if(path.endsWith('/events')){const event={...route.request().postDataJSON(),revision:++work.revision,userId:user.id};work.events.push(event);work.state=applyAction(work.state,event);data={workspace:work,event};}
    else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};else if(path!==`/api/workspaces/${work.id}`)data=[];
    await route.fulfill({json:data});
  });
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');return {work,requests};
}
const layout=page=>page.locator('[data-layout]');
test('freeform composition confirmation preserves note text and cancelled drawing creates no annotation',async({page})=>{
  const {work}=await setup(page);await page.locator('.studio-menu > summary').filter({hasText:/^Annotate$/}).click();await page.getByRole('button',{name:'View sketch (camera attached)',exact:true}).click();
  const surface=page.getByTestId('freeform-annotation-canvas');await surface.dblclick({position:{x:220,y:150}});
  const note=page.getByRole('textbox',{name:'Freeform annotation text'});await note.fill('Uncommitted note');await note.dispatchEvent('compositionstart');
  const before=work.events.filter(e=>e.type==='freeformAnnotation').length;
  await note.dispatchEvent('keydown',{key:'Enter',keyCode:229,isComposing:true});await note.dispatchEvent('keydown',{key:'Escape',keyCode:229,isComposing:true});
  await expect(note).toHaveValue('Uncommitted note');expect(work.events.filter(e=>e.type==='freeformAnnotation').length).toBe(before);
  await request(page,'Immersive');await expect(layout(page)).toHaveAttribute('data-layout','studio');await note.dispatchEvent('compositionend');await expect(layout(page)).toHaveAttribute('data-layout','immersive');await expect(note).toHaveValue('Uncommitted note');
  await page.getByRole('button',{name:'Save note',exact:true}).click();await expect.poll(()=>work.events.filter(e=>e.type==='freeformAnnotation').length).toBe(before+1);
  const bounds=await surface.boundingBox();await page.mouse.move(bounds.x+100,bounds.y+100);await page.mouse.down();await page.mouse.move(bounds.x+170,bounds.y+160);await page.evaluate(()=>window.dispatchEvent(new Event('blur')));await page.mouse.up();
  expect(work.events.filter(e=>e.type==='freeformAnnotation').length).toBe(before+1);
});
async function request(page,name){await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name,exact:true}).evaluate(node=>node.click());}
async function composingText(locator,text){await locator.evaluate((node,value)=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')?.set.call(node,value);node.setSelectionRange(value.length,value.length);node.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertCompositionText',data:value,isComposing:true}));},text);}
test('DNA composition keeps intermediate text local, queues layout, and submits the final edit once',async({page})=>{
  const {work}=await setup(page),editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});await editor.focus();
  const original=await editor.inputValue();await editor.evaluate(node=>{node.setSelectionRange(0,1);node.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));});
  await composingText(editor,'あ'+original.slice(1));await expect(editor).toHaveValue('あ'+original.slice(1));expect(work.events.filter(e=>e.type==='edit').length).toBe(0);
  await editor.evaluate(node=>{const data=new DataTransfer();data.setData('text','GG');node.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));});
  await expect(editor).toHaveValue('あ'+original.slice(1));expect(work.events.filter(e=>e.type==='edit').length).toBe(0);
  await expect(editor.locator('..').getByRole('button',{name:'Undo',exact:true})).toBeDisabled();
  await request(page,'Immersive');await expect(layout(page)).toHaveAttribute('data-layout','studio');
  await composingText(editor,'T'+original.slice(1));await editor.dispatchEvent('compositionend',{data:'T'});
  await expect(layout(page)).toHaveAttribute('data-layout','immersive');await expect.poll(()=>work.events.filter(e=>e.type==='edit').length).toBe(1);
  await expect(editor).toBeFocused();await editor.press('End');await editor.press('A');await expect.poll(()=>work.events.filter(e=>e.type==='edit').length).toBe(2);
});
test('lost capture followed by no-button movement releases latest layout request; held buttons do not',async({page})=>{
  await setup(page);const canvas=page.locator('.scene canvas');await canvas.dispatchEvent('pointerdown',{pointerId:42,button:2,buttons:2});await request(page,'Immersive');
  await canvas.dispatchEvent('lostpointercapture',{pointerId:42,buttons:0});await expect(layout(page)).toHaveAttribute('data-layout','studio');
  await canvas.dispatchEvent('pointermove',{pointerId:42,buttons:3});await expect(layout(page)).toHaveAttribute('data-layout','studio');
  await canvas.dispatchEvent('pointermove',{pointerId:42,buttons:0});await expect(layout(page)).toHaveAttribute('data-layout','immersive');
});
test('search and annotation IME confirmation do not submit prematurely',async({page})=>{
  const {work,requests}=await setup(page),search=page.getByRole('combobox',{name:'Search genome'});
  await search.focus();await search.dispatchEvent('compositionstart');await search.evaluate(node=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(node,'BRCA');node.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true,inputType:'insertCompositionText'}));node.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',keyCode:229,isComposing:true,bubbles:true}));node.form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));});
  await request(page,'Immersive');await expect(layout(page)).toHaveAttribute('data-layout','studio');expect(requests.filter(path=>path.includes('/search')).length).toBe(0);
  await search.dispatchEvent('compositionend');await expect(layout(page)).toHaveAttribute('data-layout','immersive');await expect(search).toHaveValue('BRCA');
  await request(page,'Studio');const annotation=page.getByRole('textbox',{name:'Name highlighted DNA annotation'}).first();await annotation.fill('Draft annotation');
  const before=work.events.length;await annotation.dispatchEvent('keydown',{key:'Enter',keyCode:229,isComposing:true});expect(work.events.length).toBe(before);
});
