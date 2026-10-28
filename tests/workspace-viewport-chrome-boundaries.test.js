import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
async function productionTree(name,props){return mountedChrome(name,props,({all,env})=>{
 const native=all.map(node=>({...node,props:{...node.props,children:chromeText(node)}})),root=native.find(node=>node.props.className===(name==='WorkspaceViewFooter'?'view-footer':'viewer-toolbar'));
 root.props.children=native.filter(node=>node!==root);
 return name==='WorkspaceViewFooter'?root:{...env.output,actualOutput:env.output,props:{...env.output.props,children:native}};
});}
const Footer=props=>productionTree('WorkspaceViewFooter',props),Toolbar=props=>productionTree('WorkspaceViewportToolbar',props);

test('unknown reference size disables only chromosome framing and retained handler is inert; known/custom extents still work',async()=>{
 for(const size of [null,undefined,0,NaN]){const calls=[],buttons=nodes(await Footer({chromosomeSpan:size,sceneLevel:'sequence',span:72,onDetail:(...args)=>calls.push(args)})).filter(node=>node.type==='button');const chromosome=buttons.find(node=>text(node)==='Chromosome'),genome=buttons.find(node=>text(node)==='Genome');assert.equal(chromosome.props.disabled,true);chromosome.props.onClick();assert.deepEqual(calls,[]);assert.equal(genome.props.disabled,false);genome.props.onClick();assert.deepEqual(calls,[['Genome',300000000]]);}
 for(const size of [248956422,120]){const calls=[],chromosome=nodes(await Footer({chromosomeSpan:size,sceneLevel:'sequence',span:72,onDetail:(...args)=>calls.push(args)})).find(node=>node.type==='button'&&text(node)==='Chromosome');assert.equal(chromosome.props.disabled,false);chromosome.props.onClick();assert.deepEqual(calls,[['Chromosome',size]]);}
});
function nodes(node){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
function text(node){if(node==null||typeof node==='boolean')return '';if(typeof node!=='object')return String(node);return [node.props?.children].flat(Infinity).map(text).join('');}

test('production viewport toolbar preserves canonical shelf, sibling DOM and independent recovery/navigation gates',async()=>{
 const names=['onMode','onDock','onLayers','onProperties','onHistory','onFrame','onToggleTracks','onPanLeft','onPanRight','onResetHeadOn'],callbacks=Object.fromEntries(names.map(name=>[name,()=>{}])),zooms=[],props={pinToolDragOwner:{},shelfOrder:['select','orbit'],shelfDensity:'compact',busy:true,mode:'select',dockOpen:true,propertiesOpen:false,tracksVisible:true,graphicsLost:true,navigationDisabled:false,spanLabel:'72 bp',onZoom:value=>zooms.push(value),...callbacks},tree=await Toolbar(props),all=nodes(tree);
 const actual=tree.actualOutput;assert.equal(actual.type,Symbol.for('react.fragment'));assert.equal(actual.props.children.length,2,'actual production root retains exactly two siblings');const [shelf,toolbar]=actual.props.children;assert.equal(shelf.type.name,'StudioToolShelf');assert.equal(toolbar.props.tag,'div');assert.equal(toolbar.props.className,'viewer-toolbar');assert.deepEqual(shelf.props,{pinToolDragOwner:props.pinToolDragOwner,order:props.shelfOrder,density:'compact',busy:true,mode:'select',onMode:callbacks.onMode,onDock:callbacks.onDock,dockOpen:true,onLayers:callbacks.onLayers,onProperties:callbacks.onProperties,propertiesOpen:false,onHistory:callbacks.onHistory,onFrame:callbacks.onFrame});
 assert.equal(shelf.props.pinToolDragOwner,props.pinToolDragOwner);
 const tracks=all.find(n=>n.type==='button'&&text(n)==='2D tracks');assert.equal(tracks.props['aria-pressed'],true);assert.equal(tracks.props.disabled,true);assert.equal(tracks.props.onClick,callbacks.onToggleTracks);assert.equal(tracks.props.title,'Tracks remain available during graphics recovery.');assert.ok(text(tree).includes('Selecting DNA · base snap'));assert.ok(text(tree).includes('72 bp'));
 for(const [label,callback] of [['Pan left','onPanLeft'],['Pan right','onPanRight'],['Reset to head-on view','onResetHeadOn']])assert.equal(all.find(n=>n.props?.['aria-label']===label).props.onClick,callbacks[callback]);
 for(const label of ['Zoom out','Zoom in'])all.find(n=>n.props?.['aria-label']===label).props.onClick();assert.deepEqual(zooms,[2,.5]);
 const replay=nodes(await Toolbar({...props,navigationDisabled:true,graphicsLost:false,tracksVisible:false,mode:'draw'}));for(const label of ['Pan left','Pan right','Zoom out','Zoom in'])assert.equal(replay.find(n=>n.props?.['aria-label']===label).props.disabled,true);assert.equal(replay.find(n=>n.props?.['aria-label']==='Reset to head-on view').props.disabled,undefined);assert.equal(replay.find(n=>n.type==='button'&&text(n)==='2D tracks').props.disabled,false);assert.ok(text(await Toolbar({...props,mode:'draw'})).includes('Free-form annotation'));
});

test('production view footer preserves detail targets, active states, keys and rotation callback',async()=>{
 const calls=[],rotation=()=>{},props={chromosomeSpan:8000,sceneLevel:'sequence',geneView:false,span:72,rotation:.3,onDetail:(...args)=>calls.push(args),onRotationChange:rotation},tree=await Footer(props),all=nodes(tree),buttons=all.filter(n=>n.type==='button');assert.equal(tree.type,'div');assert.equal(tree.props.className,'view-footer');assert.deepEqual(buttons.map(text),['Bases','Helix','Sequence overview','Gene','Chromosome','Genome']);assert.deepEqual(buttons.map(n=>n.props['data-settings-control']),['bases','helix','sequence','gene','chromosome','genome'].map(id=>'settings.navigation.scale.'+id));assert.match(await readFile(new URL('../src/WorkspaceViewFooter.jsx',import.meta.url),'utf8'),/<SettingsControl key=\{label\}/);buttons.forEach(n=>n.props.onClick());assert.deepEqual(calls,[['Bases',72],['Helix',450],['Sequence overview',100000],['Gene',20000],['Chromosome',8000],['Genome',300000000]]);assert.deepEqual(buttons.filter(n=>n.props.className==='active').map(text),['Bases']);
 const input=all.find(n=>n.type==='input');const {ref,'data-settings-control':destination,children,...rotationProps}=input.props;assert.equal(destination,'settings.navigation.rotation');assert.deepEqual(rotationProps,{'aria-label':'Rotate DNA',type:'range',min:'-3.14',max:'3.14',step:'.01',value:.3,onChange:rotation});assert.equal((0-Number(rotationProps.min))/Number(rotationProps.step),314,'reviewed native step aligns exact zero');
 for(const [extra,expected] of [[{span:180},null],[{span:181},null],[{span:450},'Helix'],[{span:500},null],[{span:3000},null],[{span:3001},null],[{span:100000},'Sequence overview'],[{geneView:true},'Gene'],[{geneView:true,span:100000},'Gene'],[{sceneLevel:'chromosome',span:100000},'Chromosome'],[{sceneLevel:'genome',span:100000},'Genome']]){const active=nodes(await Footer({...props,...extra})).filter(n=>n.type==='button'&&n.props.className==='active');assert.deepEqual(active.map(text),expected===null?[]:[expected]);}
});

test('App viewport command callbacks retain original camera math, framing and source-independent tracks action',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
 function expression(component,name){const scope=app.indexOf('<'+component+' '),token=name+'={',position=app.indexOf(token,scope);assert.ok(scope>=0&&position>scope);let depth=1,quote=null,index=position+token.length;for(;index<app.length;index++){const char=app[index];if(quote){if(char==='\\'){index++;continue;}if(char===quote)quote=null;continue;}if(['"',"'",'`'].includes(char)){quote=char;continue;}if(char==='{')depth++;if(char==='}'&&!--depth)break;}return app.slice(position+token.length,index);}
 const updates=[],updateView=value=>updates.push(value),view={center:100,span:20};for(const name of ['onPanLeft','onPanRight'])Function('updateView','view','return ('+expression('WorkspaceViewportToolbar',name)+');')(updateView,view)();assert.deepEqual(updates,[{center:94},{center:106}]);updates.length=0;
 let genes=0;const detail=Function('frameGene','updateView','sceneLevel','state','return ('+expression('WorkspaceViewFooter','onDetail')+');')(()=>{genes++;},updateView,'genome',{start:1000,sequence:'ACGT'});detail('Gene',20000);assert.equal(genes,1);detail('Bases',72);detail('Sequence overview',100000);detail('Chromosome',8000);detail('Genome',300000000);assert.deepEqual(updates,[{span:72,geneView:false,center:1002,sceneLevel:'sequence'},{span:100000,geneView:false,center:1002,sceneLevel:'sequence'},{span:8000,geneView:false,center:4000,sceneLevel:'chromosome'},{span:300000000,geneView:false,sceneLevel:'genome'}]);
 assert.match(app,/onToggleTracks=\{\(\)=>handoffSceneControl\(toggleTracks\)\} navigationDisabled=\{historyIndex!==null\}/);assert.match(app,/onDock=\{\(\) => handoffSceneControl\(\(\)=>setDockOpen\(open => !open\)\)\} dockOpen=\{editorDockOpen\}/);assert.match(app,/ref=\{sceneElement\}/);assert.match(await readFile(new URL('../src/WorkspaceSequenceSurfaces.jsx',import.meta.url),'utf8'),/className="studio-bottom-dock" hidden=\{!dockOpen\}/);
});

test('sequence overview retains the shared wrapping LOD layout rather than adding a fixed-width strip',async()=>{
 const css=await readFile(new URL('../src/styles.css',import.meta.url),'utf8');assert.match(css,/\.viewer-tools, \.lod-switch \{ flex-wrap: wrap; \}/);
});

test('custom chromosome spans matching Bases or Helix targets never activate a second LOD button',async()=>{
 for(const chromosomeSpan of [72,450,500])for(const [sceneLevel,geneView,span,expected] of [['sequence',false,72,'Bases'],['sequence',false,180,null],['sequence',false,181,null],['sequence',false,450,'Helix'],['sequence',false,500,null],['sequence',false,3000,null],['sequence',false,3001,null],['sequence',false,100000,'Sequence overview'],['sequence',true,20000,'Gene'],['chromosome',false,chromosomeSpan,'Chromosome'],['genome',false,300000000,'Genome']]){
  const active=nodes(await Footer({chromosomeSpan,sceneLevel,geneView,span,rotation:0,onDetail(){},onRotationChange(){}})).filter(node=>node.type==='button'&&node.props.className==='active');assert.deepEqual(active.map(text),expected===null?[]:[expected]);
 }
});
