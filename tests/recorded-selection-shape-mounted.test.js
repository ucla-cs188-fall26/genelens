import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {validateProjectBundle} from '../shared/import-format.js';
import {workspaceFieldStore,activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';

const cases=[
 {name:'legacy diagnostic string',selected:'Original selected-candidate diagnostic',unavailable:true},
 {name:'legacy object',selected:{originalRows:2},unavailable:true},
 {name:'null selected row',selected:[null],unavailable:true},
 {name:'valid empty selection',selected:[],unavailable:false},
 {name:'valid original row',selected:[{id:'sample-A',depth:12.5,cost:12.5,unknown:{retained:[17,false]}}],unavailable:false},
 {name:'object candidate ID',selected:[{id:{original:'sample-A'}}],unavailable:true},
 {name:'object candidate position',kind:'primer',selected:[{id:'pair-A',position:{original:12}}],unavailable:true},
 {name:'object candidate depth',selected:[{id:'sample-A',depth:{original:12.5}}],unavailable:true},
 {name:'object candidate pool',kind:'primer',selected:[{id:'pair-A',pool:{original:1}}],unavailable:true},
 {name:'boolean candidate ID',selected:[{id:false}],unavailable:true},
 {name:'string candidate depth',selected:[{id:'sample-A',depth:'12.5'}],unavailable:true},
 {name:'boolean candidate pool',kind:'primer',selected:[{id:'pair-A',pool:false}],unavailable:true},
 {name:'valid zero depth',selected:[{id:'sample-A',depth:0}],unavailable:false,cell:'0\u00d7'},
 {name:'valid declared zero pool',kind:'primer',selected:[{id:'pair-A',pool:0}],unavailable:false,cell:'Pool 0'},
 {name:'valid zero position and ID',kind:'primer',selected:[{id:0,position:0}],unavailable:false,cell:'0'},
 {name:'valid legacy string row',kind:'knockout',selected:['gene-A'],unavailable:false,cell:'\u2014'},
 {name:'sequencing keeps depth with borrowed location metadata',selected:[{id:'sample-A',depth:12.5,pool:{original:1},position:{original:12}}],unavailable:false,cell:'12.5\u00d7'},
 {name:'sequencing missing depth is not location',selected:[{id:'sample-A',pool:1,position:12}],unavailable:false,cell:'\u2014'},
 {name:'primer ignores borrowed depth metadata',kind:'primer',selected:[{id:'pair-A',pool:0,depth:{original:12.5},position:{original:12}}],unavailable:false,cell:'Pool 0'},
 {name:'primer never labels depth as position',kind:'primer',selected:[{id:'pair-A',depth:12.5}],unavailable:false,cell:'\u2014'},
];
for(const [index,{name,kind='sequencing',selected,unavailable,cell}]of cases.entries())test(`accepted project selection ${name}: actual Saved inspection stays readable and exports original`,async()=>{
 const actor='recorded-selection-owner-'+index,workspaceId='recorded-selection-'+index,input={individuals:[{id:'sample-A',cost:1,variants:{v:1}}],depths:[{depth:12.5}],budget:20},result={status:'SIMULATED recorded selection '+index,feasible:true,selected,unknown:{original:[null,17,false]}},manifest={id:'original-selection-'+index,module:kind,inputs:input},record={id:manifest.id,kind,input,result,manifest};
 const state={...applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'SIMULATED-selection-shape',start:0,sequence:'AACCGGTT',tracks:[]}}),analyses:[record]};
 const imported=validateProjectBundle(JSON.parse(JSON.stringify({state,initial:state,events:[],revision:0})));assert.deepEqual(imported.state.analyses[0],record,'the original importer genuinely accepts and retains this stored result');
 const originalRecord=imported.state.analyses[0],downloads=[],requests=[],draft='{ "private incomplete":';
 const priorStorage=globalThis.localStorage,storage=new Map();globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
 activateWorkspaceFieldActor(actor);workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'optimization','kind',kind),kind);
 try{await mountedProviderUI('OptimizationPanel.jsx',{workspaceId,actorId:actor,annotationUserId:actor,state:imported.state,onRecord(){assert.fail('Saved inspection must not record or compute');},onError(message){assert.fail(message);}},
 {realWorkspaceFields:true,api:async(path,body)=>{requests.push({path,body});assert.equal(body,undefined,'inspection cannot submit science');return path.endsWith('/computation-policies')?{runs:[]}:[];},download:(...args)=>downloads.push(args),useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async ui=>{
  const editor=()=>ui.find(node=>node.type==='textarea'&&node.props.id==='solver-input');assert.ok(editor());await ui.act(async()=>editor().props.onChange({target:{value:draft}}));assert.equal(editor().props.value,draft);
  const saved=ui.find(node=>node.type==='button'&&text(node).includes(result.status));assert.ok(saved,'use the original Saved run button, not direct field-result injection');await ui.act(async()=>saved.props.onClick({currentTarget:null}));
  assert.equal(editor().props.readOnly,true);assert.deepEqual(JSON.parse(editor().props.value),input);
  const unavailableCopy='Recorded selection preview unavailable. Inspect the full result or export the original record.';
  if(unavailable){assert.ok(ui.find(node=>node.props?.role==='status'&&text(node)===unavailableCopy));assert.equal(ui.find(node=>node.props?.className==='result-table'),undefined,'an unrecognized shape is not a fabricated empty solution');}
  else{assert.equal(ui.find(node=>node.props?.role==='status'&&text(node)===unavailableCopy),undefined);assert.ok(ui.find(node=>node.props?.className==='result-table'));const header=ui.find(node=>node.props?.className==='table-row header');assert.deepEqual(header.children.map(text),kind==='sequencing'?['Selected individual','Sequencing depth (\u00d7)']:['Selected candidate','Position / pool']);if(!selected.length)assert.ok(ui.find(node=>text(node)==='Feasible solution: no candidates selected.'));else if(cell!==undefined){const row=ui.find(node=>node.props?.className==='table-row');assert.ok(row);assert.equal(text(row.children[1]),cell);}else assert.ok(ui.find(node=>node.props?.className==='table-row'&&text(node).includes('sample-A')&&text(node).includes('12.5')));}
  // This mounted parent harness captures the original disclosure boundary; it
  // does not claim to exercise the separately rendered disclosure child/DOM.
  assert.ok(ui.find(node=>node.type?.name==='ToolResultDisclosure'&&node.props.value===originalRecord.result),'full result keeps the exact imported result reference');
  await ui.act(async()=>ui.find(node=>node.props?.['aria-label']==='Export solution').props.onClick());assert.equal(downloads.length,1);const artifact=JSON.parse(downloads[0][1]);assert.deepEqual(artifact.result,result);assert.deepEqual(artifact.input,input);assert.equal(artifact.manifest.id,manifest.id);
  await ui.act(async()=>ui.find(node=>node.type==='button'&&text(node)==='Return to current draft').props.onClick());assert.equal(editor().props.value,draft);assert.equal(editor().props.readOnly,false);assert.deepEqual(imported.state.analyses[0],record);assert.ok(requests.every(request=>request.body===undefined));
 });}finally{activateWorkspaceFieldActor(null);if(priorStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=priorStorage;}
});
