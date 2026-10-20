import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
import {browsingState} from '../shared/browsing.js';
import {createAnnotationManagerCommands} from '../src/workspace-annotation-manager-commands.js';
function fixture(options={}){
 let document={...initialState(),genome:'custom',chrom:'A',start:1000,sequence:'ACGT'.repeat(30),reference:'ACGT'.repeat(30),view:{...initialState().view,strand:'-'}};
 document=applyAction(document,{id:'note-A',userId:'u',type:'annotation',payload:{kind:'text',start:2,end:6,strand:'-',label:'A original'}});
 let context={workspaceId:'w',userId:'u',generation:1,historyIndex:options.historyIndex??null,sourceKey:'A-original',state:document,canAnnotate:true,session:{}};
 const displayState=browsingState({...document,browseLocation:{genome:'hg19',chrom:'chr1',start:900000,end:900080}}),calls=[],events=[];let live=true;
 const deps={workspaceId:'w',userId:'u',historyIndex:null,documentState:document,displayState,workingStrand:'-',selectionAvailable:false,readOnly:false,readContext:expected=>({...context,currentIntent:!expected||expected.session===context.session}),isCurrentInteraction:()=>live,action(type,payload){const event={id:'command-'+events.length,userId:'u',type,payload};events.push(event);context={...context,state:applyAction(context.state,event)};return Promise.resolve(event);},...Object.fromEntries(['setSelected','setPropertiesOpen','setRange','setNoteEditor','setModal','frameWorkingDNA','frameOpenedDNA','setReplayView','updateView','navigate','fail'].map(name=>[name,(...args)=>calls.push([name,...args])])),...options};
 return {commands:createAnnotationManagerCommands(deps),calls,events,document,displayState,get context(){return context;},set context(value){context=value;},retire(){live=false;}};
}
test('foreign B ordinary inspect uses canonical A source and preserves prior working selection without navigation',()=>{
 const f=fixture();assert.equal(f.displayState.annotations.length,0);f.commands.onFocus(f.document.annotations[0]);const picked=f.calls.find(call=>call[0]==='setSelected')[1];assert.equal(picked.genome,'custom');assert.equal(picked.chrom,'A');assert.equal(picked.start,1002);assert.equal(picked.end,1006);assert.deepEqual(f.calls.map(call=>call[0]),['setSelected','setPropertiesOpen','setModal']);assert.deepEqual(f.events,[]);
});
test('metadata, inline rename, delete and original-source restore operate on real canonical A model while browsing B',async()=>{
 const f=fixture();await f.commands.onAction('updateAnnotation',{id:'note-A',label:'Renamed A',color:'#112233'});assert.equal(f.context.state.annotations[0].label,'Renamed A');assert.equal(f.context.state.annotations[0].start,2);await f.commands.onAction('removeAnnotation',{id:'note-A'});assert.equal(f.context.state.annotations.length,0);assert.equal(f.context.state.deletedAnnotations[0].label,'Renamed A');await f.commands.onAction('restoreAnnotation',{id:'note-A'});assert.equal(f.context.state.annotations[0].start,2);assert.equal(f.context.state.annotations[0].anchor.strand,'-');assert.equal(f.context.state.sequence,f.document.sequence);
});
test('deliberate project Ctrl focus frames A absolute target with original strand, not B camera/source',()=>{
 const f=fixture();f.commands.onFocus(f.document.annotations[0],{zoom:true});const call=f.calls.find(call=>call[0]==='frameWorkingDNA');assert.equal(call[1].center,1004);assert.equal(call[1].strand,'-');assert.deepEqual(call[2],{restoreTarget:false});assert.deepEqual(f.calls.find(call=>call[0]==='setRange')[1],{start:2,end:6});assert.equal(f.calls.some(call=>call[0]==='navigate'||call[0]==='updateView'),false);assert.ok(f.calls.findIndex(call=>call[0]==='setModal')<f.calls.indexOf(call));
});
test('project global text editor requires explicit Return while original-target Return delegates to existing restoration',()=>{
 const f=fixture();f.commands.onEditNote('note-A');assert.deepEqual(f.calls,[]);f.commands.onReturnWorking();assert.deepEqual(f.calls,[['setModal',null],['frameOpenedDNA']]);
});
test('retained callbacks retire on workspace, actor, generation, source, history/session and committed lifetime',async()=>{
 for(const patch of [{workspaceId:'B'},{userId:'other'},{generation:2},{sourceKey:'replacement'},{historyIndex:1},{session:{}}]){const f=fixture();f.context={...f.context,...patch};f.commands.onFocus(f.document.annotations[0],{zoom:true});f.commands.onEditNote('note-A');f.commands.onReturnWorking();await assert.rejects(f.commands.onAction('removeAnnotation',{id:'note-A'}));assert.deepEqual(f.calls,[]);assert.deepEqual(f.events,[]);}
 const f=fixture();f.retire();f.commands.onFocus(f.document.annotations[0]);assert.deepEqual(f.calls,[]);
});
test('readonly/history permit inspection but refuse metadata and text mutations',async()=>{
 const f=fixture({readOnly:true});f.context={...f.context,canAnnotate:false};f.commands.onFocus(f.document.annotations[0]);assert.ok(f.calls.some(call=>call[0]==='setSelected'));const before=f.calls.length;f.commands.onEditNote('note-A');assert.equal(f.calls.length,before);await assert.rejects(f.commands.onAction('removeAnnotation',{id:'note-A'}));assert.deepEqual(f.events,[]);
});
test('reference focus retains declared source behavior and no implicit crossassembly switch',()=>{
 const f=fixture();const reference={id:'ref',kind:'highlight',start:10,end:20,anchor:{domain:'reference',assembly:'hg38',contig:'chr2',kind:'interval',start:10,end:20}};f.context={...f.context,state:{...f.document,annotations:[reference]}};f.commands.onFocus(reference,{zoom:true});assert.deepEqual(f.calls.find(call=>call[0]==='fail'),['fail',"Switch to the annotation's assembly before focusing it."]);assert.equal(f.calls.some(call=>['navigate','frameWorkingDNA','setRange'].includes(call[0])),false);
});
test('same-assembly reference Ctrl focus navigates its declared contig and original project text opens only on A',()=>{
 const f=fixture({displayState:{genome:'hg19',chrom:'chr1',browsingReference:true}}),reference={id:'ref',kind:'highlight',start:10,end:20,anchor:{domain:'reference',assembly:'hg19',contig:'chr2',kind:'interval',start:10,end:20}};f.context={...f.context,state:{...f.document,annotations:[reference]}};f.commands.onFocus(reference,{zoom:true});assert.deepEqual(f.calls.find(call=>call[0]==='navigate'),['navigate',{chrom:'chr2',start:10,end:20}]);assert.equal(f.calls.some(call=>call[0]==='setRange'),false);
 const original=fixture();const local=fixture({displayState:original.document,selectionAvailable:true});local.commands.onEditNote('note-A');assert.deepEqual(local.calls,[['setNoteEditor','note-A'],['setModal',null]]);
});
test('historical Ctrl focus changes only replay camera, and retained updater cannot cross history lifetime',()=>{
 const f=fixture({historyIndex:4,readOnly:true});f.context={...f.context,canAnnotate:false};f.commands.onFocus(f.document.annotations[0],{zoom:true});const updater=f.calls.find(call=>call[0]==='setReplayView')[1];const previous={span:1000};assert.equal(updater(previous).center,1004);assert.equal(updater(previous).camera,null);assert.equal(f.calls.some(call=>['frameWorkingDNA','navigate','updateView','setRange'].includes(call[0])),false);assert.deepEqual(f.events,[]);f.retire();assert.equal(updater(previous),previous);
});
test('global reference text editor preserves offscreen other-assembly notes but requires actual displayed and canonical ID membership',()=>{
 const reference={id:'ref',kind:'highlight',start:10,end:20,hidden:true,status:'resolved',anchor:{domain:'reference',assembly:'hg38',contig:'chr2',kind:'interval',start:10,end:20}};
 const displayState={genome:'hg19',chrom:'chr1',start:900000,browsingReference:true,annotations:[reference]},f=fixture({displayState});f.context={...f.context,state:{...f.document,annotations:[reference]}};assert.equal(f.commands.canEditNote(reference),true);f.commands.onEditNote('ref');assert.deepEqual(f.calls,[['setNoteEditor','ref'],['setModal',null]]);
 f.context={...f.context,state:{...f.document,annotations:[]}};assert.equal(f.commands.canEditNote(reference),false);const count=f.calls.length;f.commands.onEditNote('ref');assert.equal(f.calls.length,count);
 const missing=fixture({displayState:{...displayState,annotations:[]}});missing.context={...missing.context,state:{...missing.document,annotations:[reference]}};missing.commands.onEditNote('ref');assert.deepEqual(missing.calls,[]);
});
test('shared-ID copied workspace and same-source history ABA cannot receive retained child saves',async()=>{
 const f=fixture(),save=f.commands.onAction,original=f.context;f.context={...original,workspaceId:'copy-B',state:{...original.state,chrom:'copied-B'}};await assert.rejects(save('updateAnnotation',{id:'note-A',label:'Old A draft'}));assert.deepEqual(f.events,[]);f.context=original;f.retire();await assert.rejects(save('updateAnnotation',{id:'note-A',label:'Old A after history ABA'}));assert.equal(f.context.state.annotations[0].label,'A original');assert.deepEqual(f.events,[]);
});
test('App uses canonical document and guarded command callbacks rather than old browsing origin handler',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),slot=app.slice(app.indexOf('{modal === "annotations" && <AnnotationManagerDialog'),app.indexOf("{modal === 'layout-arrangement'"));assert.match(slot,/state=\{inspectionDocument\}/);assert.match(slot,/chromosomes=\{annotationManagerChromosomes\}/);assert.match(app,/matchingChromosomeMetadata\(inspectionDocument,rawChromosomes,chromosomeAssembly\)/);for(const name of ['onAction','onFocus','onEditNote','onReturnWorking'])assert.ok(slot.includes(`${name}={annotationManagerCommands.${name}}`));assert.doesNotMatch(slot,/state\.start\+a\.start/);
});
