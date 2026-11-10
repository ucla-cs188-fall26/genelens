import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createModalSession} from '../shared/modal-session.js';
const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
const body=app.match(/  const sceneControlSession=[\s\S]*?\n  const sceneControlToolbar=/)?.[0].replace(/\n  const sceneControlToolbar=$/,'');assert.ok(body);
function attribute(component,name){const start=app.indexOf('const '+component+'='),token=name+'={',position=app.indexOf(token,start);assert.ok(position>start);let depth=1,i=position+token.length;for(;i<app.length;i++){if(app[i]==='{')depth++;if(app[i]==='}'&&!--depth)break;}return app.slice(position+token.length,i);}
const destinations=['onDock','onLayers','onProperties','onHistory','onToggleTracks'];
function fixture({modal='scene-controls',replace=false}={}){
 const session=createModalSession('actor/work'),calls=[];let value=modal;
 const setModal=next=>{session.intent();value=next;calls.push(['modal',next]);},captureModalSession=()=>session.capture(),isCurrentModalSession=token=>session.isCurrent(token);
 const env={modal,captureModalSession,isCurrentModalSession,setModal,setDockOpen:fn=>calls.push(['dock',fn(false)]),setMenuOpen:fn=>{calls.push(['layers',fn(false)]);if(replace)setModal('auth');},setPropertiesOpen:fn=>calls.push(['properties',fn(false)]),activatePanel:id=>calls.push(['panel',id]),toggleTracks:()=>calls.push(['tracks']),setPresentation:patch=>calls.push(['presentation',patch])};
 const expressions=destinations.map(name=>`${name}:${attribute('sceneControlToolbar',name)}`).concat(`onTracks:${attribute('sceneControlContext','onTracks')}`),handlers=Function(...Object.keys(env),body+'\nreturn {'+expressions.join(',')+'};')(...Object.values(env));return {calls,handlers,session,get modal(){return value;},setModal};
}
test('actual App destination handlers execute original commands then hand off current Scene controls',()=>{
 const expected={onDock:['dock',true],onLayers:['layers',true],onProperties:['properties',true],onHistory:['panel','history'],onToggleTracks:['tracks'],onTracks:['presentation',{tracksOpen:true}]};for(const name of Object.keys(expected)){const f=fixture();f.handlers[name]();assert.deepEqual(f.calls,[expected[name],['modal',null]]);assert.equal(f.modal,null);}
 assert.match(app,/onMode=\{chooseTool\}/);assert.match(app,/onFrame=\{frameOpenedDNA\}/);assert.match(app,/onRetryMetadata=\{retryChromosomeMetadata\}/);assert.match(app,/onMetadataDetails=\{\(\)=>setModal\('chromosome-metadata'\)\}/);
 assert.match(app,/const chooseTool=mode=>\{if\(mode==='select'\)resetHeadOn\(\);chooseAnnotationTool\(mode\);\}/);
});
test('retained Scene controls handlers cannot run or close a newer dialog or reopened ABA session',()=>{
 for(const next of ['auth','scene-controls']){const f=fixture();f.setModal('other');f.setModal(next);const before=[...f.calls];f.handlers.onDock();assert.deepEqual(f.calls,before);assert.equal(f.modal,next);}
});
test('destination callback replacing canonical modal preserves that newer dialog',()=>{
 const f=fixture({replace:true});f.handlers.onLayers();assert.deepEqual(f.calls,[['layers',true],['modal','auth']]);assert.equal(f.modal,'auth');
});
test('ordinary nonmodal toolbar keeps original command behavior without a modal close',()=>{
 const f=fixture({modal:null});f.handlers.onTracks();assert.deepEqual(f.calls,[['presentation',{tracksOpen:true}]]);assert.equal(f.modal,null);
});
