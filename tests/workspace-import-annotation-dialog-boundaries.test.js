import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {markAnnotationInspection} from '../shared/annotation-inspection.js';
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
 const onClose=()=>{},callbacks=Object.fromEntries(['onAction','onEditNote','onError','onFocus','readContext'].map(name=>[name,()=>{}])),state={annotations:[]},range={start:2,end:4},chromosomes=[];
 for(const [isLive,readOnly] of [[true,false],[true,true],[false,true]]){
  const tree=Manager({workspaceId:'work',userId:'u',isLive,state,range,chromosomes,readOnly,onClose,...callbacks});assert.equal(tree.type,'test-modal');assert.equal(tree.props.title,'Project annotations');assert.equal(tree.props.onClose,onClose);assert.equal(tree.key,null);assert.equal(tree.props.children.key,null);assert.equal(tree.props.children.type,'test-annotation-manager');assert.deepEqual(tree.props.children.props,{workspaceId:'work',userId:'u',isLive,state,range,chromosomes,readOnly,...callbacks});
 }
});

test('App annotation dialog retains marker/selection ordering, Ctrl-only framing and editor destination before close',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
 function expression(name){const scope=app.indexOf('<AnnotationManagerDialog '),token=name+'={',position=app.indexOf(token,scope);assert.ok(scope>=0&&position>scope);let depth=1,quote=null,index=position+token.length;for(;index<app.length;index++){const char=app[index];if(quote){if(char==='\\'){index++;continue;}if(char===quote)quote=null;continue;}if(['"',"'",'`'].includes(char)){quote=char;continue;}if(char==='{')depth++;if(char==='}'&&!--depth)break;}return app.slice(position+token.length,index);}
 const calls=[],inspectionDocument={annotations:[]},environment={state:{genome:'hg38',chrom:'chr1',start:1000},work:{id:'work'},inspectionDocument,markAnnotationInspection,resolveAnnotationInspection:(selected,context)=>{assert.equal(context.workspaceId,'work');assert.equal(context.documentState,inspectionDocument);assert.equal(selected.id,'note');return {status:'active',boundary:false,fragments:[{start:2,end:4}]};},setSelected:value=>calls.push(['selected',value]),setPropertiesOpen:value=>calls.push(['properties',value]),setRange:value=>calls.push(['range',value]),setModal:value=>calls.push(['modal',value]),updateView:value=>calls.push(['view',value]),navigate:value=>calls.push(['navigate',value]),fail:value=>calls.push(['error',value])};
 const focus=Function(...Object.keys(environment),'return ('+expression('onFocus')+');')(...Object.values(environment)),note={id:'note',label:'Saved',start:2,end:4};focus(note);assert.deepEqual(calls.map(call=>call[0]),['selected','properties','range','modal']);assert.equal(calls[0][1].start,1002);assert.equal(calls[0][1].end,1004);assert.deepEqual(calls[2][1],{start:2,end:4});calls.length=0;
 const reference={id:'ref',start:800,end:805,anchor:{domain:'reference',assembly:'hg38',contig:'chr2',start:800,end:805}};focus(reference,{zoom:true});assert.deepEqual(calls.map(call=>call[0]),['selected','properties','navigate','modal']);assert.deepEqual(calls[2][1],{chrom:'chr2',start:800,end:805});calls.length=0;
 const edit=Function('setNoteEditor','setModal','return ('+expression('onEditNote')+');')(id=>calls.push(['editor',id]),value=>calls.push(['modal',value]));edit('note');assert.deepEqual(calls,[['editor','note'],['modal',null]]);
 assert.match(app,/modal === "annotations" && <AnnotationManagerDialog[\s\S]*?workspaceId=\{work\.id\} userId=\{user\.id\} isLive=\{historyIndex===null\}/);assert.match(app,/readOnly=\{historyIndex!==null\|\|readOnlyProject\} onAction=\{action\}/);
 assert.match(app,/modal === "import" && <WorkspaceImportDialog state=\{state\} referenceState=\{work\.state\}[\s\S]*?onImport=\{importData\}/);
});
