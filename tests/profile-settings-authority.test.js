import test from 'node:test';
import assert from 'node:assert/strict';
import {loadJasparVertebrates,verifiedJasparCatalog} from '../shared/jaspar-library.js';
import {profileSettingsId,PROFILE_SETTINGS_HANDLER,resolveProfileSetting} from '../shared/profile-settings.js';
import {resolveWorkspaceCommand,searchWorkspaceCommands,dispatchWorkspaceCommand} from '../shared/workspace-command-registry.js';
const library=await loadJasparVertebrates(),motif=library.motifs[75],id=profileSettingsId(library.sha256,motif.id),base=resolveWorkspaceCommand('settings.jaspar.query');

test('exact profile descriptors require actual verified library identity and current ready claim',()=>{
 const claim={status:'ready',library,isCurrent:()=>true};assert.equal(resolveProfileSetting(id,claim,base).id,id);assert.ok(verifiedJasparCatalog(library));
 for(const bad of [null,{...claim,status:'pending'},{...claim,status:'failed'},{...claim,status:'disabled'},{...claim,isCurrent:()=>false},{...claim,isCurrent:()=>{throw Error('retired');}},{...claim,library:{...library}},{...claim,library:{...library,sha256:'0'.repeat(64)}}])assert.equal(resolveProfileSetting(id,bad,base),null);
 assert.equal(resolveProfileSetting(profileSettingsId('0'.repeat(64),motif.id),claim,base),null);assert.equal(resolveProfileSetting(profileSettingsId(library.sha256,'MA9999999.1'),claim,base),null);assert.equal(resolveProfileSetting(id+':extra',claim,base),null);
});

test('cached descriptors preserve original row identity and reject changed row metadata without trusting supplied names',()=>{
 const claim={library,isCurrent:()=>true},first=resolveProfileSetting(id,claim,base);assert.equal(resolveProfileSetting(id,claim,base),first);
 const name=motif.name;try{motif.name='forged display identity';assert.equal(resolveProfileSetting(id,claim,base),null);}finally{motif.name=name;}
 assert.equal(resolveProfileSetting(id,claim,base),first);
});

test('broad query retains truthful matching count while bounding dynamic rows at40 and never selecting a model',()=>{
 const context={profileSettingsCatalog:{library,isCurrent:()=>true}},results=searchWorkspaceCommands('jaspar',context,{}),profiles=results.filter(row=>row.id.startsWith(PROFILE_SETTINGS_HANDLER+':'));
 assert.equal(profiles.length,40);assert.deepEqual(results.profileSummary,{matching:1019,shown:40});assert.ok(profiles.every(row=>row.enabled===false));assert.equal(searchWorkspaceCommands('',context,{}).filter(row=>row.id.startsWith(PROFILE_SETTINGS_HANDLER+':')).length,0);
});

test('dispatch revalidates opaque owner and current catalog before delegating only the existing settings intent',()=>{
 let current=true,calls=0;const owner={},context={ownerToken:owner,profileSettingsCatalog:{library,status:'ready',rowTargetsReady:true,isCurrent:()=>current}},handlers={[PROFILE_SETTINGS_HANDLER]:({command})=>{calls++;assert.equal(command.id,id);return 'focus-only';}},invoke=()=>dispatchWorkspaceCommand(id,{expectedOwner:owner,readContext:()=>context,readHandlers:()=>handlers});
 assert.equal(calls,0);assert.equal(invoke().executed,true);assert.equal(calls,1);current=false;assert.equal(invoke().executed,false);assert.equal(calls,1);current=true;context.ownerToken={};assert.equal(invoke().executed,false);assert.equal(calls,1);
});

test('published library does not impersonate a connected exact checkbox before row targets are ready',()=>{
 let calls=0;const context={profileSettingsCatalog:{library,status:'ready',rowTargetsReady:false,isCurrent:()=>true}},handlers={[PROFILE_SETTINGS_HANDLER]:()=>calls++};const command=resolveWorkspaceCommand(id,context,handlers);assert.equal(command.enabled,false);assert.match(command.disabledReason,/checkbox destination is not connected/);assert.equal(dispatchWorkspaceCommand(id,{readContext:()=>context,readHandlers:()=>handlers}).executed,false);assert.equal(calls,0);
});
