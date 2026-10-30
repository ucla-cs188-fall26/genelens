import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {mountedProviderUI,nodes,text} from './helpers/provider-ui-mounted.js';

for(const entry of [
 {kind:'motif',output:{pattern:'CC',hits:[]},expected:'Solver/model not recorded'},
 {kind:'assembly',output:{sequence:'AACCGGTT'},expected:'Solver/model not recorded'},
 {kind:'ancestry',output:{scores:[{population:'Recorded fixture',relativeLikelihood:1}]},expected:'Population likelihood model'},
 {kind:'motif',output:{pattern:'CC',hits:[],solver:'Declared original IUPAC method / v2'},expected:'Declared original IUPAC method / v2'}
])test('actual original '+entry.kind+' result header: '+entry.expected,async()=>{
 const result={status:'Recorded original output',unknown:{retained:['original',7]},...entry.output},input={sequence:'AACCGGTT'},record={id:'method-row',kind:entry.kind,input,result,manifest:null},state={...applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'SIMULATED-method',start:0,sequence:'AACCGGTT',tracks:[]}}),analyses:[record]},exports=[];
 await mountedProviderUI('OptimizationPanel.jsx',{workspaceId:'method-header-'+entry.kind,annotationUserId:'method-owner',state,readOnly:true,replayRevision:1,onRecord(){assert.fail('header inspection cannot compute');},onError(message){assert.fail(message);},onInspectRun(){}},{realWorkspaceFields:true,api:async()=>[],download:(...args)=>exports.push(args),useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async ui=>{
  const header=ui.find(node=>node.type==='div'&&String(node.props.className).startsWith('solver-status')),method=nodes(header,node=>node.type==='span');assert.equal(method.length,1);assert.equal(text(method[0]).trim(),entry.expected);assert.equal(text(nodes(header,node=>node.type==='strong')[0]),result.status);
  await ui.act(async()=>ui.find(node=>node.type==='button'&&node.props['aria-label']==='Export solution').props.onClick());assert.equal(exports.length,1);const packet=JSON.parse(exports[0][1]);assert.deepEqual(packet.result,result,'header wording cannot rewrite original immutable output');assert.deepEqual(packet.input,input);assert.equal(Object.hasOwn(packet.result,'solver'),Object.hasOwn(result,'solver'));
 });
});
