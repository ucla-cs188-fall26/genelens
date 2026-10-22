import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {useProfileSettingsCatalog} from '../src/use-profile-settings-catalog.js';
import {ProfileSettingsCatalogContext} from '../src/profile-settings-catalog-context.js';
import {loadJasparVertebrates} from '../shared/jaspar-library.js';
import {profileSettingsId} from '../shared/profile-settings.js';
import {resolveWorkspaceCommand} from '../shared/workspace-command-registry.js';
const library=await loadJasparVertebrates(),id=profileSettingsId(library.sha256,library.motifs[75].id);

test('actual JASPAR publisher and claim hook revoke pending/failed/forged/owner ABA/unmount without selection or retry',async()=>{
 const changes=[],retries=[],authority={valid:true},owner={},controller={status:'pending',library:null,error:'',retry:()=>retries.push('retry')};let live,last;
 const props={owner,controller,value:[library.motifs[0].id],sequenceLength:200,onChange:value=>changes.push(value)};
 const resolve=()=>resolveWorkspaceCommand(id,{profileSettingsCatalog:live.catalog},{});
 await mountedChrome('JasparCollection',props,async({render,all})=>{
  assert.equal(live.catalog.status,'pending');assert.equal(resolve(),null);assert.equal(all.filter(node=>node.type==='input'&&node.props.type==='checkbox').length,0);
  let rows=await render({controller:{...controller,status:'ready',library}});assert.equal(live.catalog.library,library);assert.equal(live.catalog.isCurrent(),true);assert.equal(live.catalog.rowTargetsReady,true);assert.ok(resolve());assert.equal(resolve().enabled,false,'generic handler is deliberately not supplied in this publisher fixture');assert.equal(rows.filter(node=>node.type==='input'&&node.props.type==='checkbox').length,40);const original=live.catalog;
  await render({controller:{...controller,status:'failed',error:'Fixture verification failed'}});assert.equal(original.isCurrent(),false);assert.equal(resolve(),null);
  await render({controller:{...controller,status:'ready',library:{...library}}});assert.equal(resolve(),null,'copied checksum fields do not establish producer identity');
  await render({controller:{...controller,status:'ready',library}});assert.ok(resolve());authority.valid=false;assert.equal(resolve(),null,'synchronous source revocation is enforced before another render');authority.valid=true;
  await render({owner:{}});await render({owner});assert.ok(resolve());assert.equal(original.isCurrent(),false,'same owner object returning cannot restore retired claim');last=live.catalog;assert.deepEqual(changes,[]);assert.deepEqual(retries,[]);
 },{useProps:p=>{live=useProfileSettingsCatalog({owner:p.owner,isCurrent:()=>authority.valid});return {...p,channel:live.channel};},wrap:(Component,p)=>React.createElement(ProfileSettingsCatalogContext.Provider,{value:p.channel},React.createElement(Component,p))});
 assert.equal(last.isCurrent(),false);assert.deepEqual(changes,[]);assert.deepEqual(retries,[]);
});
