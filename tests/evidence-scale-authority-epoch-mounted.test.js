import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useEvidenceScaleSettingsCatalog} from '../src/use-evidence-scale-settings-catalog.js';
import {currentEvidenceScaleTarget,evidenceScaleSourcePresentationKey} from '../shared/evidence-scale-settings.js';
async function mounted(run){
 let props={owner:{},workspaceId:'SIMULATED',tracks:[{id:'SIMULATED-signal',type:'bigWig',source:'SIMULATED',label:'SIMULATED',features:[]}],readOnly:false,authorityEpoch:'source-one'},liveEpoch=props.authorityEpoch,current,root;const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 function View(){current=useEvidenceScaleSettingsCatalog({...props,readCurrent:()=>({...props,authorityEpoch:liveEpoch}),isCurrent:()=>true}).catalog;return null;}
 try{const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});const render=()=>act(async()=>root.render(React.createElement(View)));await render();await run({get catalog(){return current;},get props(){return props;},render,epoch:value=>{liveEpoch=value;},replace:patch=>{props={...props,...patch};}});}
 finally{if(root)await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
test('optional authority epoch rejects a changed source receipt before rerender',()=>mounted(async f=>{const old=f.catalog,id=old.rows[0].id;assert.ok(currentEvidenceScaleTarget(id,old));f.epoch('source-two');assert.equal(old.isCurrent(),false,'changed source receipt must revoke without a React render');assert.equal(currentEvidenceScaleTarget(id,old),null);}));
test('new authority epoch rotates handles but leaves same-source presentation lifetime unchanged',()=>mounted(async f=>{const old=f.catalog,id=old.rows[0].id,key=evidenceScaleSourcePresentationKey(old,f.props.tracks[0]);f.epoch('source-two');f.replace({authorityEpoch:'source-two'});await f.render();assert.notEqual(f.catalog,old,'receipt epoch belongs to authority incarnation');assert.equal(currentEvidenceScaleTarget(id,f.catalog),null);assert.equal(evidenceScaleSourcePresentationKey(f.catalog,f.props.tracks[0]),key);}));
test('legacy omitted authority epoch retains current-reader behavior',()=>mounted(async f=>{f.replace({authorityEpoch:undefined});f.epoch(undefined);await f.render();assert.equal(f.catalog.isCurrent(),true);const old=f.catalog;f.epoch('not-part-of-legacy-contract');await f.render();assert.equal(f.catalog,old);assert.equal(old.isCurrent(),true);}));
