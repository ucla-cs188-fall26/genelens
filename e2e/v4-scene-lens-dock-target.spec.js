import {test,expect} from '@playwright/test';

for(const layout of ['Studio','Immersive'])test(`${layout}: scene, native lens and dock share one target without duplicate edit history`,async({page})=>{
  test.setTimeout(90000);
  const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();
  const response=await page.request.post('/api/workspaces',{data:{name:`A17 target ${layout}`}});expect(response.ok()).toBeTruthy();let work=await response.json();
  const sequence='ACGT'.repeat(30);
  for(const [type,payload] of [['load',{genome:'custom',chrom:'a17-target',start:0,sequence,source:'SIMULATED A17 target fixture',tracks:[]}],['view',{center:60,span:72,sceneLevel:'sequence',dockOpen:false,camera:null,reducedMotion:true}]]){
    const saved=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(saved.ok(),await saved.text()).toBeTruthy();work=(await saved.json()).workspace;
  }
  const revision=work.revision,errors=[],scientific=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/\/api\/.*(?:optimize|research|train|alphafold|similarity)/.test(request.url()))scientific.push(request.url());});
  await page.addInitScript(({userId,workspaceId,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:false},immersive:{dockOpen:false}}}));},{userId:user.id,workspaceId:work.id,layout});
  await page.goto('/');const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout.toLowerCase());
  const read=async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok()).toBeTruthy();return response.json();};
  const bounds=await canvas.boundingBox();
  const projected=await canvas.evaluate(node=>[56.5,60.5].map(coordinate=>{const detail={point:[(coordinate-60)/72*22,0,0]};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));return detail.snapshot.projected;}));
  const screen=point=>({x:bounds.x+(point[0]+1)*bounds.width/2,y:bounds.y+(1-point[1])*bounds.height/2}),a=screen(projected[0]),b=screen(projected[1]);
  await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:12});await page.mouse.up();
  await expect.poll(async()=>{const state=(await read()).state;return [state.selection?.start,state.selection?.end];}).toEqual([56,61]);
  const lens=page.getByRole('region',{name:'Local sequence lens'}),lensEditor=lens.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
  const selectedText=editor=>editor.evaluate(node=>node.value.slice(node.selectionStart,node.selectionEnd));
  const card=page.getByRole('article',{name:'Anchored feature details'});
  await expect(lensEditor).toBeFocused();await expect.poll(()=>selectedText(lensEditor)).toBe(sequence.slice(56,61));await expect(card).toContainText('57–61 bp');
  // Trusted native selection changes, not an injected selection or server event.
  await lensEditor.press('Shift+ArrowRight');
  await expect.poll(()=>selectedText(lensEditor)).toBe(sequence.slice(56,62));await expect(lens.locator('.sequence-focus-status')).toContainText('Replace bases 57–62 (6 bp)');await expect(card).toContainText('57–62 bp');
  await page.getByRole('button',{name:'Toggle sequence dock',exact:true}).click();
  await expect(lens).toBeHidden();const dock=page.locator('.studio-bottom-dock'),dockEditor=dock.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
  await expect(dockEditor).toBeVisible();await expect.poll(()=>selectedText(dockEditor)).toBe(sequence.slice(56,62));await expect(dock.locator('.sequence-focus-status')).toContainText('Replace bases 57–62 (6 bp)');await expect(card).toContainText('57–62 bp');
  // Select in the dock in turn; scene card and next lens must follow exactly.
  await dockEditor.press('Shift+ArrowLeft');await expect.poll(()=>selectedText(dockEditor)).toBe(sequence.slice(56,61));await expect(card).toContainText('57–61 bp');
  await page.getByRole('button',{name:'Close sequence dock',exact:true}).click();await expect(lensEditor).toBeVisible();await expect.poll(()=>selectedText(lensEditor)).toBe(sequence.slice(56,61));await expect(lens.locator('.sequence-focus-status')).toContainText('Replace bases 57–61 (5 bp)');
  let saved=await read();expect(saved.state.sequence).toBe(sequence);expect(saved.events.filter(event=>event.type==='edit'&&event.revision>revision)).toHaveLength(0);expect(saved.events.filter(event=>event.type==='selection'&&event.revision>revision)).toHaveLength(1);
  await lensEditor.press('T');const expected=sequence.slice(0,56)+'T'+sequence.slice(61);await expect.poll(async()=>(await read()).state.sequence).toBe(expected);
  saved=await read();const edits=saved.events.filter(event=>event.type==='edit'&&event.revision>revision);expect(edits).toHaveLength(1);expect(edits[0].payload).toMatchObject({start:56,end:61,sequence:'T'});expect(new Set(saved.events.map(event=>event.id)).size).toBe(saved.events.length);expect(saved.state.reference).toBe(sequence);
  // Reopening the dock must not replay the edit or create another history item.
  await page.getByRole('button',{name:'Toggle sequence dock',exact:true}).click();await expect(dockEditor).toBeVisible();
  await expect.poll(async()=>{const text=await dockEditor.inputValue();return text.length>80&&expected.endsWith(text);}).toBe(true);
  saved=await read();expect(saved.state.sequence).toBe(expected);expect(saved.events.filter(event=>event.type==='edit'&&event.revision>revision)).toHaveLength(1);expect(scientific).toEqual([]);expect(errors).toEqual([]);
});
