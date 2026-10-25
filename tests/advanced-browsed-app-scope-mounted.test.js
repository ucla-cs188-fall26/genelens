import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import React,{act,useState} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {useAdvancedEditScope} from '../src/use-advanced-edit-scope.js';
import {initialState,applyAction} from '../shared/model.js';
import {browsingState} from '../shared/browsing.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {workspaceHasMember} from '../shared/workspace-membership.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
const {parse}=createRequire(import.meta.url)('@babel/parser'),app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),ast=parse(app,{sourceType:'module',plugins:['jsx']});
let reader,disabled;
function visit(node){if(!node||typeof node!=='object')return;if(node.type==='VariableDeclarator'&&node.id?.name==='advancedScope'){const property=node.init.arguments[0].properties.find(item=>item.key?.name==='readCurrent');reader=app.slice(property.value.start,property.value.end);}if(node.type==='JSXOpeningElement'&&node.name?.name==='AdvancedRangeEditor'){const attribute=node.attributes.find(item=>item.name?.name==='mutationDisabled');disabled=app.slice(attribute.value.expression.start,attribute.value.expression.end);}for(const [key,value]of Object.entries(node))if(!['loc','start','end'].includes(key)){if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}}
visit(ast);assert.ok(reader&&disabled,'actual App declaration and actual Advanced prop must be found');
const names=['workRef','statusIdentity','authIdentity','loadGeneration','historyIndex','inspectionDocument','state','committedDraftAcceptance','workspaceHasMember','advancedEditing','shownPanel','modal','isCurrentModalSession','advancedModalSession','navigationPreviewRef'];
const compileReader=Function(...names,'return ('+reader+');'),compileDisabled=Function('historyIndex','readOnlyProject','state','return ('+disabled+');');
function data(){const initial=initialState(),event={id:'load',type:'load',userId:'actor',revision:1,payload:{genome:'hg38',chrom:'chr1',start:1000,source:'SIMULATED',sequence:'AACCGGTT'}},work={id:'workspace',initial,state:applyAction(initial,event),revision:1,events:[event],members:[{id:'actor'}]},state=browsingState({...work.state,browseLocation:{genome:'hg38',chrom:'chr2',start:5000,end:5100}}),auth={phase:'verified',userId:'actor'},modal={};return {work,state,auth,modal};}
function actualReader(f,open){return compileReader({current:f.work},{current:{userId:'actor'}},{current:f.auth},{current:3},null,f.work.state,f.state,{current:{historyIndex:null}},workspaceHasMember,open,'edit',null,token=>token===f.modal,f.modal,{current:null});}

test('actual App reader pairs displayed browsed context with READ scope and explicitly disables DNA mutation',()=>{
 const f=data();assert.equal(f.state.browsingReference,true);assert.equal(f.state.sequence,'');assert.equal(actualReader(f,true)().documentState,f.state);assert.equal(compileDisabled(null,false,f.state),true);
});

test('actual App reader plus real parent scope and Advanced leaf permits Close while browsed DNA mutation stays disabled',async()=>{
 const f=data(),verified=createVerifiedToolActor('actor'),selectionIntent=createSelectionIntent(),writes=[];let scope;
 try{await mountedChrome('AdvancedRangeEditor',{layout:'studio',shownPanel:'edit',sequence:f.state.sequence,start:f.state.start,range:{start:0,end:0},replacementDNA:'T',strand:'+',annotationLabel:'',color:'#123456',annotations:[]},async({env,render})=>{
  const button=label=>env.nativeNodes().find(node=>node.tag==='button'&&chromeText({props:node.props}).trim()===label),close=env.nativeNodes().find(node=>node.props['aria-label']==='Close advanced editor');assert.ok(close);assert.equal(button('Replace').props.disabled,true);await act(async()=>button('Replace').props.onClick({currentTarget:button('Replace')}));assert.deepEqual(writes,[]);
  assert.equal(scope.scope.isCurrent(scope.scope.owner),true);await act(async()=>close.props.onClick({currentTarget:close}));await render({});assert.deepEqual(writes,[false]);
 },{useProps:props=>{
  const [open,setOpen]=useState(true);scope=useAdvancedEditScope({owner:f.auth,work:f.work,documentState:f.state,actorId:'actor',authSession:f.auth,generation:3,historyIndex:null,selectionIntent,open,writeOpen:value=>{writes.push(value);setOpen(value);},readCurrent:actualReader(f,open)});
  return {...props,mutationDisabled:compileDisabled(null,false,f.state),reviewScope:scope.scope,onPrepareEdit:()=>assert.fail('browsed context must not prepare DNA'),onConfirmEdit:()=>assert.fail('browsed context must not issue DNA'),onClose:()=>scope.setOpen(false)};
 }});}finally{verified.retire();}
});
