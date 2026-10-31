import test from 'node:test';import assert from 'node:assert/strict';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {createActionStatus} from '../shared/action-status.js';
test('actual native workspace options distinguish same-named durable imports without changing names or full identity values',async()=>{
 const workspaces=[{id:'12345678-aaaa',name:'Project'},{id:'12345678-bbbb',name:'Project'},{id:'unique-work',name:'Unique original name'}],before=structuredClone(workspaces),calls=[];
 await mountedChrome('WorkspaceCollectionSidebar',{open:true,layout:'studio',workspaceId:workspaces[0].id,workspaceName:'Project',workspaces,onWorkspaceChange:event=>calls.push(event.target.value),assembly:'custom',organisms:[],referenceSequences:[],referenceDisabled:true,overlays:{},tracks:[],evidenceTracks:[],online:true,actionStatus:createActionStatus(()=>({workspaceId:workspaces[0].id,userId:'u'})),statusIdentity:{workspaceId:workspaces[0].id,userId:'u'},viewDirty:{current:false}},async({all})=>{
  const select=all.find(node=>node.type==='select'&&node.props['aria-label']==='Select workspace'),options=all.filter(node=>node.type==='option'&&workspaces.some(row=>row.id===node.props.value));assert.equal(options.length,3);const labels=options.map(chromeText);assert.notEqual(labels[0],labels[1]);assert.match(labels[0],/12345678-a/);assert.match(labels[1],/12345678-b/);assert.equal(labels[2],'Unique original name');assert.deepEqual(options.map(node=>node.props.value),workspaces.map(row=>row.id));select.props.onChange({target:{value:workspaces[1].id}});assert.deepEqual(calls,[workspaces[1].id]);assert.deepEqual(workspaces,before);
 });
});
