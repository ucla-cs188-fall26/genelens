import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';

const require=createRequire(import.meta.url);
async function production(name){
 let source=await readFile(new URL(`../src/${name}.jsx`,import.meta.url),'utf8');
 source=source.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`)
   .replace(/import \{([^}]+)\} from 'lucide-react';/g,(_,names)=>'const '+names.split(',').map(name=>`${name.trim()}=${JSON.stringify('test-'+name.trim())}`).join(',')+';')
   .replace("import {StudioMenu} from './StudioChrome.jsx';",'const StudioMenu="test-menu";')
   .replace("from '../shared/search-suggestion-source.js'",`from ${JSON.stringify(new URL('../shared/search-suggestion-source.js',import.meta.url).href)}`)
   .replace("from '../shared/workspace-menu-commands.js'",`from ${JSON.stringify(new URL('../shared/workspace-menu-commands.js',import.meta.url).href)}`);
 const {code}=await transform(source,{loader:'jsx',format:'esm'});
 return (await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)).default;
}
const Layouts=await production('WorkspaceLayoutSwitch'),Actions=await production('WorkspaceHeaderActions');
function nodes(node){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
function text(node){if(node==null||typeof node==='boolean')return '';if(typeof node!=='object')return String(node);return [node.props?.children].flat(Infinity).map(text).join('');}

test('production menubar retains every menu/action, tool/peer identity and busy annotation gates',async()=>{
 const calls=[],callbacks=['onNew','onOpenControls','onImport','onCopy','onExportWorkspace','onExportFasta','onExportAnnotations','onExportVcf','onEditDNA','onConflicts','onAdvancedEditor','onCommands','onArrange','onFrame','onResetHeadOn','onToggleProperties','onToggleDock','onToggleCollection','onReverseComplement','onToggleTheme','onToggleMotion','onConventional','onImmersive','onFeatures','onToggleAutomatic','onSelect','onAnnotations','onTutorial','onHints'];
 const props={replaying:false,conflictCount:3,peers:[{connectionId:'self-connection',user:{id:'self',name:'Self'}},{connectionId:'peer-connection',user:{id:'peer',name:'Researcher'}}],userId:'self',activeStrand:'-',theme:'light',reducedMotion:true,nav:[['explore','icon-explore','Explore'],['analysis','icon-analysis','Analysis']],busy:'Saving'};
 for(const name of callbacks)props[name]=()=>calls.push([name]);
 for(const name of ['onUndo','onActivatePanel','onFollow','onRequestLayout','onChooseTool'])props[name]=value=>calls.push([name,value]);
 const commands={resolve:id=>({id,enabled:true,label:id}),invoke:()=>{}};
 await mountedChrome('WorkspaceMenuDialog',{commands,onClose:()=>{}},async({all,render})=>{
 const tree=all.find(n=>n.type==='div'&&n.props.className==='studio-menubar');assert.ok(tree);assert.equal(tree.type,'div');assert.equal(tree.props.className,'studio-menubar');assert.deepEqual(all.filter(n=>n.type==='summary').map(text),['File','Edit','View','Tools','Annotate','Help']);
 for(const name of callbacks){const matching=all.filter(n=>n.type==='button'&&n.props.onClick===props[name]);assert.equal(matching.length,1,name);matching[0].props.onClick();}
 assert.deepEqual(calls,callbacks.map(name=>[name]));calls.length=0;
 const byText=label=>all.find(n=>n.type==='button'&&text(n).startsWith(label));
 byText('Undo my last').props.onClick();byText('Redo my change').props.onClick();byText('History & replay').props.onClick();
 const peer=byText('Follow Researcher');assert.deepEqual(JSON.parse(peer.props['data-workspace-command-args']),['peer']);assert.equal(peer.props['data-follow-command'],true);peer.props.onClick();assert.ok(!byText('Follow Self'));
 byText('Studio layout').props.onClick();byText('Immersive layout').props.onClick();
 const tool=byText('Analysis');assert.deepEqual(JSON.parse(tool.props['data-workspace-command-args']),['analysis']);tool.props.onClick();
 for(const label of ['Pin between bases','Highlight interval','Anchored text','Locus sketch','View sketch'])byText(label).props.onClick();
 assert.deepEqual(calls,[['onUndo',false],['onUndo',true],['onActivatePanel','history'],['onFollow','peer'],['onRequestLayout','studio'],['onRequestLayout','immersive'],['onActivatePanel','analysis'],...['pin','highlight','text','draw','view-sketch'].map(mode=>['onChooseTool',mode])]);
 assert.equal(all.filter(n=>n.type==='button'&&n.props['data-workspace-command']?.startsWith('annotate.')&&n.props.disabled).length,6);
 assert.ok(text(tree).includes('Dark theme'));assert.ok(text(tree).includes('Allow motion'));assert.ok(text(tree).includes('Recovery & conflicts (3 server conflicts)'));
 assert.match(byText('Export DNA FASTA').props.title,/saved working construct/);
 const replay=await render({replaying:true,busy:''});assert.match(replay.find(n=>n.type==='button'&&text(n).startsWith('Export DNA FASTA')).props.title,/historical snapshot/);
 const actualSource=await readFile(new URL('../src/WorkspaceMenubar.jsx',import.meta.url),'utf8');assert.match(actualSource,/key=\{peer\.connectionId\|\|peer\.user\.id\}/);assert.match(actualSource,/<button key=\{id\}.*menuRoute\('onActivatePanel',id\)/);
 },{components:['WorkspaceMenubar'],useProps:(value,{WorkspaceMenubar})=>({...value,children:React.createElement(WorkspaceMenubar,{...props,replaying:value.replaying??props.replaying,busy:value.busy??props.busy})})});
});

test('production controlled search retains native combobox/results, source disclosure and callback ownership',async()=>{
 const result={name:'Gene',chrom:'chr11',start:4,end:9,description:'Evidence',source:'UCSC',track:'refSeq'},calls=[],submit=()=>{},key=()=>{},start=()=>{},end=()=>{},blur=()=>{},change=()=>{};
 const props={value:'Gene',matches:[result],suggestionIndex:0,searching:false,onSubmit:submit,onKeyDown:key,onCompositionStart:start,onCompositionEnd:end,onBlur:blur,onChange:change,onNavigate:value=>calls.push(value),decode:value=>String(value||'')};
 await mountedChrome('GenomeSearch',props,({all,env})=>{const tree=all.find(n=>n.type==='form'),input=all.find(n=>n.type==='input');
 assert.equal(tree.type,'form');assert.equal(tree.props.className,'search-form');assert.equal(tree.props.onSubmit,submit);
 assert.equal(input.props.value,'Gene');assert.equal(input.props.role,'combobox');assert.equal(input.props['aria-controls'],'genome-suggestions');assert.equal(input.props['aria-activedescendant'],'genome-suggestion-0');assert.equal(input.props['aria-expanded'],true);
 for(const [name,fn] of [['onKeyDown',key],['onCompositionStart',start],['onCompositionEnd',end],['onBlur',blur],['onChange',change]])assert.equal(input.props[name],fn);
 const option=all.find(n=>n.props?.role==='option'),actualList=env.output.props.children.flat(Infinity).find(node=>node?.props?.role==='listbox');assert.equal(actualList.props.children[0].key,'0');assert.equal(option.props.type,'button');assert.equal(option.props.id,input.props['aria-activedescendant']);assert.equal(option.props['aria-selected'],true);option.props.onClick();assert.deepEqual(calls,[result]);
 assert.ok(text(option).includes('Source: UCSC · refSeq'));assert.equal(all.find(n=>n.props?.role==='listbox').props.id,input.props['aria-controls']);
 });
 await mountedChrome('GenomeSearch',{...props,matches:[],suggestionIndex:-1,searching:true},({all:empty})=>{assert.ok(!empty.some(n=>n.props?.role==='listbox'));assert.equal(empty.find(n=>n.type==='input').props['aria-activedescendant'],undefined);assert.equal(empty.find(n=>n.props?.['aria-label']==='Search').props.disabled,true);});
});

test('production layout switch and account actions preserve selection, focus prevention and peer caps',()=>{
 const requested=[],tree=Layouts({layout:'immersive',pendingLayout:'studio',layoutError:'Storage denied',onRequestLayout:name=>requested.push(name)}),all=nodes(tree),buttons=all.filter(n=>n.type==='button');
 assert.equal(tree.type,Symbol.for('react.fragment'));assert.deepEqual(buttons.map(n=>n.key),['studio','immersive']);assert.deepEqual(buttons.map(n=>n.props['aria-pressed']),[false,true]);
 let prevented=0;buttons[0].props.onMouseDown({preventDefault(){prevented++;}});assert.equal(prevented,1);buttons.forEach(n=>n.props.onClick());assert.deepEqual(requested,['studio','immersive']);assert.ok(all.some(n=>n.props?.role==='status'));assert.ok(all.some(n=>n.props?.role==='alert'));
 const user={id:'u',name:'User',color:'#123456'},peers=[{user},{user:{id:'a',name:'Alpha',color:'#111111'}},{user:{id:'a',name:'Alpha duplicate',color:'#111111'}},...['b','c','d'].map(id=>({user:{id,name:id.toUpperCase(),color:'#222222'}}))],share=()=>{},account=()=>{};
 const actions=Actions({user,peers,onShare:share,onAccount:account}),children=actions.props.children;
 assert.equal(actions.type,'div');assert.equal(actions.props.className,'header-actions');assert.deepEqual(children[0].props.children.map(n=>n.key),['u','a','b','c']);assert.equal(children[1].props.onClick,share);assert.equal(children[2].props.onClick,account);assert.equal(children[2].props['aria-label'],'Account');
});

test('App search keyboard/composition guards retain synchronous ref and epoch behavior',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),start=app.indexOf('<GenomeSearch '),handlerStart=app.indexOf('onKeyDown={event=>{',start)+'onKeyDown={event=>{'.length,end=app.indexOf('          }}',handlerStart),body=app.slice(handlerStart,end);
 assert.ok(start>=0&&end>handlerStart);
 const run=(event,composing=false)=>{const calls=[],outcomes=[],searchComposition={current:composing},searchEpoch={current:7};let index=0;Function('event','searchComposition','searchEpoch','matches','setMatches','setSearching','setSuggestionIndex','setSearchOutcome',body)(event,searchComposition,searchEpoch,[{},{}],value=>calls.push(['matches',value]),value=>calls.push(['searching',value]),value=>{index=typeof value==='function'?value(index):value;calls.push(['index',index]);},value=>outcomes.push(value));return {calls,outcomes,epoch:searchEpoch.current};};
 const event=key=>({key,nativeEvent:{isComposing:false,keyCode:0},stopPropagation(){this.stopped=true;},preventDefault(){this.prevented=true;}});
 const ime=event('ArrowDown');assert.deepEqual(run(ime,true).calls,[]);assert.equal(ime.stopped,true);assert.equal(ime.prevented,undefined);
 for(const key of ['ArrowDown','ArrowUp']){const e=event(key);assert.deepEqual(run(e).calls,[['index',1]]);assert.equal(e.prevented,true);}
 const escape=event('Escape'),result=run(escape);assert.equal(result.epoch,8);assert.deepEqual(result.calls,[['matches',[]],['searching',false],['index',-1]]);assert.equal(escape.stopped,true);
 assert.deepEqual(result.outcomes,[null],'Escape clears only the current search outcome as well');
 assert.match(app,/onCompositionStart=\{\(\)=>\{searchComposition\.current=true;setSearchComposing\(true\);\}\}/);assert.match(app,/onCompositionEnd=\{event=>\{searchComposition\.current=false;setSearchComposing\(false\);setSearch\(event\.currentTarget\.value\);\}\}/);
 const ast=require('@babel/parser').parse(app,{sourceType:'module',plugins:['jsx']});let callbacks;
 function visit(node){if(!node||typeof node!=='object')return;if(node.type==='VariableDeclarator'&&node.id?.name==='menuCallbacks')callbacks=node.init;for(const value of Object.values(node))if(value&&typeof value==='object')Array.isArray(value)?value.forEach(visit):visit(value);}visit(ast);
 const property=name=>{const node=callbacks.properties.find(item=>item.key.name===name);assert.ok(node,name);return node.value;},advanced=property('onAdvancedEditor'),calls=[];
 Function('activatePanel','setAdvancedEditing',`return (${app.slice(advanced.start,advanced.end)});`)(value=>calls.push(['panel',value]),value=>calls.push(['advanced',value]))();
 assert.deepEqual(calls,[['panel','edit'],['advanced',true]]);assert.equal(property('onCopy').type,'Identifier');assert.equal(property('onCopy').name,'copyDocument');
 assert.match(app,/onAccount=\{\(\)=>\{setModal\("auth"\);setAuthMode\(user\.guest\?"register":"login"\);\}\}/);
});
