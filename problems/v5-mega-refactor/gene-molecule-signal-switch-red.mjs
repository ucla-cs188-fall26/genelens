import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const require=createRequire(import.meta.url);
import {act} from 'react';
import {Vector3} from 'three';
import {resolveFeatureContext} from '../../shared/feature-context.js';
import {prepareSceneSignalObservation,readSceneSignalObservationSourceIdentity} from '../../src/scene-signal-observation.js';
const sceneURL=new URL('../../src/GenomeScene.jsx',import.meta.url),appURL=new URL('../../src/App.jsx',import.meta.url),scene=await readFile(sceneURL,'utf8'),app=await readFile(appURL,'utf8');
assert.match(scene,/props\.geneView \? \(\s*<GeneStructure[^]*?: \(\s*<Molecule/);
const fixtureURL=new URL('../../tests/helpers/staged-scene-fixture.js',import.meta.url),nativeURL=new URL('../../tests/helpers/native-signal-scene-fixture.js',import.meta.url);
function moduleURL(source,base,aliases=new Map()){
 source=source.replace(/^import ([^\r\n]+?) from (['"])([^'"]+)\2;/gm,(all,binding,quote,path)=>`import ${binding} from ${JSON.stringify(aliases.get(path)??(path.startsWith('.')?new URL(path,base).href:path.startsWith('node:')?path:pathToFileURL(require.resolve(path)).href))};`).replaceAll('import.meta.url',JSON.stringify(base.href));return 'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
}
let fixture=await readFile(fixtureURL,'utf8');const original="Renderer=renderer==='GeneStructure'?GeneStructure:Molecule;";assert.ok(fixture.includes(original));fixture=fixture.replace(original,"Renderer=props=>React.createElement(props.geneView?GeneStructure:Molecule,props);");
let native=await readFile(nativeURL,'utf8');const tracks='tracks:[configure(source)]';assert.ok(native.includes(tracks));native=native.replace(tracks,'tracks:[configure(source),'+JSON.stringify({id:'preset-context',kind:'genes',label:'SIMULATED native preset context',source:'SIMULATED',features:[{id:'gene-for-preset',name:'SIMULATED native gene',kind:'Gene',genome:'custom',chrom:'construct',start:4,end:16,details:{genome:'custom',chrom:'construct',exonStarts:[4],exonEnds:[16],cdsStart:6,cdsEnd:14}}]})+']');
const {nativeSignalScene}=await import(moduleURL(native,nativeURL,new Map([['./staged-scene-fixture.js',moduleURL(fixture,fixtureURL)]])));
const frameStart=app.indexOf('  async function frameGene() {'),frameEnd=app.indexOf('  const exactToolsAvailability=',frameStart);assert.ok(frameStart>=0&&frameEnd>frameStart);const frameBody=app.slice(frameStart,frameEnd);
const detailStart=app.indexOf('onDetail={(label,span)=>',app.indexOf('const sceneControlFooter=')),detailEnd=app.indexOf('} onRotationChange=',detailStart);assert.ok(detailStart>=0&&detailEnd>detailStart);const detailBody=app.slice(detailStart+'onDetail={'.length,detailEnd);
const rows=Array.from({length:512},(_,i)=>({id:'switch-'+i,start:1+i*18/512,end:1+i*18/512+.07+(i%3)*.01,value:Math.sin(i*1.7)*(1+i%11)}));
for(const initialGene of [false,true])test(`diagnostic RED: actual ${initialGene?'Gene?Bases':'Bases?Gene'} component switch preserves ready same-source signal while successor work is held`,()=>nativeSignalScene(async f=>{
 const state=f.workspace.state,work=f.workspace,mapping={workspaceId:work.id,genome:state.genome,chrom:state.chrom,start:state.start,sequence:state.sequence,sequenceRevisionId:state.sequenceRevision?.id,reference:state.reference,strand:'+',historyIndex:null,draftPending:false,browsingReference:false},options={workspace:work,scope:f.scope,readWorkspace:()=>f.workRef.current,readMapping:()=>mapping,isCurrent:()=>f.workRef.current===work};let admitted=0;
 const prepare=(track,output,opts)=>prepareSceneSignalObservation(track,output,{...options,...opts}).then(token=>{if(token)admitted++;return token;});prepare.sourceIdentity=track=>readSceneSignalObservationSourceIdentity(track,{...options,mapping});
 let target;const updateView=patch=>{target=patch;},baseView={...state.view,center:10,span:72,sceneLevel:'sequence',geneView:false},bindings={historyIndex:null,trackData:{tracks:state.tracks},selected:null,shownView:baseView,state,resolveFeatureContext,setNotice:message=>assert.fail(message),updateView};
 const frameGene=new Function(...Object.keys(bindings),frameBody+'return frameGene;')(...Object.values(bindings));await frameGene();assert.deepEqual({center:target.center,span:target.span,geneView:target.geneView},{center:10,span:72,geneView:true},'actual App Gene preset chooses the genuine current native gene');const genePatch=target;
 const onDetail=new Function('frameGene','updateView','sceneLevel','state','return ('+detailBody+');')(frameGene,updateView,'sequence',state);onDetail('Bases',72);const basePatch=target;assert.equal(basePatch.geneView,false);assert.equal(basePatch.span,72);
 const initial={...baseView,...(initialGene?genePatch:basePatch)};await f.render({state,data:{...state,tracks:state.tracks},view:initial,geneView:initialGene,prepareSignalObservation:prepare});await f.scheduler.drain();for(let n=0;n<200&&!admitted;n++)await act(async()=>new Promise(resolve=>setImmediate(resolve)));assert.ok(admitted);const old=f.meshes().find(m=>m.userData.trackId==='signal'&&m.visible&&m.count>0);assert.ok(old);const count=old.count,oldRay=old.raycast,ray=f.instanceRayFor(old),oldClick=old.__r3f.handlers.onClick;
 const next={...initial,...(initialGene?basePatch:genePatch)};await f.render({view:next,geneView:!initialGene});assert.ok(f.scheduler.size,'real newly mounted renderer has original staged work');const hits=[];oldRay.call(old,ray,hits);assert.equal(hits.length,0);oldClick({instanceId:0,object:old,intersections:[{object:old,instanceId:0}],point:new Vector3(),stopPropagation(){}});assert.equal(f.selected.length,0,'departed scientific actions remain retired');const during=f.meshes().filter(m=>m.userData.trackId==='signal'&&m.visible&&m.count>0).length;
 await f.scheduler.drain();const fresh=f.meshes().find(m=>m.userData.trackId==='signal'&&m.visible&&m.count>0);assert.ok(fresh);assert.equal(fresh.count,count,'same source/style/window computes the same fresh bins');assert.equal(f.held.isCurrent(),true);assert.ok(during>0,'unchanged native signal must not disappear solely because actual preset switches component types');
},{rows,configure:track=>({...track,scaleLock:[-11,11],units:'SIMULATED signal units'})}));
