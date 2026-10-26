import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
import {act} from 'react';
import {useSyncExternalStore} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {useSavedRegionScope} from '../src/use-saved-region-scope.js';
import {createSettingsSourceGuard} from '../shared/settings-source-guard.js';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';
import {createSavedRegionCopyOriginal} from '../src/saved-region-copy-original.js';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),ast=parse(source,{sourceType:'module',plugins:['jsx']});let declaration,frame,inspector,subscription;
function visit(node){if(!node||typeof node!=='object')return;if(node.type==='VariableDeclarator'&&node.id?.name==='savedRegionScope')declaration=node;if(node.type==='ExpressionStatement'&&node.expression?.callee?.name==='useSyncExternalStore'&&node.expression.arguments?.[0]?.object?.name==='savedRegionOriginal')subscription=node;if(node.type==='FunctionDeclaration'&&node.id?.name==='frameSavedAnnotationRegion')frame=node;if(node.type==='JSXOpeningElement'&&node.name?.name==='WorkspaceInspector')inspector=node;for(const [key,value]of Object.entries(node))if(!['loc','start','end'].includes(key)){if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}}
visit(ast);assert.ok(declaration&&frame&&inspector&&subscription);
const prop=name=>{const attribute=inspector.attributes.find(item=>item.name?.name===name);assert.ok(attribute,name);return source.slice(attribute.value.expression.start,attribute.value.expression.end);};
const bind=Function('env','with(env){'+source.slice(subscription.start,subscription.end)+';const savedRegionScope='+source.slice(declaration.init.start,declaration.init.end)+';'+source.slice(frame.start,frame.end)+';return {scope:'+prop('savedRegionScope')+',onFrame:'+prop('onFrameSavedRegion')+',onCopy:'+prop('onCopySavedRegion')+'};}');
const region={genome:'custom',chrom:'retained',start:20,sequence:'ACGT',annotations:[],sequenceRevision:{id:'retained'}};
const button=(env,label)=>env.nativeNodes().find(node=>node.tag==='button'&&chromeText(node)===label);
function fixture(role='owner',historyIndex=null){
 const session={phase:'verified',userId:'actor'},state={...region,reference:'ACGT',annotationLibrary:[region]},work={id:'source',owner:role==='owner'?'actor':'other',roles:{actor:role},state,revision:0,events:[]},frames=[],copies=[];
 const env={work,inspectionDocument:state,historyIndex,savedRegionOriginal:{inspect:()=>({status:'empty'}),subscribe:()=>()=>{},snapshot:()=>null},surfaceActor:'actor',surfaceWorkspace:'source',surfaceSession:session,surfaceGeneration:3,modal:null,tutorialOpen:false,noteEditor:null,authIdentity:{current:session},statusIdentity:{current:{userId:'actor'}},workRef:{current:work},loadGeneration:{current:3},committedDraftAcceptance:{current:{historyIndex}},savedRegionSourceGuard:createSettingsSourceGuard(work),useSavedRegionScope,useSyncExternalStore,frameWorkingDNA:patch=>frames.push(patch),copySavedAnnotationRegion:args=>copies.push(args)};
 return {env,frames,copies};
}
for(const role of ['owner','viewer'])test('actual App '+role+' scope passes explicit Inspector copy and frame callbacks',async()=>{
 const f=fixture(role);await mountedChrome('SavedAnnotationRegions',{regions:[region]},async({env})=>{
  await act(async()=>button(env,'Inspect retained region').props.onClick());await act(async()=>button(env,'Frame matching working DNA').props.onClick());assert.equal(f.frames.length,1);assert.equal(f.frames[0].center,22);
  await act(async()=>button(env,'Create editable copy').props.onClick());assert.equal(f.copies.length,1);assert.equal(f.copies[0].region,region);
 },{useProps:props=>({...props,...bind(f.env)})});
});
for(const change of ['session','source','modal','generation','membership'])test('actual App '+change+' retirement rejects a captured Inspector action before React',async()=>{
 const f=fixture();await mountedChrome('SavedAnnotationRegions',{regions:[region]},async({env})=>{
  await act(async()=>button(env,'Inspect retained region').props.onClick());const old=button(env,'Create editable copy');
  if(change==='session')f.env.authIdentity.current={...f.env.surfaceSession};if(change==='source')f.env.workRef.current={...f.env.work};if(change==='modal')f.env.modal='edit';if(change==='generation')f.env.loadGeneration.current++;if(change==='membership'){f.env.work.owner='other';f.env.work.roles={};}
  await act(async()=>old.props.onClick());assert.deepEqual(f.copies,[]);
 },{useProps:props=>({...props,...bind(f.env)})});
});
test('actual App replay retains inspectable metadata while copy and framing are unavailable',async()=>{
 const f=fixture('owner',0);await mountedChrome('SavedAnnotationRegions',{regions:[region]},async({env})=>{
  await act(async()=>button(env,'Inspect retained region').props.onClick());assert.equal(button(env,'Create editable copy').props.disabled,true);assert.equal(button(env,'Frame matching working DNA').props.disabled,true);assert.deepEqual(f.frames,[]);assert.deepEqual(f.copies,[]);
 },{useProps:props=>({...props,...bind(f.env)})});
});
test('actual App subscription exposes retained original immediately without notice changes and after region removal',async()=>{
 const f=fixture(),values=new Map(),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)},store=createWorkspaceFieldStore({requireActor:true,storage:()=>storage});store.activateActor('actor');
 const original=createSavedRegionCopyOriginal({store,actor:'actor',workspaceId:'source',storage:()=>storage});f.env.savedRegionOriginal=original;
 await mountedChrome('SavedAnnotationRegions',{regions:[region]},async({env,render})=>{
  await act(async()=>button(env,'Inspect retained region').props.onClick());assert.equal(button(env,'Create editable copy').props.disabled,false);
  await act(async()=>{original.prepare({revision:7,index:4,sequenceRevisionId:'old-original-revision'},'same-original');});
  assert.equal(button(env,'Create editable copy').props.disabled,true);assert.ok(button(env,'Recover original copy request'));
  await render({regions:[]});await act(async()=>button(env,'Recover original copy request').props.onClick());
  assert.equal(f.copies.length,1);assert.equal(f.copies[0].recover,true);assert.equal(f.copies[0].region,undefined);
 },{useProps:props=>({...props,...bind(f.env)})});
});
