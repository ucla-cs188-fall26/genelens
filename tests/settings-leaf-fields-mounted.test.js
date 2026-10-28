import {motifParameters} from '../shared/automatic-analysis.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useImperativeHandle,useLayoutEffect,useMemo} from 'react';
import {createRoot} from '@react-three/fiber';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {readFile} from 'node:fs/promises';
import {transform} from 'esbuild';
import {SettingsDestinationProvider} from '../src/settings-destination-context.js';
import {workspaceSettingsLeaves} from '../shared/workspace-settings-destinations.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');let serial=0;
function nodes(value,out=[]){if(!value||typeof value!=='object')return out;if(value.type)out.push(value);for(const child of Object.values(value))if(Array.isArray(child))child.forEach(item=>nodes(item,out));else if(child&&typeof child==='object')nodes(child,out);return out;}
const attr=(node,key)=>node.openingElement.attributes.find(item=>item.name?.name===key);
async function mounted(run,{layout=false,refProbe=false}={}){
 const globalKey='__settingsLeaf'+(++serial),mountedNodes=new Set(),focuses=[],listeners=new Map(),changes=[],previousDocument=globalThis.document,previousAct=globalThis.IS_REACT_ACT_ENVIRONMENT;let root,writes=0;
 const Host=React.forwardRef(function Host({tag,...props},ref){const node=useMemo(()=>({tag,isConnected:true,focus(){focuses.push(this);}}),[]);node.props=props;node.disabled=!!props.disabled;useImperativeHandle(ref,()=>node,[node]);useLayoutEffect(()=>{mountedNodes.add(node);return()=>{node.isConnected=false;mountedNodes.delete(node);};},[]);return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));});
 globalThis[globalKey]={native:(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children)};globalThis.document={activeElement:{},addEventListener:(type,fn)=>listeners.set(type,fn),removeEventListener:(type,fn)=>{if(listeners.get(type)===fn)listeners.delete(type);}};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const native=`const native=globalThis[${JSON.stringify(globalKey)}].native;`,asModule=async source=>{const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'native'});return 'data:text/javascript;base64,'+Buffer.from(code).toString('base64');};
 let settingsModule;
 async function component(file){
  const url=new URL('../src/'+file,import.meta.url);let source=await readFile(url,'utf8');const edits=[];
  for(const item of parse(source,{sourceType:'module',plugins:['jsx']}).program.body.filter(node=>node.type==='ImportDeclaration')){
   const path=item.source.value,href=path==='./settings-destination-context.js'?settingsModule:path.startsWith('./')&&path.endsWith('.jsx')?await component(path.slice(2)):path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href;
   edits.push({start:item.source.start,end:item.source.end,text:JSON.stringify(href)});
  }
  for(const edit of edits.sort((a,b)=>b.start-a.start))source=source.slice(0,edit.start)+edit.text+source.slice(edit.end);
  return asModule(source+'\n'+native);
 }
 try{
  // Adapt only actual native element output inside the actual settings helper;
  // keep its real hooks, controller imports, clone/ref and permission behavior.
  const helperURL=new URL('../src/settings-destination-context.js',import.meta.url);let helper=await readFile(helperURL,'utf8');helper=helper.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>`import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,helperURL).href:pathToFileURL(require.resolve(path)).href)};`);settingsModule=await asModule(helper.replaceAll('React.createElement','native')+'\n'+native);
  let View;
  if(refProbe){const {SettingsControl}=await import(settingsModule);View=({externalRef})=>React.createElement(SettingsControl,{id:'settings.motifs.threshold'},React.createElement(Host,{tag:'input',ref:externalRef,value:'unchanged'}));}
  else if(layout)View=(await import(await component('LayoutArrangement.jsx'))).default;
  else{
   const source=await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8'),ast=nodes(parse(source,{sourceType:'module',plugins:['jsx']})),unique=predicate=>{const found=ast.filter(predicate);assert.equal(found.length,1);return source.slice(found[0].start,found[0].end);};
   const layers=unique(node=>node.type==='JSXElement'&&node.openingElement.name.name==='fieldset'&&source.slice(node.start,node.end).startsWith('<fieldset><legend>Local layers</legend>'));
   const transcript=unique(node=>node.type==='JSXElement'&&node.openingElement.name.name==='fieldset'&&attr(node,'data-settings-destination')?.value?.value==='settings.transcript');
   const missing=unique(node=>node.type==='JSXElement'&&node.openingElement.name.name==='p'&&attr(node,'data-settings-destination')?.value?.value==='settings.transcript');
   const unavailable=ast.filter(node=>node.type==='JSXElement'&&node.openingElement.name.name==='SettingsUnavailableTargets'&&source.slice(node.start,node.end).match(/settingsPrerequisiteIds\('(transcripts|variant-samples)'\)/)).map(node=>source.slice(node.start,node.end)).join('');assert.equal((unavailable.match(/SettingsUnavailableTargets/g)||[]).length,2);
   const declarations=['backgroundDestination','motifDestination','profileImportOpen'].map(name=>unique(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>item.id.name===name))).join('\n');
   const orf=await component('OrfConfiguration.jsx'),guide=await component('GuideConfiguration.jsx'),numeric=await component('AutomaticLengthField.jsx'),background=await component('MotifBackgroundFields.jsx'),threshold=await component('MotifThresholdField.jsx');
   const body=`import React from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};import {useSettingsDestination,SettingsControl,SettingsUnavailableTargets} from ${JSON.stringify(settingsModule)};import {settingsPrerequisiteIds} from ${JSON.stringify(new URL('../shared/workspace-settings-destinations.js',import.meta.url).href)};import {MOTIF_COLLECTIONS} from ${JSON.stringify(new URL('../shared/automatic-analysis.js',import.meta.url).href)};import {JASPAR_LIBRARY} from ${JSON.stringify(new URL('../shared/jaspar-library.js',import.meta.url).href)};import {transcriptSelectionKey} from ${JSON.stringify(new URL('../shared/transcript-selection.js',import.meta.url).href)};import OrfConfiguration from ${JSON.stringify(orf)};import GuideConfiguration from ${JSON.stringify(guide)};import AutomaticLengthField from ${JSON.stringify(numeric)};import MotifBackgroundFields from ${JSON.stringify(background)};import MotifThresholdField from ${JSON.stringify(threshold)};${native}export default function View({settings,mutate,models=true,samples=true,guideDraftOwner,taskOwner,isGuideDraftCurrent}){const disclosures={};${declarations}const update=mutate,replaceRecoveredCollection=mutate,changeProfiles=mutate,importProfiles=mutate,setPreferredTranscript=mutate,setVariantSample=mutate,effective=settings,activeCollection=null,enabled=true,state={genome:'custom',sequence:'ACGT'},domain='project',importError='',compactSources={status:'ready'},importedVariants={samples:samples?['sample-A']:[],records:[],recordCount:0},variantSample='sample-A',transcripts=models?[{id:'TX-A',name:'Actual supplied model',version:'v1',strand:'+'}]:[],preferredTranscript='',disclosure=()=>({open:false});function JasparCollection(){throw Error('excluded JASPAR cohort must not mount');}return <>{!transcripts.length&&${missing}}${unavailable}{!!transcripts.length&&${transcript}}${layers}</>;}`;
   View=(await import(await asModule(body))).default;
  }
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const owner={},defaults={motifs:true,collection:'',backgroundMode:'custom',background:{A:.25,C:.25,G:.25,T:.25},profileThreshold:'',orfs:true,orfMinLength:30,guides:true,primers:true,primerLength:20,primerTemplate:'genomic'};let props={},request;
  const mutate=value=>{writes++;changes.push(value);};
  const render=async(id,patch={},options={})=>{props={...props,...patch};if(!options.reuseRequest)request={id,token:{},isCurrent:()=>true};focuses.length=0;await act(async()=>root.render(React.createElement(SettingsDestinationProvider,{open:true,owner:options.owner||owner,request,panel:layout?'layout-arrangement':'automatic'},React.createElement(View,{layout:'studio',presentation:{panelWidths:{inspector:317,tools:620}},settings:defaults,mutate,onChange:mutate,...props}))));};
  await run({render,focuses,nodes:mountedNodes,listeners,changes,get writes(){return writes;},get request(){return request;},unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());delete globalThis[globalKey];if(previousDocument===undefined)delete globalThis.document;else globalThis.document=previousDocument;if(previousAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previousAct;}
}
test('every first-cohort automatic leaf focuses its actual original field without any setting write',()=>mounted(async f=>{
 const firstCohort=workspaceSettingsLeaves.filter(row=>row.panel==='automatic'&&!row.id.startsWith('settings.automatic.')&&!row.id.startsWith('settings.jaspar.')&&row.id!=='settings.motifs.profile-file');assert.equal(firstCohort.length,22,'all original first-cohort automatic fields remain covered; disclosure cohort has its own actual mounted fixture');
 for(const leaf of firstCohort){await f.render(leaf.id);assert.equal(f.focuses.length,1,leaf.id);assert.equal(f.focuses[0].props['data-settings-control'],leaf.id);assert.equal(f.writes,0);assert.equal(f.listeners.size,0);}
}));
test('all local layout leaves focus current native fields/actions; unavailable endpoints explain without reorder/reset',()=>mounted(async f=>{
 for(const leaf of workspaceSettingsLeaves.filter(row=>row.panel==='layout-arrangement')){await f.render(leaf.id);assert.equal(f.focuses.length,1,leaf.id);const target=f.focuses[0];assert.equal(target.props['data-settings-control']||target.props['data-settings-unavailable'],leaf.id);assert.equal(f.writes,0);}
},{layout:true}));

test('cold exact pin arrival reveals customization before focusing the original checkbox once without pinning',()=>mounted(async f=>{
 const id='settings.layout.shelf.frame.pinned';await f.render(id);
 assert.equal(f.focuses.length,1);const field=f.focuses[0];assert.equal(field.props['data-settings-control'],id);assert.equal(field.props.checked,true);
 const details=[...f.nodes].find(node=>node.tag==='details');assert.equal(details.props.open,true);assert.equal(f.writes,0);
 await f.render(id,{}, {reuseRequest:true});assert.equal(f.focuses.length,0);assert.equal(f.writes,0);
 await act(async()=>field.props.onChange({target:{checked:false}}));assert.equal(f.writes,1);assert.equal(f.changes[0].shelfPins.includes('frame'),false);assert.equal(f.changes[0].shelfPins.length,10);
},{layout:true}));
test('off prerequisites focus real enable controls and explain without enabling or changing default mode',()=>mounted(async f=>{
 for(const [id,key,group]of [['settings.orfs.code','orfs','settings.orfs'],['settings.guides.pam','guides','settings.guides'],['settings.primers.template','primers','settings.primers']]){await f.render(id,{settings:{motifs:true,backgroundMode:'uniform',[key]:false}});assert.equal(f.focuses.length,1);assert.equal(f.focuses[0].props['data-settings-destination'],group);assert.equal(f.focuses[0].props.checked,false);assert.ok([...f.nodes].some(node=>node.props['data-settings-prerequisite']===id));}
 await f.render('settings.motifs.background.a',{settings:{motifs:true,backgroundMode:'uniform'}});assert.equal(f.focuses[0].props['data-settings-control'],'settings.motifs.background');assert.equal(f.focuses[0].props.value,'uniform');assert.equal(f.writes,0);
 await f.render('settings.transcript.preferred',{models:false});assert.equal(f.focuses[0].props['data-settings-destination'],'settings.transcript');await f.render('settings.transcript.variant-sample',{samples:false});assert.equal(f.focuses[0].props['data-settings-prerequisite'],'settings.transcript.variant-sample');assert.equal(f.writes,0);
}));
test('wrapping retains actual native values/handlers/identity; consumed requests never refocus ordinary rerenders',async()=>{const actor=createVerifiedToolActor('threshold-arrival');try{await mounted(async f=>{
 await f.render('settings.motifs.threshold');const target=f.focuses[0];assert.equal(target.props.value,'');await act(async()=>target.props.onChange({target:{value:'2.5'}}));assert.deepEqual(f.changes,[]);const eventTarget={};await act(async()=>target.props.onKeyDown({key:'Enter',target:eventTarget,currentTarget:eventTarget,preventDefault(){}}));assert.deepEqual(f.changes,[{profileThreshold:2.5}]);
 await f.render('settings.motifs.threshold',{}, {reuseRequest:true});assert.deepEqual(f.focuses,[]);assert.equal([...f.nodes].find(node=>node.props['data-settings-control']==='settings.motifs.threshold'),target);
 await f.render('settings.orfs.code');await act(async()=>f.focuses[0].props.onChange({target:{value:'2'}}));assert.equal(f.changes[1].orfConfig.geneticCode,2);assert.deepEqual(f.changes[1].orfConfig.frames,[1,2,3]);
});}finally{actor.retire();}});
test('layout reset and reorder still require their explicit native action after arrival',()=>mounted(async f=>{
 await f.render('settings.layout.reset');assert.equal(f.writes,0);await act(async()=>f.focuses[0].props.onClick());assert.equal(f.writes,1);const {shelfPins,...originalReset}=f.changes[0];assert.deepEqual(originalReset,{panelWidths:{inspector:290,tools:650},windowSizes:{},shelfOrder:[],shelfDensity:'comfortable',cardPositions:{}});assert.deepEqual(shelfPins,['orbit','select','dock','frame']);
 await f.render('settings.layout.shelf.frame.earlier');assert.equal(f.writes,1);await act(async()=>f.focuses[0].props.onClick());assert.equal(f.changes[1].shelfOrder.at(-2),'Frame opened DNA');
},{layout:true}));
test('actual React19 callback-ref cleanup is forwarded exactly once without extra null callbacks',()=>mounted(async f=>{
 const calls=[];let cleanup=0;const externalRef=node=>{calls.push(node);return()=>cleanup++;};await f.render('settings.motifs.threshold',{externalRef});assert.equal(calls.length,1);assert.ok(calls[0]);assert.equal(cleanup,0);
 await f.render('settings.motifs.threshold',{}, {reuseRequest:true});assert.equal(calls.length,1);assert.equal(cleanup,0);await f.unmount();assert.equal(cleanup,1);assert.equal(calls.length,1,'React19 cleanup replaces legacy ref(null), not both');
},{refProbe:true}));

for(const [id,key,value,min,max]of [['settings.orfs.minimum','orfMinLength',60,3,100000],['settings.primers.length','primerLength',24,15,35]])test('actual '+id+' keeps partial drafts local and explicitly commits valid length',async()=>{const actor=createVerifiedToolActor('automatic-'+key);try{await mounted(async f=>{const settings={orfs:true,orfMinLength:60,guides:false,primers:true,primerLength:24,primerTemplate:'genomic',backgroundMode:'uniform',profileThreshold:''};await f.render(id,{settings});const field=()=>[...f.nodes].find(node=>node.props?.['data-settings-control']===id);assert.equal(String(field().props.value),String(value));for(const raw of ['',String(min-1),String(max+1),'20.5']){await act(async()=>field().props.onChange({target:{value:raw}}));assert.equal(field().props.value,raw);const target={};await act(async()=>field().props.onKeyDown({key:'Enter',target,currentTarget:target,preventDefault(){}}));assert.deepEqual(f.changes,[],'Partial text must never select implicit worker defaults');}await act(async()=>field().props.onChange({target:{value:'27'}}));const target={};await act(async()=>field().props.onKeyDown({key:'Enter',target,currentTarget:target,preventDefault(){}}));assert.deepEqual(f.changes,[{[key]:27}]);});}finally{actor.retire();}});

test('actual four-probability settings group does not publish an invalid intermediate scientific sum',async()=>{const actor=createVerifiedToolActor('actual-background');try{await mounted(async f=>{await f.render('settings.motifs.background.a');const field=()=>[...f.nodes].find(node=>node.props?.['data-settings-control']==='settings.motifs.background.a');await act(async()=>field().props.onChange({target:{value:'0.4'}}));assert.equal(field().props.value,'0.4');assert.deepEqual(f.changes,[],'Changing A alone remains a local group draft, not an invalid scientific sum');for(const [base,raw]of Object.entries({C:'0.2',G:'0.2',T:'0.2'})){const input=[...f.nodes].find(node=>node.props?.['data-settings-control']==='settings.motifs.background.'+base.toLowerCase());await act(async()=>input.props.onChange({target:{value:raw}}));}const apply=[...f.nodes].find(node=>node.tag==='button'&&node.props.children==='Apply background probabilities');assert.ok(apply);await act(async()=>apply.props.onClick());assert.deepEqual(f.changes,[{background:{A:.4,C:.2,G:.2,T:.2}}]);const motif={id:'profile',profile:{},threshold:7};const parsed=motifParameters({background:f.changes[0].background,profileThreshold:''},{motifs:[motif]});assert.equal(parsed.motifs[0].threshold,7,'Optional blank threshold still preserves each original profile threshold');});}finally{actor.retire();}});

test('actual optional profile threshold does not switch scientific policy before explicit blank commit',async()=>{const actor=createVerifiedToolActor('actual-threshold');try{await mounted(async f=>{await f.render('settings.motifs.threshold',{settings:{motifs:true,collection:'',backgroundMode:'uniform',profileThreshold:3,orfs:false,guides:false,primers:false}});const field=f.focuses[0];await act(async()=>field.props.onChange({target:{value:''}}));if(f.changes.length){const profile={profile:{},threshold:7};assert.equal(motifParameters({profileThreshold:3},{motifs:[profile]}).motifs[0].threshold,3);assert.equal(motifParameters(f.changes[0],{motifs:[profile]}).motifs[0].threshold,7);}assert.deepEqual(f.changes,[],'Unfinished threshold text must not switch from override to per-profile policy');});}finally{actor.retire();}});
