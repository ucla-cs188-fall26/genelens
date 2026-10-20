import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState,applyAction} from '../shared/model.js';
import {createAnnotationManagerCommands} from '../src/workspace-annotation-manager-commands.js';
const require=createRequire(import.meta.url);
async function production(name){
 let source=await readFile(new URL(`../src/${name}.jsx`,import.meta.url),'utf8');
 source=source.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`)
 .replace("import Modal from './WorkspaceModal.jsx';",'const Modal="test-modal";')
 .replace("import {ImportPreview} from './ImportPreview.jsx';",'const ImportPreview="test-import-preview";')
 .replace("import {AnnotationManager} from './AnnotationManager.jsx';",'const AnnotationManager="test-annotation-manager";');
 const {code}=await transform(source,{loader:'jsx',format:'esm'});return (await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)).default;
}
const Import=await production('WorkspaceImportDialog'),Manager=await production('AnnotationManagerDialog');

test('production import dialog retains canonical staging identity, immutable reference and callbacks',()=>{
 const state={genome:'hg38',chrom:'chr2'},referenceState={genome:'hg38',chrom:'chr1',reference:'ACGT'},chromosomes=[{name:'chr1',size:100}],onImport=()=>{},onError=()=>{},onClose=()=>{},props={state,referenceState,chromosomes,workspaceId:'work',revision:7,onImport,onError,onClose},tree=Import(props);
 assert.equal(tree.type,'test-modal');assert.equal(tree.props.title,'Import into BioLens');assert.equal(tree.props.onClose,onClose);assert.equal(tree.key,null);const preview=[tree.props.children].flat().find(child=>child?.type==='test-import-preview');assert.equal(preview.type,'test-import-preview');assert.equal(preview.key,null);assert.deepEqual(preview.props,{state,referenceState,chromosomes,workspaceId:'work',revision:7,pending:false,onInputIntent:undefined,onImport,onError});
});

test('production annotation manager dialog retains independent owner/live/readonly contracts and callbacks',()=>{
 const onClose=()=>{},callbacks=Object.fromEntries(['onAction','onEditNote','onError','onFocus','readContext','canEditNote','onReturnWorking'].map(name=>[name,()=>{}])),state={annotations:[]},range={start:2,end:4},chromosomes=[],referenceState={genome:'hg19'},referenceChromosomes=[{name:'chr2',size:500}];
 for(const [isLive,readOnly] of [[true,false],[true,true],[false,true]]){
  const tree=Manager({workspaceId:'work',userId:'u',isLive,state,range,chromosomes,referenceState,referenceChromosomes,readOnly,onClose,selectionAvailable:false,browsingReference:true,...callbacks});assert.equal(tree.type,'test-modal');assert.equal(tree.props.title,'Project annotations');assert.equal(tree.props.onClose,onClose);assert.equal(tree.key,null);assert.equal(tree.props.children.key,null);assert.equal(tree.props.children.type,'test-annotation-manager');assert.deepEqual(tree.props.children.props,{workspaceId:'work',userId:'u',isLive,state,range,chromosomes,referenceState,referenceChromosomes,readOnly,selectionAvailable:false,browsingReference:true,...callbacks});
 }
});

test('App annotation dialog retains marker/selection ordering, Ctrl-only framing and editor destination before close',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
 function expression(name){const scope=app.indexOf('<AnnotationManagerDialog '),token=name+'={',position=app.indexOf(token,scope);assert.ok(scope>=0&&position>scope);let depth=1,quote=null,index=position+token.length;for(;index<app.length;index++){const char=app[index];if(quote){if(char==='\\'){index++;continue;}if(char===quote)quote=null;continue;}if(['"',"'",'`'].includes(char)){quote=char;continue;}if(char==='{')depth++;if(char==='}'&&!--depth)break;}return app.slice(position+token.length,index);}
 const calls=[];
 let document=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:1000,sequence:'ACGT'.repeat(10),source:'SIMULATED'}});
 document=applyAction(document,{id:'note',type:'annotation',payload:{kind:'text',label:'Saved',start:2,end:4}});
 document=applyAction(document,{id:'ref',type:'annotation',payload:{kind:'highlight',start:800,end:805,anchor:{domain:'reference',assembly:'hg38',contig:'chr2',start:800,end:805}}});
 const note=document.annotations.find(item=>item.id==='note'),reference=document.annotations.find(item=>item.id==='ref');assert.ok(note&&reference);
 const makeCommands=(overrides={})=>{
  const historyIndex=overrides.historyIndex??null,context={workspaceId:'work',userId:'u',generation:0,historyIndex,sourceKey:'source',state:document,currentIntent:true,canAnnotate:true};
  return createAnnotationManagerCommands({workspaceId:'work',userId:'u',historyIndex,documentState:document,displayState:document,workingStrand:'-',selectionAvailable:true,readOnly:false,readContext:()=>context,isCurrentInteraction:()=>true,action:()=>assert.fail('Inspection must not mutate'),setSelected:value=>calls.push(['selected',value]),setPropertiesOpen:value=>calls.push(['properties',value]),setRange:value=>calls.push(['range',value]),setModal:value=>calls.push(['modal',value]),setNoteEditor:value=>calls.push(['editor',value]),frameWorkingDNA:(patch,options)=>calls.push(['working',patch,options]),setReplayView:updater=>calls.push(['replay',updater({})]),updateView:value=>calls.push(['view',value]),navigate:value=>calls.push(['navigate',value]),fail:value=>calls.push(['error',value]),...overrides});
 };
 const bind=(name,annotationManagerCommands)=>Function('annotationManagerCommands','return ('+expression(name)+');')(annotationManagerCommands);
 const commands=makeCommands(),focus=bind('onFocus',commands);focus(note);assert.deepEqual(calls.map(call=>call[0]),['selected','properties','range','modal']);assert.equal(calls[0][1].start,1002);assert.equal(calls[0][1].end,1004);assert.deepEqual(calls[2][1],{start:2,end:4});assert.equal(calls[0][1].inspectionTarget.annotationId,'note');calls.length=0;
 focus(note,{zoom:true});assert.deepEqual(calls.map(call=>call[0]),['selected','properties','range','modal','working']);assert.deepEqual(calls[4],['working',{center:1003,span:36,sceneLevel:'sequence',strand:'-',geneView:false,camera:null},{restoreTarget:false}]);calls.length=0;
 focus(reference);assert.deepEqual(calls.map(call=>call[0]),['selected','properties','modal']);calls.length=0;
 focus(reference,{zoom:true});assert.deepEqual(calls.map(call=>call[0]),['selected','properties','modal','navigate']);assert.deepEqual(calls[3][1],{chrom:'chr2',start:800,end:805});calls.length=0;
 bind('onEditNote',commands)('note');assert.deepEqual(calls,[['editor','note'],['modal',null]]);calls.length=0;
 for(const overrides of [{readOnly:true},{historyIndex:2}]){bind('onEditNote',makeCommands(overrides))('note');assert.deepEqual(calls,[]);}
 bind('onFocus',makeCommands({historyIndex:2}))(note,{zoom:true});assert.deepEqual(calls.map(call=>call[0]),['selected','properties','modal','replay']);assert.equal(calls[3][1].center,1003);assert.equal(calls[3][1].span,36);assert.equal(calls[3][1].camera,null);calls.length=0;
 assert.match(app,/modal === "annotations" && <AnnotationManagerDialog[\s\S]*?workspaceId=\{work\.id\} userId=\{user\.id\} isLive=\{historyIndex===null\}/);assert.match(app,/readOnly=\{historyIndex!==null\|\|readOnlyProject\}[\s\S]*?onAction=\{annotationManagerCommands\.onAction\}/);
 assert.match(app,/modal === "import" && <WorkspaceImportDialog state=\{state\} referenceState=\{work\.state\}[\s\S]*?onImport=\{importData\}/);
});
