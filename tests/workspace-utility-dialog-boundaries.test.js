import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createEvidenceRecordCommands} from '../src/workspace-evidence-record-commands.js';
import {initialState,applyAction} from '../shared/model.js';
const require=createRequire(import.meta.url);
async function production(name){
 let source=await readFile(new URL(`../src/${name}.jsx`,import.meta.url),'utf8');
 source=source.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`)
 .replace("import Modal from './WorkspaceModal.jsx';",'const Modal="test-modal";')
 .replace("import {FeatureList} from './FeatureList.jsx';",'const FeatureList="test-features";')
 .replace("import LayoutArrangement from './LayoutArrangement.jsx';",'const LayoutArrangement="test-arrangement";');
 const {code}=await transform(source,{loader:'jsx',format:'esm'});return (await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)).default;
}
const Palette=await production('CommandPaletteDialog'),Features=await production('FeatureListDialog'),Arrangement=await production('LayoutArrangementDialog');
function nodes(node){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
function text(node){if(node==null||typeof node==='boolean')return '';if(typeof node!=='object')return String(node);return [node.props?.children].flat(Infinity).map(text).join('');}

test('production command palette retains canonical modal, exact choices/keys and command delegation',()=>{
 const calls=[],close=()=>{},props={onClose:close,onTutorial:()=>calls.push(['tutorial']),onLayout:name=>calls.push(['layout',name]),onSearch:()=>calls.push(['search']),onBrowser:()=>calls.push(['browser']),onAnnotations:()=>calls.push(['annotations'])},tree=Palette(props),all=nodes(tree),buttons=all.filter(n=>n.type==='button');
 assert.equal(tree.type,'test-modal');assert.equal(tree.props.title,'Command palette');assert.equal(tree.props.onClose,close);assert.equal(tree.props.children.props.className,'command-list');assert.deepEqual(buttons.map(text),['Personalized tutorial','Switch to Studio','Switch to Immersive','Search genome','Open conventional sequence browser','Manage annotations']);assert.deepEqual(buttons.filter(n=>n.key!==null).map(n=>n.key),['studio','immersive']);buttons.forEach(n=>n.props.onClick());assert.deepEqual(calls,[['tutorial'],['layout','studio'],['layout','immersive'],['search'],['browser'],['annotations']]);
});

test('production feature list dialog preserves canonical data/view/selection callback ownership',()=>{
 const data={tracks:[{id:'gene'}]},view={center:100,span:20},select=()=>{},close=()=>{},tree=Features({data,view,onSelect:select,onClose:close});
 assert.equal(tree.type,'test-modal');assert.equal(tree.props.title,'Genomic evidence records');assert.equal(tree.props.onClose,close);assert.equal(tree.props.children.type,'test-features');assert.deepEqual(tree.props.children.props,{data,view,onSelect:select});assert.equal(tree.key,null);assert.equal(tree.props.children.key,null);
});

test('production layout arrangement dialog retains local presentation model and existing context-facing child',()=>{
 const presentation={dockOpen:true,tracksOpen:false},change=()=>{},close=()=>{};
 for(const layout of ['studio','immersive']){const tree=Arrangement({layout,presentation,onChange:change,onClose:close});assert.equal(tree.type,'test-modal');assert.equal(tree.props.title,`Arrange ${layout} layout`);assert.equal(tree.props.onClose,close);assert.equal(tree.props.children.type,'test-arrangement');assert.deepEqual(tree.props.children.props,{layout,presentation,onChange:change});assert.equal(tree.key,null);}
});

test('App retains command destination focus/order, feature-select-before-close and local-only layout setter',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
 function expression(component,name){const scope=app.indexOf('<'+component+' '),token=name+'={',position=app.indexOf(token,scope);assert.ok(scope>=0&&position>scope);let depth=1,quote=null,index=position+token.length;for(;index<app.length;index++){const char=app[index];if(quote){if(char==='\\'){index++;continue;}if(char===quote)quote=null;continue;}if(['"',"'",'`'].includes(char)){quote=char;continue;}if(char==='{')depth++;if(char==='}'&&!--depth)break;}return app.slice(position+token.length,index);}
 const calls=[],environment={setModal:value=>calls.push(['modal',value]),openTutorial:()=>calls.push(['tutorial']),requestLayout:name=>calls.push(['layout',name]),setDockOpen:value=>calls.push(['dock',value]),document:{querySelector:selector=>{calls.push(['selector',selector]);return {focus:()=>calls.push(['focus'])};}}},command=name=>Function(...Object.keys(environment),'return ('+expression('CommandPaletteDialog',name)+');')(...Object.values(environment));
 command('onTutorial')();assert.deepEqual(calls,[['modal',null],['tutorial']]);calls.length=0;command('onLayout')('immersive');assert.deepEqual(calls,[['layout','immersive'],['modal',null]]);calls.length=0;command('onSearch')();assert.deepEqual(calls,[['modal',null],['selector','[aria-label="Search genome"]'],['focus']]);calls.length=0;command('onBrowser')();assert.deepEqual(calls,[['dock',true],['modal',null]]);calls.length=0;command('onAnnotations')();assert.deepEqual(calls,[['modal','annotations']]);calls.length=0;
 const selected={id:'feature'},state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'A',start:0,sequence:'ACGT'}}),work={id:'A',state,revision:0,events:[]},workRef={current:work};
 const evidenceRecordCommands=createEvidenceRecordCommands({work,user:{id:'u'},historyIndex:null,documentState:state,displayState:state,workRef,statusIdentity:{current:{userId:'u'}},loadGeneration:{current:0},readCommittedHistory:()=>null,readSceneCardContext:()=>({}),isCurrentInteraction:()=>true,selectFeature:feature=>{calls.push(['select',feature]);return true;}});
 const select=Function('evidenceRecordCommands','setModal','return ('+expression('FeatureListDialog','onSelect')+');')(evidenceRecordCommands,value=>calls.push(['modal',value]));select(selected);assert.deepEqual(calls,[['select',selected],['modal',null]]);calls.length=0;workRef.current={...work,id:'B'};select(selected);assert.deepEqual(calls,[],'a retired selection cannot close another owner modal');
 assert.match(app,/modal === 'commands' && <CommandPaletteDialog/);assert.match(app,/modal === "features" && <FeatureListDialog data=\{\{\.\.\.trackData,overlays:state\.overlays\}\} view=\{shownView\}/);assert.match(app,/modal === 'layout-arrangement' && <LayoutArrangementDialog layout=\{layout\} presentation=\{presentation\} onChange=\{setPresentation\}/);
});
