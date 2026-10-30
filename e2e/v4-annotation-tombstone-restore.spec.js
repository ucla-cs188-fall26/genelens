import {test,expect} from '@playwright/test';

// Real server routes, manager controls and native text input; SIMULATED setup.
// No mocked model, edits, acknowledgments, or browser scientific-state injection.
for(const layout of ['studio','immersive'])test(`${layout}: deleted annotation follows native before/inside insertions and restores exact stable coverage after reload`,async({page})=>{
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();
 const created=await page.request.post('/api/workspaces',{data:{name:`Tombstone restoration ${layout}`}});expect(created.ok()).toBeTruthy();let work=await created.json();
 const read=async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok()).toBeTruthy();return response.json();};
 async function seed(type,payload){const current=await read(),response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:current.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;}
 const sequence='ACGT'.repeat(24),origin=1000;
 await seed('load',{genome:'custom',chrom:'tombstone-working',start:origin,sequence,tracks:[],source:'SIMULATED'});
 await seed('annotation',{kind:'text',start:20,end:30,label:'Original deleted interval',strand:'-',color:'#b789c5',provenance:{engine:'SIMULATED',source:{genome:'custom',chrom:'tombstone-working',start:origin,sequenceLength:sequence.length}}});
 await seed('view',{center:origin+48,span:96,sceneLevel:'sequence',strand:'+',dockOpen:true,camera:null,panel:'explore'});
 const id=work.state.annotations[0].id,source=structuredClone(work.state),errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(({userId,workspaceId,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId}));const key=`biolens:layout:${userId}`;if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({layout,arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},{userId:user.id,workspaceId:work.id,layout});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 const manager=page.getByRole('dialog',{name:'Project annotations',exact:true}),row=manager.locator('article').filter({has:page.getByLabel(`Rename annotation ${id}`,{exact:true})}),editor=page.getByRole('textbox',{name:'Edit DNA bases directly',exact:true});
 async function openManager(){await page.locator('.studio-menu > summary').filter({hasText:/^Annotate$/}).click();await page.getByRole('button',{name:'Search and manage annotations',exact:true}).click();await expect(manager).toBeVisible();}
 async function closeManager(){await manager.getByRole('button',{name:'Close dialog',exact:true}).click();await expect(manager).toBeHidden();}
 async function openDetails(){await manager.locator('article').filter({has:page.getByRole('button',{name:'Original deleted interval',exact:true})}).getByRole('button',{name:'Edit details',exact:true}).click();await expect(row).toBeVisible();}
 await openManager();await openDetails();await row.getByRole('button',{name:'Hide',exact:true}).click();await expect.poll(async()=>(await read()).state.annotations[0].hidden).toBe(true);
 const original=structuredClone((await read()).state.annotations[0]);expect(original.anchor.segments).toHaveLength(1);expect(original.anchor.segments[0]).toMatchObject({offset:20,length:10});
 await row.getByRole('button',{name:'Delete',exact:true}).click();await expect.poll(async()=>(await read()).state.annotations.length).toBe(0);await expect(row.getByRole('button',{name:'Restore',exact:true})).toBeVisible();await expect(row.getByLabel(`Rename annotation ${id}`,{exact:true})).not.toBeEditable();await row.getByRole('button',{name:'Close details',exact:true}).click();await expect(row).toHaveCount(0);await closeManager();
 if(!await editor.isVisible())await page.getByRole('button',{name:'Toggle sequence dock',exact:true}).click();
 async function insert(position,text,before,after){
  await expect(editor).toHaveValue(before);const prior=(await read()).events.filter(event=>event.type==='edit').length;
  await editor.focus();await editor.evaluate((node,position)=>node.setSelectionRange(position,position),position);
  await page.keyboard.insertText(text);await expect(editor).toHaveValue(after);
  await expect.poll(async()=>(await read()).events.filter(event=>event.type==='edit').length).toBe(prior+1);
  const saved=await read();expect(saved.events.filter(event=>event.type==='edit').at(-1).payload).toMatchObject({start:position,end:position,sequence:text,strand:'+'});expect(saved.state.sequence).toBe(after);expect(saved.state.annotations).toEqual([]);
 }
 const beforeInserted='AA'+sequence,expected='AA'+sequence.slice(0,23)+'CCC'+sequence.slice(23);
 await insert(0,'AA',sequence,beforeInserted);await insert(25,'CCC',beforeInserted,expected);
 const edited=await read(),edits=edited.events.filter(event=>event.type==='edit'),expectedSegments=[{id:original.anchor.segments[0].id,offset:20,length:3},{id:`${edits[1].id}:insert`,offset:0,length:3},{id:original.anchor.segments[0].id,offset:23,length:7}];
 const identities=annotation=>annotation.anchor.segments.map(({id,offset,length})=>({id,offset,length}));
 const tombstone=edited.state.deletedAnnotations.find(note=>note.id===id);expect([tombstone.start,tombstone.end]).toEqual([22,35]);expect(identities(tombstone)).toEqual(expectedSegments);expect(tombstone.anchor.sourceAnchor).toEqual(original.anchor);
 await page.reload();await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');expect((await read()).state.deletedAnnotations.find(note=>note.id===id)).toEqual(tombstone);
 await openManager();await manager.getByRole('checkbox',{name:'Include deleted targets and notes',exact:true}).check();await openDetails();await expect(row.getByRole('button',{name:'Restore',exact:true})).toBeEnabled();await expect(row.getByRole('button',{name:'Restore at current selection',exact:true})).toHaveCount(0);
 await row.getByRole('button',{name:'Restore',exact:true}).click();await expect.poll(async()=>(await read()).state.annotations.length).toBe(1);
 const restored=(await read()).state.annotations[0];expect(restored).toMatchObject({id,kind:original.kind,label:original.label,color:original.color,hidden:true,author:original.author,provenance:original.provenance,start:22,end:35,status:'open',anchor:{domain:'project',assembly:'custom',contig:'tombstone-working',strand:'-'}});expect(identities(restored)).toEqual(expectedSegments);expect(restored.anchor.sourceAnchor).toEqual(original.anchor);expect(restored.anchor.segments.reduce((total,segment)=>total+segment.length,0)).toBe(13);await expect(row).toContainText('Project 23–35');
 await page.reload();await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await openManager();await openDetails();await expect(row.getByLabel(`Rename annotation ${id}`,{exact:true})).toHaveValue(original.label);await expect(row.getByRole('button',{name:'Show',exact:true})).toBeVisible();
 const final=await read();expect(final.state.annotations).toEqual([restored]);expect(final.state.deletedAnnotations.some(note=>note.id===id)).toBe(false);expect(final.state.sequence).toBe(expected);expect(final.state.reference).toBe(source.reference);expect(final.state.tracks).toEqual(source.tracks);expect([final.state.genome,final.state.chrom,final.state.start]).toEqual([source.genome,source.chrom,source.start]);
 const lifecycle=final.events.filter(event=>['annotation','updateAnnotation','removeAnnotation','edit','restoreAnnotation'].includes(event.type));expect(lifecycle.map(event=>event.type)).toEqual(['annotation','updateAnnotation','removeAnnotation','edit','edit','restoreAnnotation']);expect(lifecycle.at(-1).payload).toEqual({id});expect(errors).toEqual([]);
});
