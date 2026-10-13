import {expect} from '@playwright/test';
import {populationFixtureSequence} from './population-fixture-data.js';
export {populationFixtureSequence} from './population-fixture-data.js';
export async function seedPopulationWorkspace(page,layout='studio'){
 const auth=await page.request.post('/api/auth/guest',{data:{}});expect(auth.ok()).toBeTruthy();const {user}=await auth.json();let work=await(await page.request.post('/api/workspaces',{data:{name:`${layout} declared population fixture`}})).json();
 for(const [type,payload] of [['load',{genome:'custom',chrom:'population-fixture',start:0,sequence:populationFixtureSequence,source:'SIMULATED',tracks:[]}],['view',{center:50,span:120,sceneLevel:'sequence',dockOpen:true}]]){
  const response=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:work.revision,type,payload}});expect(response.ok(),await response.text()).toBeTruthy();work=(await response.json()).workspace;
 }
 await page.addInitScript(({user,id,layout})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${user}`,JSON.stringify({workspaceId:id}));localStorage.setItem(`biolens:layout:${user}`,JSON.stringify({layout,arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));},{user:user.id,id:work.id,layout});
 return work;
}
