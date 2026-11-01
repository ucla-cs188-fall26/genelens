import {createWheelGestureSession} from '../shared/navigation-wheel.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {transform} from 'esbuild';
import {geneColor} from '../src/scene-gene-color.js';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
import {initialState,applyAction} from '../shared/model.js';
import {createEvidenceRecordCommands} from '../src/workspace-evidence-record-commands.js';
import {savedAnnotationCard} from '../src/saved-annotation-card.js';
const require=createRequire(import.meta.url),THREE=require('three');extend(THREE);
const sharedContext=await actualJsxCompiler()(new URL('../src/ScenePresentationContext.jsx',import.meta.url));
const broadMotifs=await actualJsxCompiler({aliases:new Map([[new URL('../src/ScenePresentationContext.jsx',import.meta.url).href,sharedContext]])})(new URL('../src/BroadAutomaticMotifs.jsx',import.meta.url));
const source=await readFile(new URL('../src/SceneChromosomeRenderers.jsx',import.meta.url),'utf8');
const isolated=source.replace("import BroadAutomaticMotifs from './BroadAutomaticMotifs.jsx';",`import BroadAutomaticMotifs from ${JSON.stringify(broadMotifs)};`).replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`).replace("from '@react-three/fiber'",`from ${JSON.stringify(pathToFileURL(require.resolve('@react-three/fiber')).href)}`).replace("import * as THREE from 'three';",`import THREE from ${JSON.stringify(pathToFileURL(require.resolve('three')).href)};`).replace("import {Html,SceneViewInformation} from './ScenePresentationContext.jsx';",`const Html="test-html";import {SceneViewInformation} from ${JSON.stringify(sharedContext)};`).replace("import Line from './StableLine.jsx';",'const Line="test-line";').replace("import AtlasGeneBands from './AtlasGeneBands.jsx';",'const AtlasGeneBands="test-atlas-bands";').replace("import {useAtlasGenes} from './use-atlas-genes.js';",'const useAtlasGenes=()=>({});').replace(/from '(\.\.?\/[^']+)'/g,(_,path)=>`from ${JSON.stringify(new URL('../src/'+path,import.meta.url).href)}`);
// Actual presenter hooks execute inside React; captured child JSX remains a controlled output boundary.
const presenterSource=isolated;
const {code}=await transform(presenterSource,{loader:'jsx',format:'esm'}),{Chromosomes,ChromosomeOverview,ChromosomeGeneBands}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const captures=new WeakMap();
async function present(t,Component,props){
 let context=captures.get(t);if(!context){context={prior:globalThis.IS_REACT_ACT_ENVIRONMENT,roots:[]};captures.set(t,context);globalThis.IS_REACT_ACT_ENVIRONMENT=true;t.after(async()=>{try{for(const root of [...context.roots].reverse())await act(async()=>root.unmount());}finally{if(context.prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=context.prior;}});}
 let tree;function Capture(){tree=Component(props);return null;}
 const canvas={width:20,height:20},root=createRoot(canvas);context.roots.push(root);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Capture)));return tree;
}
function nodes(node){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
const state=()=>({genome:'hg38',chrom:'chr2',start:100,sequence:'ACGT',annotations:[]});

test('live broad project marks resolve the canonical whole annotation after indels and across split reference fragments',async(t)=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),body=app.slice(app.indexOf('  async function focusSceneRecord('),app.indexOf('  function showInspectedProject('));
 let current=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'hg38',chrom:'chr2',start:100,sequence:'A'.repeat(30),source:'SIMULATED'}});
 current=applyAction(current,{id:'highlight',type:'annotation',payload:{kind:'highlight',start:5,end:15,strand:'-',label:'Whole original target'}});
 current=applyAction(current,{id:'before',type:'edit',payload:{start:2,end:2,sequence:'AAA'}});
 for(const split of [false,true]){
  if(split)current=applyAction(current,{id:'inside',type:'edit',payload:{start:11,end:11,sequence:'TT'}});
  const work={id:'w',state:current,revision:0,events:[]},workRef={current:work},frames=[],errors=[],inspected=[],options=[],readSceneCardContext=()=>({workspaceId:'w',documentState:current});
  const commands=createEvidenceRecordCommands({work,user:{id:'u'},historyIndex:null,documentState:current,displayState:current,workingStrand:'-',workRef,statusIdentity:{current:{userId:'u'}},loadGeneration:{current:0},readCommittedHistory:()=>null,readSceneCardContext,isCurrentInteraction:()=>true,selectFeature:record=>{inspected.push(record);return true;},sceneSelectFeature:record=>{inspected.push(record);return true;},frameWorkingDNA:(...args)=>frames.push(args),updateView:()=>assert.fail('Project annotation must not frame reference coordinates'),navigate:()=>assert.fail('Project annotation must not navigate reference source'),fail:message=>errors.push(message)});
  const env={readSceneCardContext,savedAnnotationCard,workRef,committedDraftAcceptance:{current:{historyIndex:null}},inspectionDocument:current,fail:message=>errors.push(message),evidenceRecordCommands:commands},names=Object.keys(env),focus=Function(...names,body+';return focusSceneRecord;')(...names.map(name=>env[name]));
  const tree=await present(t,ChromosomeOverview,{state:current,chromosomes:[{name:'chr2',size:1000}],workspaceId:'w',view:{center:110},onSelect:(record,opts)=>commands.select(record,opts),onFocusRecord:(record,opts)=>{options.push(opts);return focus(record,opts);}}),mark=nodes(tree).find(node=>typeof node.type==='function'&&node.type.name==='ReferenceHighlightMarks'),meshes=nodes(mark.type(mark.props)).filter(node=>node.type==='mesh');
  assert.equal(meshes.length,split?2:1,'Actual stable-source projection supplies the expected fragment count');
  const before=structuredClone(current),annotation=current.annotations[0];assert.equal(annotation.anchor.domain,'project');assert.equal(annotation.anchor.strand,'-');assert.equal(annotation.anchor.assembly,'hg38');assert.equal(annotation.anchor.contig,'chr2');
  const projectedIntervals=[];
  for(const mesh of meshes){
   const previous=frames.length;mesh.props.onClick({ctrlKey:false,point:new THREE.Vector3(),stopPropagation(){}});assert.equal(frames.length,previous);assert.equal(inspected.at(-1).inspectionTarget.annotationId,annotation.id);
   projectedIntervals.push([inspected.at(-1).start,inspected.at(-1).end]);
   await mesh.props.onClick({ctrlKey:true,stopPropagation(){}});
   assert.deepEqual(options.at(-1),{resolveSaved:true});assert.equal(frames.length,previous+1);
   const [patch,frameOptions]=frames.at(-1);assert.equal(patch.center,current.start+(annotation.start+annotation.end)/2);assert.equal(patch.span,Math.max(24,(annotation.end-annotation.start)*1.2));assert.equal(patch.strand,'-');assert.equal(patch.geneView,false);assert.deepEqual(frameOptions,{restoreTarget:false});
  }
  assert.deepEqual(projectedIntervals,split?[[105,108],[108,115]]:[[105,115]],'Actual stable reference fragments remain immutable after both insertions');
  assert.ok(projectedIntervals.some(([start,end])=>start!==current.start+annotation.start||end!==current.start+annotation.end),'At least one projected fragment disagrees with the whole working target; an individual endpoint may coincide');
  assert.deepEqual(errors,[]);assert.deepEqual(current,before,'Framing never rewrites the source, anchor or annotation fragments');
 }
});

test('atlas label owns bounded column presentation and ordinary inspect exposes full size and current gene status',async(t)=>{
 const selected=[],opened=[],current=state(),tree=await present(t,Chromosomes,{state:current,chromosomes:[{name:'chr2',size:243199373}],workingGeneOverview:{genes:[{name:'observed'}],truncated:true},onHover(){},onSelect:record=>selected.push(record),onChromosome:record=>opened.push(record)}),button=nodes(tree).find(node=>node.type==='button'&&node.props['aria-label']==='Select chr2');
 assert.equal(button.props.className,'atlas-chromosome-label');assert.equal(nodes(button).some(node=>node.type==='br'),false);
 assert.equal(button.props['aria-description'],'243,199,373 base pairs · Partial · 1 gene regions');
 assert.equal(nodes(button).find(node=>node.props.className==='atlas-chromosome-status').props.children,'Partial · 1 gene regions');
 button.props.onClick({stopPropagation(){},ctrlKey:false});assert.equal(opened.length,0);assert.match(selected[0].description,/243,199,373 base pairs · Partial · 1 gene regions/);assert.equal(selected[0].chrom,'chr2');
 button.props.onClick({stopPropagation(){},ctrlKey:true});assert.equal(opened[0].name,'chr2');
 const css=await readFile(new URL('../src/v4.css',import.meta.url),'utf8');assert.match(css,/button\.atlas-chromosome-label\s*\{[^}]*flex-direction:column[^}]*width:clamp\(/);assert.match(css,/@media\(max-width:600px\)\s*\{\s*\.atlas-chromosome-label[^}]*display:none/);
 const custom={genome:'custom',chrom:'local',start:1000,sequence:'ACGT',annotations:[]},picked=[],customTree=await present(t,Chromosomes,{state:custom,chromosomes:[],onHover(){},onSelect:record=>picked.push(record)}),customButton=nodes(customTree).find(node=>node.type==='button'&&node.props['aria-label']==='Select local');customButton.props.onClick({stopPropagation(){},ctrlKey:false});assert.match(picked[0].description,/Working construct · local project extent, not a reference chromosome/);assert.match(picked[0].description,/4 base pairs/);assert.deepEqual([picked[0].start,picked[0].end],[1000,1004]);
});

test('passive highlight descriptors require actual matching assembly metadata and never synthesize reference extent',async (t)=>{
 const current=state(),props={state:current,chromosomes:[{name:'chr2',size:2000}],workspaceId:'w',interactionMode:'highlight',view:{center:102},highlightChromosomeAssembly:'hg19'},tree=await present(t,ChromosomeOverview,props);assert.equal(nodes(tree).some(n=>n.type==='mesh'),false);assert.ok(nodes(tree).some(n=>n.type==='span'&&String(n.props.children).includes('Chromosome metadata unavailable')));
 const known=nodes(await present(t,ChromosomeOverview,{...props,highlightChromosomeAssembly:'hg38'})).find(n=>typeof n.type==='function'&&n.type.name==='ReferenceHighlightSurface'),descriptor=nodes(known.type(known.props)).find(n=>n.type==='mesh').props.userData.highlightSurface;assert.equal(descriptor.context.genome,'hg38');assert.equal(descriptor.size,2000);
 assert.equal(nodes(known.type({...known.props,metadataAssembly:'hg19'})).find(n=>n.type==='mesh').props.userData.highlightSurface,null,'Passive validator remains fail-closed independently of rod availability');
 assert.equal(nodes(await present(t,ChromosomeOverview,{...props,chromosomes:[],highlightChromosomeAssembly:'hg38'})).some(n=>typeof n.type==='function'&&n.type.name==='ReferenceHighlightSurface'),false);
});

test('stale assembly sizes render neither atlas rods nor horizontal clickable fallback extent',async (t)=>{
 const props={state:state(),chromosomes:[{name:'chr2',size:2000}],highlightChromosomeAssembly:'hg19',view:{center:102},onHover(){}};
 for(const tree of [await present(t,Chromosomes,props),await present(t,ChromosomeOverview,props)]){assert.equal(nodes(tree).filter(node=>node.type==='mesh'||node.type==='instancedMesh').length,0);assert.equal(nodes(tree).some(node=>node.props?.onWheel||node.props?.onClick),false);}
 const current=await present(t,Chromosomes,{...props,highlightChromosomeAssembly:'hg38'});assert.equal(nodes(current).some(node=>node.props?.onWheel),true);
});

test('production atlas keeps sorted primary keys, ordinary inspection, ctrl opening and hovered wheel ownership',async (t)=>{
 const wheelOwner={},wheelSession=createWheelGestureSession(),wheelNavigation={classify:event=>wheelSession.classify(event,{profile:'mouse',direction:'system'},{owner:wheelOwner,width:1000,height:800})};const selected=[],opened=[],hovered=[],chromosomes=[{name:'chr10',size:1000},{name:'chr2',size:2000},{name:'chr1_alt',size:500}],props={wheelNavigation,chromosomes,state:state(),onSelect:(...args)=>selected.push(args),onChromosome:record=>opened.push(record),onHover:record=>hovered.push(record)},tree=await present(t,Chromosomes,props),groups=nodes(tree).filter(n=>n.type==='group'&&n.props.onWheel);assert.deepEqual(groups.map(n=>n.key),['chr2','chr10']);const group=groups[1],event={ctrlKey:false,point:new THREE.Vector3(1,2,3),stopPropagation(){}};group.props.onClick(event);assert.equal(opened.length,0);assert.equal(selected[0][0].chrom,'chr10');assert.equal(selected[0][0].genome,'hg38');assert.deepEqual(selected[0][1],{world:[1,2,3]});group.props.onClick({...event,ctrlKey:true});assert.equal(opened[0],chromosomes[0]);const native={deltaY:-1};group.props.onWheel({nativeEvent:native});group.props.onWheel({nativeEvent:native});assert.equal(opened.length,2);assert.equal(native.biolensChromosomeZoom,true);assert.equal(hovered.at(-1),null);const target=nodes(group).find(n=>n.props?.userData?.pinchChromosome);assert.equal(target.props.userData.pinchChromosome.name,'chr10');assert.equal(target.props.userData.pinchChromosome.size,1000);
});

test('production chromosome overview keeps source matching, marker size and saved annotation focus ownership',async (t)=>{
 const current=state(),selected=[],focused=[],annotation={id:'a',color:'#123456',anchor:{domain:'reference',assembly:'hg38',contig:'chr2',start:50,end:60}};current.annotations=[annotation];const props={chromosomes:[{name:'chr2',size:1000}],state:current,view:{center:500},workspaceId:'workspace',onHover(){},onSelect:(...args)=>selected.push(args),onFocusRecord:record=>focused.push(record),chromosomeOverview:{genome:'hg19',chrom:'chr2',genes:[{name:'wrong',start:10,end:20}]}};const tree=await present(t,ChromosomeOverview,props),all=nodes(tree);assert.equal(all.filter(n=>n.type===ChromosomeGeneBands).length,0);const mark=all.find(n=>typeof n.type==='function'&&n.type.name==='ReferenceHighlightMarks'),marks=mark.type(mark.props),mesh=nodes(marks).find(n=>n.type==='mesh');mesh.props.onClick({ctrlKey:false,point:new THREE.Vector3(1,2,3),stopPropagation(){}});assert.deepEqual(selected[0][0].inspectionTarget,{type:'saved-annotation',workspaceId:'workspace',annotationId:'a'});assert.equal(selected[0][0].start,50);assert.equal(focused.length,0);mesh.props.onClick({ctrlKey:true,stopPropagation(){}});assert.equal(focused[0].id,'a');const matching=await present(t,ChromosomeOverview,{...props,chromosomeOverview:{genome:'hg38',chrom:'chr2',genes:[{name:'right',start:10,end:20}]}});assert.equal(nodes(matching).filter(n=>n.type===ChromosomeGeneBands).length,1);const marker=all.find(n=>n.type==='boxGeometry'&&n.props.args[1]===1.4);assert.deepEqual(marker.props.args,[.12,1.4,.16]);
});

test('production custom atlas uses actual construct contig/length and renders project highlight mark at local offsets',async (t)=>{
 const current={genome:'custom',chrom:'FASTA|actual_contig',start:100,sequence:'A'.repeat(20),annotations:[{id:'project-h',kind:'highlight',start:2,end:8,label:'Working highlight'}]},selected=[],tree=await present(t,Chromosomes,{chromosomes:[{name:'sequence',size:99999}],state:current,workspaceId:'w',interactionMode:'highlight',onHover(){},onSelect:record=>selected.push(record)}),all=nodes(tree),group=all.find(n=>n.type==='group'&&n.props.onWheel);
 assert.equal(group.key,current.chrom);const surface=all.find(n=>typeof n.type==='function'&&n.type.name==='ReferenceHighlightSurface');assert.equal(surface.props.chrom,current.chrom);assert.equal(surface.props.size,20);assert.equal(surface.props.workspaceId,'w');assert.equal(surface.props.state,current);
 const mark=all.find(n=>typeof n.type==='function'&&n.type.name==='ReferenceHighlightMarks'),mesh=nodes(mark.type(mark.props)).find(n=>n.type==='mesh');assert.ok(mesh);mesh.props.onClick({ctrlKey:false,point:new THREE.Vector3(),stopPropagation(){}});assert.deepEqual([selected[0].start,selected[0].end],[102,108]);assert.deepEqual(selected[0].inspectionTarget,{type:'saved-annotation',workspaceId:'w',annotationId:'project-h'});
});

test('production custom overview ignores reference-size metadata and protects empty construct from invalid geometry',async (t)=>{
 const current={genome:'custom',chrom:'local',start:100,sequence:'A'.repeat(20),annotations:[]},tree=await present(t,ChromosomeOverview,{chromosomes:[{name:'local',size:99999}],state:current,workspaceId:'w',view:{center:110},interactionMode:'highlight'}),all=nodes(tree),surface=all.find(n=>typeof n.type==='function'&&n.type.name==='ReferenceHighlightSurface');assert.equal(surface.props.size,20);assert.equal(surface.props.chrom,'local');assert.equal(all.some(n=>n.type==='boxGeometry'&&n.props.args[1]===1.4),false);assert.ok(all.some(n=>n.type==='test-line'&&n.props.color==='#f3b776'&&n.props.points.every(point=>point[1]<-.7)));
 const empty=nodes(await present(t,ChromosomeOverview,{chromosomes:[],state:{...current,sequence:''},view:{center:100}}));assert.equal(empty.some(n=>n.type==='capsuleGeometry'),false);assert.equal(empty.some(n=>typeof n.type==='function'&&n.type.name==='ReferenceHighlightSurface'),false);
});

test('custom atlas hover and ordinary inspect use actual project origin and label it as working construct',async (t)=>{
 const current={genome:'custom',chrom:'FASTA|local',start:100,sequence:'A'.repeat(20),annotations:[]},hovered=[],selected=[],opened=[],tree=await present(t,Chromosomes,{chromosomes:[{name:'sequence',size:9000}],state:current,onHover:record=>hovered.push(record),onSelect:record=>selected.push(record),onChromosome:record=>opened.push(record)}),group=nodes(tree).find(n=>n.type==='group'&&n.props.onWheel),event={ctrlKey:false,stopPropagation(){}};
 group.props.onPointerOver(event);assert.deepEqual([hovered[0].start,hovered[0].end],[100,120]);assert.match(hovered[0].description,/Working construct/);group.props.onClick(event);assert.deepEqual([selected[0].start,selected[0].end],[100,120]);assert.match(selected[0].description,/not a reference/);assert.equal(opened.length,0);group.props.onClick({...event,ctrlKey:true});assert.equal(opened[0].name,current.chrom);assert.equal(opened[0].size,20);
 const overview=await present(t,ChromosomeOverview,{chromosomes:[{name:'sequence',size:9000}],state:current,view:{center:110},onHover:record=>hovered.push(record)}),rod=nodes(overview).find(n=>n.type==='mesh'&&n.props.onPointerOver);rod.props.onPointerOver();assert.deepEqual([hovered.at(-1).start,hovered.at(-1).end],[100,120]);assert.match(hovered.at(-1).description,/Working construct/);assert.match(hovered.at(-1).description,/not a reference/);
});

test('overview ruler agrees with absolute custom picks and right endpoint selects final base for custom and reference',async (t)=>{
 const text=node=>Array.isArray(node)?node.map(text).join(''):node&&typeof node==='object'?text(node.props?.children):node==null?'':String(node);
 for(const project of [true,false]){const selected=[],current={genome:project?'custom':'hg38',chrom:'local',start:1000,sequence:'A'.repeat(200),annotations:[]},tree=await present(t,ChromosomeOverview,{chromosomes:[{name:'local',size:200}],state:current,view:{center:1100},onHover(){},onSelect:record=>selected.push(record)}),all=nodes(tree),rod=all.find(n=>n.type==='mesh'&&n.props.onClick),label=x=>all.find(n=>n.type==='test-html'&&n.props.position?.[0]===x&&n.props.position?.[1]===-1.6);
 assert.equal(text(label(-11)),project?'1,000':'0');assert.equal(text(label(11)),project?'1,200 bp · working coordinates':'200 bp');if(project)assert.ok(all.some(n=>n.type==='test-html'&&text(n)==='1,020 bp'));
 rod.props.onClick({ctrlKey:false,point:new THREE.Vector3(),object:{worldToLocal:()=>new THREE.Vector3(0,11,0)},stopPropagation(){}});assert.deepEqual([selected[0].start,selected[0].end],project?[1199,1200]:[199,200]);}
});

test('custom same-name same-position labels retain distinct track keys and actual absolute gene selection',async (t)=>{
 const feature={id:'same-id',name:'Same',start:102,end:108,strand:'-'},current={genome:'custom',chrom:'local',start:100,sequence:'A'.repeat(20),annotations:[],tracks:[{id:'first',kind:'genes',features:[feature]},{id:'second',kind:'genes',features:[feature]}]},selected=[],tree=await present(t,ChromosomeOverview,{state:current,chromosomes:[],view:{center:110},onSelect:record=>selected.push(record)}),labels=nodes(tree).filter(n=>n.type==='group'&&n.props.position&&nodes(n).some(item=>item.type==='button'&&item.props.children==='Same'));assert.equal(labels.length,2);assert.notEqual(labels[0].key,labels[1].key);for(const group of labels)nodes(group).find(n=>n.type==='button').props.onClick({ctrlKey:false});assert.deepEqual(selected.map(record=>record.track),['first','second']);assert.ok(selected.every(record=>record.start===102&&record.end===108));
});

test('horizontal custom overview attaches full evidence summary even beyond exact named fragment budget',async (t)=>{
 const features=Array.from({length:4001},(_,index)=>({id:`gene-${index}`,name:`Source ${index}`,start:index===4000?115:102,end:index===4000?119:104})),current={genome:'custom',chrom:'local',start:100,sequence:'A'.repeat(20),tracks:[{id:'observed',kind:'genes',features}]},tree=await present(t,ChromosomeOverview,{state:current,chromosomes:[],view:{center:110}}),all=nodes(tree),summary=all.find(node=>typeof node.type==='function'&&node.type.name==='WorkingGeneDensityBands');assert.ok(summary);assert.equal(summary.props.overview.genes.length,4000);assert.equal(summary.props.overview.counts.omittedFragments,1);assert.ok(summary.props.overview.bins.some(bin=>bin.start>=115&&bin.geneCount===1));assert.ok(all.some(node=>node.type==='span'&&String(node.props.children).includes('Lower strip: full observed gene/transcript')));
});

test('mounted production gene bands preserve matrices, identity colors, ordinary selection and ctrl-only navigation',async(t)=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const canvas={width:100,height:100},root=createRoot(canvas),selected=[],navigated=[],hovered=[];let scene;const overview={size:1000,genes:[{name:'A',start:100,end:200},{name:'B',start:300,end:500}]};try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:100,height:100,top:0,left:0},frameloop:'never',dpr:1,onCreated:s=>{scene=s.scene;}});await act(async()=>root.render(React.createElement(ChromosomeGeneBands,{overview,onSelect:(...args)=>selected.push(args),onNavigate:(...args)=>navigated.push(args),onHover:record=>hovered.push(record)})));let mesh;scene.traverse(node=>{if(node.isInstancedMesh)mesh=node;});assert.equal(mesh.count,2);const matrix=new THREE.Matrix4(),position=new THREE.Vector3(),rotation=new THREE.Quaternion(),scale=new THREE.Vector3();mesh.getMatrixAt(0,matrix);matrix.decompose(position,rotation,scale);assert.ok(Math.abs(position.x+7.7)<1e-6);assert.ok(Math.abs(scale.x-2.2)<1e-6);const color=new THREE.Color();mesh.getColorAt(0,color);assert.ok(Math.abs(color.r-geneColor('A').r)<1e-6);const event={instanceId:0,point:new THREE.Vector3(1,2,3),stopPropagation(){}};mesh.__r3f.handlers.onClick(event);assert.equal(selected[0][0].name,'A');assert.deepEqual(navigated,[]);mesh.__r3f.handlers.onClick({...event,ctrlKey:true});assert.deepEqual(navigated,[[150,1000]]);assert.equal(hovered.at(-1),null);}finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});

test('chromosome family keeps canonical imports, capture cleanup and bounded declarative resources',async(t)=>{
 const scene=(await readFile(new URL('../src/GenomeScene.jsx',import.meta.url),'utf8'))+(await readFile(new URL('../src/SceneMolecularRenderers.jsx',import.meta.url),'utf8')),controller=await readFile(new URL('../src/SceneInteraction.jsx',import.meta.url),'utf8');assert.match(scene,/import \{Chromosomes,ChromosomeOverview\} from '\.\/SceneChromosomeRenderers.jsx'/);assert.match(scene,/import \{geneColor\} from '\.\/scene-gene-color.js'/);assert.match(source,/import \{geneRegionColor,preparedGeneRegionStyle\} from '\.\/scene-gene-color.js'/);assert.match(source,/from '\.\/ScenePresentationContext.jsx'/);assert.doesNotMatch(source,/createContext|<Canvas|dispose=|from ['"].*GenomeScene/);assert.doesNotMatch(source,/setPointerCapture|window\.addEventListener/);assert.match(controller,/canvas\.releasePointerCapture\(active.pointerId\)/);assert.match(controller,/window\.removeEventListener\("blur",cancel\)/);assert.match(controller,/canvas\.removeEventListener\("lostpointercapture",lostCapture,true\)/);assert.match(source,/args=\{\[undefined,undefined,4000\]\}/);assert.doesNotMatch(scene,/function (Chromosomes|ChromosomeOverview|ReferenceHighlightMarks|ReferenceHighlightSurface|ChromosomeGeneBands|geneColor)\(/);
});

test('refused stale or historical atlas wheel target falls through to original canvas zoom',async t=>{
 const {createViewerWheelController}=await import('../src/viewer-wheel-controller.js');
 const {ownsChromosomeDescriptor}=await import('../shared/chromosome-metadata.js');
 for(const refusal of ['stale','history']){
  const visible={name:'chr2',size:2000},token={},scope={token,assembly:'hg38',records:refusal==='stale'?[{...visible}]:[visible]},element=new EventTarget(),canvas={tagName:'CANVAS',closest:()=>null};
  element.clientWidth=1000;element.clientHeight=800;
  const session=createWheelGestureSession(),frames=[],applied=[],owner={},preferences={owner:{},profile:'mouse',direction:'system',session,current:()=>true},context={owner,enabled:true,blocked:false,current:()=>true,level:'genome',view:{center:1000,span:2000},preferences,readProjection:()=>null,readAnchor:()=>1000,applyView:next=>applied.push(next)};
  const controller=createViewerWheelController({element,readContext:()=>context,ownsEvent:()=>true,scheduleFrame:fn=>{frames.push(fn);return frames.length;},cancelFrame(){}});
  try{
   const tree=await present(t,Chromosomes,{state:state(),chromosomes:[visible],wheelNavigation:controller,onHover(){},canWheelOpenChromosome:c=>refusal!=='history'&&ownsChromosomeDescriptor(c,scope,'hg38',token),onChromosome:c=>{if(refusal!=='history'&&ownsChromosomeDescriptor(c,scope,'hg38',token))assert.fail('Refused source must not open');}}),group=nodes(tree).find(node=>node.type==='group'&&node.props.onWheel);
   const native=new Event('wheel',{cancelable:true});for(const[key,value]of Object.entries({target:canvas,deltaX:0,deltaY:-20,deltaMode:0,timeStamp:1}))Object.defineProperty(native,key,{value});
   group.props.onWheel({nativeEvent:native});element.dispatchEvent(native);for(const fn of frames)fn();
   assert.notEqual(native.biolensChromosomeZoom,true,refusal+' must not consume the accepted fallback intent');assert.equal(applied.length,1);assert.ok(applied[0].span<context.view.span);
  }finally{controller.dispose();}
 }
});

test('accepted atlas wheel opens once and refused native HTML remains native',async t=>{
 const {createViewerWheelController}=await import('../src/viewer-wheel-controller.js');const {genomeControlOwnsInput}=await import('../shared/genome-input-ownership.js');
 for(const accepted of [true,false]){
  const element=new EventTarget(),target={tagName:accepted?'CANVAS':'BUTTON',closest:selector=>!accepted&&selector.includes('button')?target:null},session=createWheelGestureSession(),frames=[],applied=[],opened=[],owner={};element.clientWidth=1000;element.clientHeight=800;
  const context={owner,enabled:true,blocked:false,current:()=>true,level:'genome',view:{center:1000,span:2000},preferences:{owner:{},profile:'mouse',direction:'system',session,current:()=>true},readProjection:()=>null,applyView:value=>applied.push(value)};
  const controller=createViewerWheelController({element,readContext:()=>context,ownsEvent:(event,options)=>options.atlas||!genomeControlOwnsInput(event),scheduleFrame:fn=>{frames.push(fn);return frames.length;},cancelFrame(){}});
  try{
   const tree=await present(t,Chromosomes,{state:state(),chromosomes:[{name:'chr2',size:2000}],wheelNavigation:controller,onHover(){},canWheelOpenChromosome:()=>accepted,onChromosome:value=>opened.push(value)}),group=nodes(tree).find(node=>node.type==='group'&&node.props.onWheel),native=new Event('wheel',{cancelable:true});for(const[key,value]of Object.entries({target,deltaX:0,deltaY:-20,deltaMode:0,timeStamp:1}))Object.defineProperty(native,key,{value});
   group.props.onWheel({nativeEvent:native});group.props.onWheel({nativeEvent:native});element.dispatchEvent(native);for(const fn of frames)fn();
   assert.equal(opened.length,accepted?1:0);assert.equal(applied.length,0);assert.equal(native.defaultPrevented,accepted);
  }finally{controller.dispose();}
 }
});
