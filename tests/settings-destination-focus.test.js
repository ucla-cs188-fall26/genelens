import test from 'node:test';
import assert from 'node:assert/strict';
import {createScientificDestinationFocus} from '../shared/scientific-destination-focus.js';
import {settingsDestinationPanel,workspaceSettingsDestinations} from '../shared/workspace-settings-destinations.js';
test('original seven surfaces and scene/status remain intact beside exact appearance destination',()=>{
 const groups=workspaceSettingsDestinations.filter(row=>row.controls);
 const history=groups.filter(row=>row.id==='settings.history');assert.equal(history.length,1);assert.equal(history[0].panel,'history');assert.deepEqual(history[0].controls,['Filter recorded actions','Filter recorded actors','Clear History filters']);
 const appearance=groups.filter(row=>row.id==='settings.appearance'),original=groups.filter(row=>row.id!=='settings.appearance'&&row.id!=='settings.history');assert.equal(appearance.length,1);assert.equal(appearance[0].panel,'workspace-menu');assert.deepEqual(appearance[0].controls,['Theme','Reduced motion']);
 assert.deepEqual(original.slice(0,7).map(row=>row.id),['settings.layers','settings.motifs','settings.orfs','settings.guides','settings.primers','settings.transcript','settings.layout']);
 for(const row of groups){assert.equal(settingsDestinationPanel(row.id),row.panel);assert.ok(Object.isFrozen(row.controls));assert.ok(row.controls.length>1);}
 assert.deepEqual(original.slice(7).map(row=>row.id),['settings.navigation','settings.status']);assert.equal(settingsDestinationPanel('settings.navigation'),'scene-controls');assert.equal(settingsDestinationPanel('settings.status'),'workspace-status');assert.equal(settingsDestinationPanel('settings.appearance'),'workspace-menu');
 for(const id of ['settings.appearance.theme','settings.appearance.motion'])assert.equal(settingsDestinationPanel(id),'workspace-menu');
});
test('same one-shot controller rejects wrong panels, interrupted requests, retired owners and ABA',()=>{
 const listeners=new Map(),document={activeElement:{},addEventListener:(type,fn)=>listeners.set(type,fn),removeEventListener:(type,fn)=>{if(listeners.get(type)===fn)listeners.delete(type);}},controller=createScientificDestinationFocus({destinationPanel:settingsDestinationPanel}),scope={},target={focus(){throw Error('must not focus');}},request={id:'settings.orfs',token:{},isCurrent:()=>true};
 controller.begin({request,scope,panel:'collection',document});assert.equal(listeners.size,0);
 const release=controller.begin({request,scope,panel:'automatic',document});assert.equal(listeners.size,3);listeners.get('pointerdown')({type:'pointerdown',isTrusted:true});assert.equal(controller.focus(scope,request.id,target),false);release();
 controller.begin({request,scope,panel:'automatic',document});assert.equal(listeners.size,0);
 const next={...request,token:{}};controller.begin({request:next,scope,panel:'automatic',document});controller.begin({request:next,scope:{},panel:'automatic',document});assert.equal(listeners.size,0,'same token cannot cross owner and return');
 let current=false;controller.begin({request:{...next,token:{},isCurrent:()=>current},scope,panel:'automatic',document});assert.equal(listeners.size,0);
});
