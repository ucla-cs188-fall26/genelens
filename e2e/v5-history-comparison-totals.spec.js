import {test,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';
const json=async response=>{expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
for(const layout of ['studio','immersive'])test(`${layout}: history comparison describes exact forward reverse and unchanged sequence totals`,async({page})=>{
 const {user}=await json(await page.request.post('/api/auth/guest',{data:{}}));
 let work=await json(await page.request.post('/api/workspaces',{data:{name:'SIMULATED history comparison totals'}}));
 const send=async(type,payload)=>{work=(await json(await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}}))).workspace;};
 await send('load',{genome:'custom',chrom:'SIMULATED-history',start:0,sequence:'AACCGGTT',source:'SIMULATED',tracks:[]});const loadRevision=work.revision;
 await send('edit',{start:2,end:4,sequence:'TTT'});const editRevision=work.revision,before=work.state.sequence;
 const errors=[],edits=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname===`/api/workspaces/${work.id}/events`&&request.postDataJSON()?.type==='edit')edits.push(request.postDataJSON());});
 await page.addInitScript(({actor,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+actor,JSON.stringify({workspaceId:id}));localStorage.setItem('biolens:layout:'+actor,JSON.stringify({layout}));localStorage.setItem('biolens:automatic-local:v1',JSON.stringify({paused:true,motifs:false,orfs:false,guides:false,primers:false,transcripts:false}));},{actor:user.id,id:work.id,layout});
 await page.goto('/');await expect(page.locator('.app')).toHaveAttribute('data-layout',layout);await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 await invokeWorkspaceCommand(page,'History & replay');
 const history=page.locator('.history-panel'),base=history.getByRole('spinbutton',{name:'Diff base revision',exact:true}),totals=history.getByRole('status',{name:'Sequence comparison totals',exact:true});
 await expect(history).toBeVisible();await base.fill(String(loadRevision));await expect(totals).toHaveText('3 bases added; 2 bases removed.');
 await base.fill(String(editRevision));await expect(totals).toHaveText('0 bases added; 0 bases removed. No sequence changes.');
 const revision=history.getByRole('slider',{name:'History revision',exact:true});await revision.focus();await revision.press('Home');
 // Replay shows each revision's recorded panel. Continue on its actual playback
 // toolbar, then explicitly reopen History as a local inspection destination.
 const playback=page.getByRole('region',{name:'Historical playback',exact:true}).getByRole('slider',{name:'History revision',exact:true});
 await expect(playback).toHaveValue('0');await playback.focus();for(let index=0;index<loadRevision;index++)await playback.press('ArrowRight');
 await expect(playback).toHaveValue(String(loadRevision));await invokeWorkspaceCommand(page,'History & replay');await expect(totals).toHaveText('2 bases added; 3 bases removed.');
 await history.getByRole('button',{name:'Return to live',exact:true}).click();await expect(totals).toHaveText('0 bases added; 0 bases removed. No sequence changes.');
 const final=await json(await page.request.get(`/api/workspaces/${work.id}`));expect(final.state.sequence).toBe(before);expect(final.events.filter(event=>event.type==='edit')).toHaveLength(1);expect(edits).toEqual([]);expect(errors).toEqual([]);
});
