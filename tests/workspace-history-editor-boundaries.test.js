import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import React,{act} from 'react';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.url);
async function production(name){
 let source=await readFile(new URL(`../src/${name}.jsx`,import.meta.url),'utf8');
 if(name==='WorkspaceHistoryPanel'){
  const {parse}=require('@babel/parser'),declaration=parse(source,{sourceType:'module',plugins:['jsx']}).program.body.find(node=>node.type==='ExportDefaultDeclaration').declaration,returned=declaration.body.body.find(node=>node.type==='ReturnStatement').argument;
  source=source.slice(0,returned.start)+'(globalThis.__historyBoundaryTree=('+source.slice(returned.start,returned.end)+'),null)'+source.slice(returned.end);
 }
 // This original extraction checks delegate identity at its controlled numeric
 // leaf. Full draft/guard behavior is mounted in history-page-numeric-draft.
 if(name==='WorkspaceHistoryPanel')source=source.replace('onChange={event=>{if(diffCurrent())diffDraft.onChange(event);}}','onChange={onDiffFromChange}');
 source=source.replace("import SliderPrecisionControl from './SliderPrecisionControl.jsx';",'const SliderPrecisionControl="test-precision";').replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`)
 .replace(/import \{([^}]+)\} from 'lucide-react';/g,(_,names)=>'const '+names.split(',').map(name=>`${name.trim()}=${JSON.stringify('test-'+name.trim())}`).join(',')+';')
 .replace("import WindowResize from './PersistedWindowResize.jsx';",'const WindowResize="test-resize";')
 .replace("import NamedVersionControls from './NamedVersionControls.jsx';",'const NamedVersionControls="test-bookmarks";')
 .replace("from './EditFeedback.js'",`from ${JSON.stringify(new URL('../src/EditFeedback.js',import.meta.url).href)}`)
 .replace("from '../shared/canonical-history-edit.js'",`from ${JSON.stringify(new URL('../shared/canonical-history-edit.js',import.meta.url).href)}`)
 .replace("from '../shared/history-action-presentation.js'",`from ${JSON.stringify(new URL('../shared/history-action-presentation.js',import.meta.url).href)}`)
 .replace("from './use-owned-numeric-draft.js'",`from ${JSON.stringify(new URL('../src/use-owned-numeric-draft.js',import.meta.url).href)}`)
 .replace("from './use-history-filters.js'",`from ${JSON.stringify(new URL('../src/use-history-filters.js',import.meta.url).href)}`)
 .replace("from '../shared/history-filter-presentation.js'",`from ${JSON.stringify(new URL('../shared/history-filter-presentation.js',import.meta.url).href)}`)
 .replace("from './settings-destination-context.js'",`from ${JSON.stringify(new URL('../src/settings-destination-context.js',import.meta.url).href)}`)
 .replace("from '../shared/model.js'",`from ${JSON.stringify(new URL('../shared/model.js',import.meta.url).href)}`);
 const {code}=await transform(source,{loader:'jsx',format:'esm'});
 const Component=(await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)).default;
 if(name!=='WorkspaceHistoryPanel')return Component;
 // Real React executes the newly stateful parent's hooks; capture only its
 // original JSX tree, retaining this fixture's existing controlled leaf scope.
 return props=>{const existed=Object.hasOwn(globalThis,'__historyBoundaryTree'),prior=globalThis.__historyBoundaryTree;try{renderToStaticMarkup(React.createElement(Component,props));return globalThis.__historyBoundaryTree;}finally{if(existed)globalThis.__historyBoundaryTree=prior;else delete globalThis.__historyBoundaryTree;}};
}
const History=await production('WorkspaceHistoryPanel');
function editorTree(node){if(!React.isValidElement(node))return node;return {type:node.props.tag??node.type,key:node.key,props:{...node.props,children:[node.props.children].flat(Infinity).map(editorTree)}};}
function nodes(node){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
function text(node){if(node==null||typeof node==='boolean')return '';if(typeof node!=='object')return String(node);return [node.props?.children].flat(Infinity).map(text).join('');}

test('production full history panel retains DOM, diff disclosure, keyed reverse events and canonical bookmark inputs',()=>{
 const events=[{id:'first',type:'load',revision:1,userName:'A',time:1000,color:'#123456'},{id:'second',type:'edit',revision:2,userName:'B',time:2000,color:'#abcdef',payload:{start:1,end:4,sequence:'TT'}}],before=structuredClone(events),bookmarks=[{id:'b',revision:1,label:'Saved'}],props={layout:'immersive',headRevision:2,historyIndex:null,playing:false,speed:5,readOnly:false,diffFrom:3,diff:[{removed:true,value:'AC'},{added:true,value:'TT'}],historyTargetIsDraft:true,events,bookmarkName:'Name',bookmarks,onBookmarkNameChange(){},onSaveBookmark(){},onSelectBookmark(){}};
 const tree=History(props),all=nodes(tree);
 assert.equal(tree.type,'section');assert.equal(tree.props.className,'history-panel');assert.deepEqual(all.find(n=>n.type==='test-resize').props,{label:'version history',minWidth:320,anchoredBottom:true,resetKey:'immersive'});
 const named=all.find(n=>n.type==='test-bookmarks');assert.deepEqual(named.props,{name:'Name',readOnly:false,bookmarks,onNameChange:props.onBookmarkNameChange,onSave:props.onSaveBookmark,onSelectRevision:props.onSelectBookmark});
 assert.deepEqual(all.filter(n=>n.props?.className==='diff-added'||n.props?.className==='diff-removed').map(n=>[n.key,n.props.className,n.props.children]),[['0','diff-removed','AC'],['1','diff-added','TT']]);
 const list=all.find(n=>n.props?.className==='history-events');assert.deepEqual(list.props.children.map(n=>n.key),['1','0']);assert.ok(text(list.props.children[0]).includes('revision 2'));assert.ok(text(list.props.children[1]).includes('revision 1'));assert.deepEqual(events,before);assert.ok(text(list).includes('3 bases replaced by 2'));
 const disclosure=all.find(n=>n.props?.role==='status');assert.ok(text(disclosure).includes('intended local draft (not yet acknowledged)'));assert.ok(text(disclosure).includes('against revision 2'));
 assert.equal(all.find(n=>n.props?.['aria-label']==='History revision').props.value,2);assert.equal(all.find(n=>n.type==='button'&&text(n)==='Restore this version').props.disabled,true);
});

test('production history callbacks remain delegated with precise event revision and empty states',()=>{
 const calls=[],callbacks=Object.fromEntries(['onReturnLive','onClose','onPlay','onStop','onRestore','onSpeedChange','onRevisionChange','onDiffFromChange'].map(name=>[name,()=>calls.push(name)])),props={layout:'studio',headRevision:5,historyIndex:2,playing:true,speed:20,readOnly:true,diffFrom:0,diff:[],historyTargetIsDraft:false,events:[{id:'event',revision:2,type:'unknown',time:1000,userName:'A'}],bookmarkName:'',bookmarks:[],...callbacks,onSelectEvent:revision=>calls.push(['event',revision])},all=nodes(History(props));
 for(const [label,name] of [['Return to live','onReturnLive'],['Pause','onPlay'],['Restore this version','onRestore']])assert.equal(all.find(n=>n.type==='button'&&text(n).trim()===label).props.onClick,callbacks[name]);
 assert.equal(all.find(n=>n.props?.['aria-label']==='Close history panel').props.onClick,callbacks.onClose);assert.equal(all.find(n=>n.props?.['aria-label']==='Stop replay').props.onClick,callbacks.onStop);
 for(const [label,name] of [['Replay speed','onSpeedChange'],['History revision','onRevisionChange'],['Diff base revision','onDiffFromChange']])assert.equal(all.find(n=>n.props?.['aria-label']===label).props.onChange,callbacks[name]);
 const event=all.find(n=>n.type==='button'&&n.key==='event');assert.equal(event.props.className,'active');event.props.onClick();assert.deepEqual(calls,[['event',2]]);assert.ok(text(event).includes('recorded a workspace change'));assert.ok(all.some(n=>text(n)==='No sequence changes.'));assert.ok(all.some(n=>n.props?.role==='status'&&/Comparing historical revision 2.*revision 0/.test(text(n))));
});

test('production advanced editor retains controlled local fields, bounded preview and exact selection intents',async()=>{
 const calls=[],range={start:30,end:33},sequence='ACGT'.repeat(20),props={layout:'studio',shownPanel:'edit',sequence,sequenceName:'DNA',assembly:'custom',chrom:'construct',start:100,end:180,range,replacementDNA:'TT',annotationLabel:'Note',color:'#66dfb1',annotations:[{id:'note',start:2,end:5,label:'Saved',color:'#123456'}],mutationDisabled:false,onSelectRange:value=>calls.push(['range',value]),onApplyEdit:mode=>calls.push(['edit',mode]),onRemoveAnnotation:id=>calls.push(['remove',id])};
 return mountedChrome('AdvancedRangeEditor',props,async({env})=>{
 const tree=editorTree(env.output),all=nodes(tree);
 assert.equal(tree.type,'section');assert.equal(tree.props.className,'editor-panel');const resize=all.find(n=>n.type?.name==='PersistedWindowResize');assert.deepEqual({...resize.props,children:undefined},{label:'sequence editor',minWidth:320,anchoredBottom:true,resetKey:'studio',children:undefined});
 const preview=all.find(n=>n.props?.className==='sequence-preview'),bases=nodes(preview).filter(n=>n.type==='button');assert.equal(bases.length,80);assert.equal(bases[0].key,'0');assert.equal(bases[0].props.title,'Position 101');assert.deepEqual(bases.filter(n=>n.props.className==='selected').map(n=>n.key),['30','31','32']);bases[0].props.onClick();
 assert.equal(all.find(n=>n.props?.['aria-label']==='Edit start').props.value,30);assert.equal(all.find(n=>n.props?.['aria-label']==='Edit end').props.value,33);assert.equal(all.find(n=>n.props?.['aria-label']==='Edit end').props.max,80);assert.equal(all.find(n=>n.props?.['aria-label']==='Replacement DNA').props.value,'TT');assert.equal(all.find(n=>n.props?.['aria-label']==='Annotation label').props.value,'Note');
 for(const [label,confirmation] of [['Replace','replacement'],['Insert','insertion'],['Delete','deletion']]){await act(async()=>env.nativeNodes().find(n=>n.tag==='button'&&text(n).trim()===label).props.onClick());await act(async()=>env.nativeNodes().find(n=>n.tag==='button'&&text(n).trim()==='Confirm '+confirmation).props.onClick());}
 const row=all.find(n=>n.key==='note'),rowButtons=nodes(row).filter(n=>n.type==='button');rowButtons[0].props.onClick();rowButtons[1].props.onClick();
 assert.deepEqual(calls,[['range',{start:0,end:1}],['edit','replace'],['edit','insert'],['edit','delete'],['range',{start:2,end:5}],['remove','note']]);
 });
});

test('production advanced editor retains readonly mutation gates, empty content and callback identity',async()=>{
 const delegated=[],callbacks=Object.fromEntries(['onClose','onExport','onAnnotate','onStartChange','onEndChange','onReplacementChange','onAnnotationChange','onColorChange'].map(name=>[name,event=>delegated.push([name,event])])),props={layout:'immersive',shownPanel:'edit',sequence:'',sequenceName:'DNA',assembly:'custom',chrom:'c',start:0,end:0,range:{start:0,end:0},replacementDNA:'',annotationLabel:'',color:'#66dfb1',annotations:[],mutationDisabled:true,...callbacks};
 return mountedChrome('AdvancedRangeEditor',props,async({env})=>{const tree=editorTree(env.output),all=nodes(tree);
 const exportButton=all.find(n=>n.props?.['aria-label']==='Export displayed sequence FASTA');assert.equal(exportButton.props.onClick,callbacks.onExport);assert.equal(exportButton.props.disabled,true);
 for(const [label,name,value] of [['Edit start','onStartChange','1'],['Edit end','onEndChange','1'],['Replacement DNA','onReplacementChange','T']]){const event={target:{value}};await act(async()=>env.nativeNodes().find(n=>n.props?.['aria-label']===label).props.onChange(event));assert.ok(delegated.some(entry=>entry[0]===name&&entry[1]===event),'original callback receives literal event');}
 for(const [label,name] of [['Annotation label','onAnnotationChange'],['Annotation color','onColorChange']])assert.equal(all.find(n=>n.props?.['aria-label']===label).props.onChange,callbacks[name]);
 await act(async()=>env.nativeNodes().find(n=>n.props?.['aria-label']==='Close advanced editor').props.onClick());assert.ok(delegated.some(entry=>entry[0]==='onClose'));
 for(const label of ['Replace','Insert','Delete','Add annotation'])assert.equal(all.find(n=>n.type==='button'&&text(n).trim()===label).props.disabled,true);
 assert.equal(all.find(n=>n.type==='button'&&text(n).trim()==='Add annotation').props.onClick,callbacks.onAnnotate);assert.ok(text(tree).includes('Open a UCSC region or create your own sequence'));assert.ok(text(tree).includes('Your annotations appear in both the 2D and 3D'));
 });
});

test('App history/editor callbacks preserve distinct playback orders, local field updates and recorded export',async()=>{
 const app=(await readFile(new URL('../src/App.jsx',import.meta.url),'utf8')).replace(/\r\n/g,'\n');
 function expression(component,name){
  const scope=app.indexOf('<'+component+' '),token=name+'={',position=app.indexOf(token,scope);assert.ok(scope>=0&&position>scope);
  let depth=1,quote=null,index=position+token.length;
  for(;index<app.length;index++){const char=app[index];if(quote){if(char==='\\'){index++;continue;}if(char===quote)quote=null;continue;}if(['"',"'",'`'].includes(char)){quote=char;continue;}if(char==='{')depth++;if(char==='}'&&!--depth)break;}
  return app.slice(position+token.length,index);
 }
 const calls=[],environment={playing:false,historyIndex:null,work:{events:[{},{}]},setHistoryIndex:value=>calls.push(['index',value]),setPlaying:value=>calls.push(['playing',value]),setSpeed:value=>calls.push(['speed',value]),setDiffFrom:value=>calls.push(['diff',value])};
 const handler=(component,name,env=environment)=>Function(...Object.keys(env),'return ('+expression(component,name)+');')(...Object.values(env));
 handler('WorkspaceHistoryPanel','onReturnLive')();assert.deepEqual(calls,[['index',null],['playing',false]]);calls.length=0;
 handler('WorkspaceHistoryPanel','onPlay')();assert.deepEqual(calls,[['index',0],['playing',true]]);calls.length=0;
 handler('WorkspaceHistoryPanel','onStop')();assert.deepEqual(calls,[['playing',false],['index',0]]);calls.length=0;
 handler('WorkspaceHistoryPanel','onRevisionChange')({target:{value:'7'}});assert.deepEqual(calls,[['index',7],['playing',false]]);calls.length=0;
 handler('WorkspaceHistoryPanel','onSelectEvent')(3);assert.deepEqual(calls,[['index',3],['playing',false]]);calls.length=0;
 handler('WorkspaceHistoryPanel','onSpeedChange')({target:{value:'20'}});handler('WorkspaceHistoryPanel','onDiffFromChange')({target:{value:'2'}});assert.deepEqual(calls,[['speed',20],['diff',2]]);
 let selected={start:1,end:9},replacement='',annotation='',color='';
 const editorEnvironment={setRange:update=>{selected=update(selected);},setEditSequence:value=>{replacement=value;},setAnnotation:value=>{annotation=value;},rawSetColor:value=>{color=value;},annotationFormIntent:{current:0}};
 for(const name of ['changeAnnotation','setColor']){const callback=app.match(new RegExp('const '+name+'=(.*);'))?.[1];assert.ok(callback,name);editorEnvironment[name]=Function('env',`with(env){return (${callback});}`)(editorEnvironment);}
 handler('AdvancedRangeEditor','onStartChange',editorEnvironment)({target:{value:'3'}});assert.deepEqual(selected,{start:3,end:9});handler('AdvancedRangeEditor','onEndChange',editorEnvironment)({target:{value:'6'}});assert.deepEqual(selected,{start:3,end:6});
 handler('AdvancedRangeEditor','onReplacementChange',editorEnvironment)({target:{value:'acgn'}});handler('AdvancedRangeEditor','onAnnotationChange',editorEnvironment)({target:{value:'Note'}});handler('AdvancedRangeEditor','onColorChange',editorEnvironment)({target:{value:'#112233'}});assert.deepEqual([replacement,annotation,color],['ACGN','Note','#112233']);assert.equal(editorEnvironment.annotationFormIntent.current,2);
 const downloads=[];handler('AdvancedRangeEditor','onExport',{state:{name:'Recorded',genome:'custom',chrom:'c',start:100,end:104,sequence:'ACGT'},download:(...args)=>downloads.push(args)})();assert.deepEqual(downloads,[['biolens-sequence.fasta','>Recorded custom c:101-104\nACGT','text/plain']]);
 const removes=[];await handler('AdvancedRangeEditor','onRemoveAnnotation',{action:(...args)=>{removes.push(args);return Promise.reject(new Error('Retained original error policy'));}})('note');assert.deepEqual(removes,[['removeAnnotation',{id:'note'}]]);
 assert.match(app,/<SettingsDestinationProvider[^>]*panel="history"[^>]*open=\{historyVisible&&shownPanel==='history'\}>\s*<WorkspaceHistoryPanel open=\{historyVisible&&shownPanel==='history'\}/);assert.doesNotMatch(app,/shownPanel === "history" && historyIndex === null \? \(\s*<WorkspaceHistoryPanel/,'History keeps its private filters mounted during replacement and replay');assert.match(app,/shownPanel === "edit" && advancedEditing \? \(\s*<AdvancedRangeEditor/);assert.match(app,/mutationDisabled=\{historyIndex!==null\|\|readOnlyProject\|\|state\.browsingReference===true\}/);for(const readOnlyProject of [false,true]){const selections=[];handler('AdvancedRangeEditor','onSelectRange',{readOnlyProject,selectRange:(...args)=>selections.push(args)})({start:3,end:6});assert.deepEqual(selections,[[{start:3,end:6},!readOnlyProject,{selectOnly:!readOnlyProject}]]);}
});
