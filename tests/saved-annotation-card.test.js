import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {savedAnnotationCard} from '../src/saved-annotation-card.js';
import {markAnnotationInspection} from '../shared/annotation-inspection.js';
import {initialState,applyAction} from '../shared/model.js';

function fixture(){
 let state=applyAction(initialState(),{id:'load',userId:'u',type:'load',payload:{genome:'custom',chrom:'source',start:100,sequence:'ACGTACGTAA',source:'SIMULATED'}});
 state=applyAction(state,{id:'pin',userId:'u',type:'annotation',payload:{kind:'pin',start:2,end:2,boundary:2,anchor:{kind:'boundary',boundary:2},label:'Original'}});
 const record={...markAnnotationInspection(state.annotations[0],'work'),name:'Original',start:102,end:102,kind:'Boundary pin'};
 return {state,record,resolve:documentState=>savedAnnotationCard(record,{workspaceId:'work',documentState})};
}
test('held rename ACK updates only canonical card presentation without replacing picked record',()=>{
 const f=fixture(),before=structuredClone(f.record);
 const ack=applyAction(f.state,{id:'rename',userId:'u',type:'updateAnnotation',payload:{id:'pin',label:'Renamed'}});
 assert.equal(f.resolve(f.state).title,'Original','Unaccepted ACK cannot change current title');
 assert.equal(f.resolve(ack).title,'Renamed');assert.deepEqual(f.record,before);
 assert.equal(f.resolve(ack).focusTarget.start,102);
 const moved=applyAction(ack,{id:'move',userId:'u',type:'updateAnnotation',payload:{id:'pin',anchor:{kind:'boundary',boundary:5}}});
 assert.equal(f.resolve(moved).focusTarget.start,105);assert.equal(f.resolve(moved).presentationRecord.displayAnchor.start,5);assert.deepEqual(f.record,before);
 const empty=applyAction(ack,{id:'empty',userId:'u',type:'updateAnnotation',payload:{id:'pin',label:''}});
 assert.equal(f.resolve(empty).title,'pin');
});
test('deleted and foreign-workspace targets cannot be focused or replaced by an equal ID',()=>{
 const f=fixture(),deleted={...f.state,annotations:[],deletedAnnotations:f.state.annotations};
 assert.equal(f.resolve(deleted).title,'Original');assert.equal(f.resolve(deleted).focusTarget,null);assert.match(f.resolve(deleted).status,/Deleted/);
 assert.equal(f.resolve({...deleted,deletedAnnotations:[]}).focusTarget,null);
 const wrong=savedAnnotationCard(f.record,{workspaceId:'other',documentState:f.state});
 assert.equal(wrong.focusTarget,null);assert.equal(wrong.title,'Annotation');
 assert.equal(savedAnnotationCard({...f.record,inspectionTarget:undefined},{workspaceId:'work',documentState:f.state}),null);
});
test('actual App Focus resolves canonical current coordinates while generic and pinned snapshot defaults stay unchanged',async()=>{
 const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
 const body=source.slice(source.indexOf('  async function focusSceneRecord('),source.indexOf('  function showInspectedProject('));
 const names=['savedAnnotationCard','workRef','committedDraftAcceptance','inspectionDocument','state','fail','navigate','updateView'];
 const make=new Function(...names,body+';return focusSceneRecord;');
 const f=fixture(),current={...f.state,annotations:f.state.annotations.map(a=>({...a,start:5,end:5,boundary:5,anchor:{...a.anchor,boundary:5}}))};
 const calls=[],errors=[];const env={savedAnnotationCard,workRef:{current:{id:'work',state:current}},committedDraftAcceptance:{current:{historyIndex:null}},inspectionDocument:f.state,state:f.state,fail:m=>errors.push(m),navigate:async value=>calls.push(value),updateView:value=>calls.push(value)};
 const focus=make(...names.map(name=>env[name]));
 await focus(f.record,{resolveSaved:true});assert.equal(calls.at(-1).center,105);
 await focus(f.record);assert.equal(calls.at(-1).center,102,'Pinned/generic default remains snapshot-based');
 env.workRef.current.state={...current,annotations:[],deletedAnnotations:current.annotations};const count=calls.length;
 await focus(f.record,{resolveSaved:true});assert.equal(calls.length,count);assert.match(errors.at(-1),/Deleted/);
 const scene=await readFile(new URL('../src/GenomeScene.jsx',import.meta.url),'utf8');
 assert.match(source,/annotationDocument=\{inspectionDocument\}/);assert.match(scene,/resolveSaved:true/);
 assert.match(scene,/comparisons\.slice\(0,2\)[\s\S]*record=\{item.record\}/);
});

test('actual GenomeScene Pin captures accepted canonical fields once, preserving picked-world placement and existing pins',async()=>{
 const source=await readFile(new URL('../src/GenomeScene.jsx',import.meta.url),'utf8');
 const body=source.slice(source.indexOf('  const pinRecord=feature=>{'),source.indexOf('  const recordLocation='));
 const names=['savedAnnotationCard','props','comparisons','recordPosition','recordAnchorCoordinate','recordProjectionContext','projectionContext','recordLocation','changeComparisons','setRecord','setCandidates'];
 const make=new Function(...names,body+';return pinRecord;');
 const f=fixture(),world=[3,4,5],existing={key:'old',record:{name:'Existing snapshot'}};let captured;
 const current={...f.state,annotations:f.state.annotations.map(a=>({...a,label:'Accepted',start:5,end:5,boundary:5,anchor:{...a.anchor,boundary:5}}))};
 const env={savedAnnotationCard,props:{workspaceId:'work',annotationDocument:current,state:current},comparisons:[existing],recordPosition:{current:world},recordAnchorCoordinate:{current:102},recordProjectionContext:{current:'projection'},projectionContext:'projection',recordLocation:(_record,position)=>position,changeComparisons:value=>{captured=value;},setRecord:()=>{},setCandidates:()=>{}};
 make(...names.map(name=>env[name]))(f.record);assert.equal(captured[0],existing);const pin=captured[1];
 assert.equal(pin.record.name,'Accepted');assert.equal(pin.record.start,105);assert.equal(pin.record.displayAnchor.start,5);assert.equal(pin.position,world);
 current.annotations=[{...current.annotations[0],label:'Later',start:6,end:6}];assert.equal(pin.record.name,'Accepted');assert.equal(pin.record.start,105);
 current.deletedAnnotations=current.annotations;current.annotations=[];captured=null;
 make(...names.map(name=>env[name]))(f.record);assert.equal(captured,null,'Deleted target cannot create an active stale comparison');
});
