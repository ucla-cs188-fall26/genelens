import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {savedAnnotationCard} from '../src/saved-annotation-card.js';
import {markAnnotationInspection} from '../shared/annotation-inspection.js';
import {initialState,applyAction} from '../shared/model.js';
import {createEvidenceRecordCommands} from '../src/workspace-evidence-record-commands.js';

function bindFocus(source,env){
 const readBody=source.slice(source.indexOf('  function readSceneCardContext(){'),source.indexOf('  async function focusSceneRecord('));
 const readNames=Object.keys(env),readSceneCardContext=Function(...readNames,readBody+';return readSceneCardContext;')(...readNames.map(name=>env[name]));
 const current=env.workRef.current;
 if(!Number.isInteger(current.revision))current.revision=0;if(!Array.isArray(current.events))current.events=[];
 const evidenceRecordCommands=createEvidenceRecordCommands({work:current,user:{id:'u'},historyIndex:env.sceneCardContext.historyIndex,documentState:env.inspectionDocument,displayState:env.state,workingStrand:'+',workRef:env.workRef,statusIdentity:env.statusIdentity,loadGeneration:env.loadGeneration,readCommittedHistory:()=>env.committedDraftAcceptance.current.historyIndex,readSceneCardContext,isCurrentInteraction:()=>env.authIdentity.current.phase==='verified'&&env.committedSceneCardLifetime.current===env.sceneCardLifetime,frameWorkingDNA:env.updateView,updateView:env.updateView,navigate:env.navigate,fail:env.fail});
 const body=source.slice(source.indexOf('  async function focusSceneRecord('),source.indexOf('  function showInspectedProject(')),values={...env,readSceneCardContext,evidenceRecordCommands},names=Object.keys(values);
 return {readSceneCardContext,focusSceneRecord:Function(...names,body+';return focusSceneRecord;')(...names.map(name=>values[name]))};
}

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
 const f=fixture(),current={...f.state,annotations:f.state.annotations.map(a=>({...a,start:5,end:5,boundary:5,anchor:{...a.anchor,boundary:5}}))};
 const context={workspaceId:'work',userId:'u',historyIndex:null,generation:0,documentState:current,headState:current};
 const calls=[],errors=[];const env={savedAnnotationCard,workRef:{current:{id:'work',state:current}},committedDraftAcceptance:{current:{historyIndex:null}},inspectionDocument:current,state:f.state,fail:m=>errors.push(m),navigate:async value=>calls.push(value),updateView:value=>calls.push(value),sceneCardContext:context,committedSceneCardContext:{current:context},authIdentity:{current:{phase:'verified'}},statusIdentity:{current:{userId:'u'}},loadGeneration:{current:0},sceneCardLifetime:null,committedSceneCardLifetime:{current:null}};
 const focus=bindFocus(source,env).focusSceneRecord;
 await focus(f.record,{resolveSaved:true});assert.equal(calls.at(-1).center,105);
 await focus(f.record);assert.equal(calls.at(-1).center,102,'Pinned/generic default remains snapshot-based');
 env.workRef.current.state={...current,annotations:[],deletedAnnotations:current.annotations};env.inspectionDocument=env.workRef.current.state;context.documentState=env.inspectionDocument;context.headState=env.inspectionDocument;const count=calls.length;
 await bindFocus(source,env).focusSceneRecord(f.record,{resolveSaved:true});assert.equal(calls.length,count);assert.match(errors.at(-1),/Deleted/);
 for(const patch of [{inspectionTarget:{...f.record.inspectionTarget,workspaceId:'other'}},{anchor:{...f.record.anchor,contig:'other'}},{start:999,end:999}]){const before=calls.length;await bindFocus(source,env).focusSceneRecord({...f.record,...patch});assert.equal(calls.length,before,'invalid original recorded source must not frame');}
 const scene=await readFile(new URL('../src/GenomeScene.jsx',import.meta.url),'utf8');
 assert.match(source,/annotationDocument=\{inspectionDocument\}/);assert.match(scene,/resolveSaved:true/);
 assert.match(scene,/comparisons\.slice\(0,2\)[\s\S]*record=\{item.record\}/);
});

test('actual GenomeScene Pin captures accepted canonical fields once, preserving picked-world placement and existing pins',async()=>{
 const source=await readFile(new URL('../src/GenomeScene.jsx',import.meta.url),'utf8');
 const body=source.slice(source.indexOf('  const pinRecord=feature=>{'),source.indexOf('  const recordLocation='));
 const names=['savedAnnotationCard','props','comparisons','recordPosition','recordAnchorCoordinate','recordProjectionContext','projectionContext','recordLocation','changeComparisons','setRecord','setCandidates','ownsCardAction'];
 const make=new Function(...names,body+';return pinRecord;');
 const f=fixture(),world=[3,4,5],existing={key:'old',record:{name:'Existing snapshot'}};let captured;
 const current={...f.state,annotations:f.state.annotations.map(a=>({...a,label:'Accepted',start:5,end:5,boundary:5,anchor:{...a.anchor,boundary:5}}))};
 let owned=true;const env={savedAnnotationCard,props:{workspaceId:'work',annotationDocument:current,state:current},comparisons:[existing],recordPosition:{current:world},recordAnchorCoordinate:{current:102},recordProjectionContext:{current:'projection'},projectionContext:'projection',recordLocation:(_record,position)=>position,changeComparisons:value=>{captured=value;},setRecord:()=>{},setCandidates:()=>{},ownsCardAction:()=>owned};
 make(...names.map(name=>env[name]))(f.record);assert.equal(captured[0],existing);const pin=captured[1];
 assert.equal(pin.record.name,'Accepted');assert.equal(pin.record.start,105);assert.equal(pin.record.displayAnchor.start,5);assert.equal(pin.position,world);
 current.annotations=[{...current.annotations[0],label:'Later',start:6,end:6}];assert.equal(pin.record.name,'Accepted');assert.equal(pin.record.start,105);
 current.deletedAnnotations=current.annotations;current.annotations=[];captured=null;
 make(...names.map(name=>env[name]))(f.record);assert.equal(captured,null,'Deleted target cannot create an active stale comparison');
 current.annotations=current.deletedAnnotations;owned=false;make(...names.map(name=>env[name]))(f.record);assert.equal(captured,null,'Retired direct pinRecord callback cannot publish');
});

test('actual App canonical reader fences workspace, actor, replay and document ABA before Focus',async()=>{
 const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
 const f=fixture(),context={workspaceId:'work',userId:'u',historyIndex:null,generation:4,documentState:f.state,headState:f.state};
 const calls=[],errors=[],env={savedAnnotationCard,workRef:{current:{id:'work',state:f.state}},committedDraftAcceptance:{current:{historyIndex:null}},inspectionDocument:f.state,state:f.state,fail:m=>errors.push(m),navigate:async()=>{},updateView:value=>calls.push(value),sceneCardContext:context,committedSceneCardContext:{current:context},authIdentity:{current:{phase:'verified'}},statusIdentity:{current:{userId:'u'}},loadGeneration:{current:4},sceneCardLifetime:null,committedSceneCardLifetime:{current:null}};
 const make=()=>bindFocus(source,env),handlers=make();await handlers.focusSceneRecord(f.record,{resolveSaved:true});assert.equal(calls.length,1);
 for(const change of [()=>{env.workRef.current.id='other';},()=>{env.statusIdentity.current.userId='other';},()=>{env.committedDraftAcceptance.current.historyIndex=2;},()=>{env.workRef.current.state={...f.state};},()=>{env.loadGeneration.current=5;},()=>{env.authIdentity.current.phase='unknown';}]){
  change();await handlers.focusSceneRecord(f.record,{resolveSaved:true});assert.equal(calls.length,1);
  env.workRef.current={id:'work',state:f.state};env.statusIdentity.current.userId='u';env.committedDraftAcceptance.current.historyIndex=null;env.loadGeneration.current=4;env.authIdentity.current.phase='verified';
 }
 // Returning to equal values does not revive the earlier committed scope.
 env.committedSceneCardContext.current={...context};await handlers.focusSceneRecord(f.record);assert.equal(calls.length,1);assert.deepEqual(errors,[]);
 env.committedSceneCardContext.current=context;
 env.state={...f.state,genome:'hg19',chrom:'chr1'};
 const generic={id:'ordinary-source-record',kind:'Gene',domain:'reference',genome:'hg19',chrom:'other',start:102,end:105},navigations=[];
 let reject;env.navigate=target=>{navigations.push(target);env.loadGeneration.current++;return new Promise((_resolve,failure)=>{reject=failure;});};
 let next=make(),pending=next.focusSceneRecord(generic);assert.equal(navigations.length,1);assert.deepEqual(navigations[0],{chrom:'other',start:102,end:105});assert.equal(typeof reject,'function');env.statusIdentity.current.userId='other';reject(Error('Retired failure'));await pending;assert.deepEqual(errors,[]);
 env.statusIdentity.current.userId='u';env.loadGeneration.current=4;reject=undefined;next=make();pending=next.focusSceneRecord(generic);assert.equal(navigations.length,2);assert.equal(typeof reject,'function');reject(Error('Current failure'));await pending;assert.deepEqual(errors,['Current failure']);
 env.loadGeneration.current=4;reject=undefined;next=make();pending=next.focusSceneRecord(generic);assert.equal(navigations.length,3);assert.equal(typeof reject,'function');
 const issuedGeneration=env.loadGeneration.current,head=env.workRef.current.state;
 env.committedDraftAcceptance.current.historyIndex=2;env.committedSceneCardLifetime.current={};
 env.committedDraftAcceptance.current.historyIndex=null;env.committedSceneCardLifetime.current={};
 assert.equal(env.loadGeneration.current,issuedGeneration);assert.equal(env.workRef.current.state,head);
 reject(Error('Retired history ABA failure'));await pending;assert.deepEqual(errors,['Current failure']);
 assert.match(source,/const sceneCardLifetime=useMemo\(\(\)=>\(\{\}\),\[work\?\.id,user\?\.id,historyIndex\]\)/,'Stable lifetime intentionally excludes own navigation generation/preview');
});

test('actual GenomeScene direct pin authority checks committed action token and canonical document reader',async()=>{
 const source=await readFile(new URL('../src/GenomeScene.jsx',import.meta.url),'utf8');
 const body=source.slice(source.indexOf('  const ownsCardAction=()=>{'),source.indexOf('  useLayoutEffect(()=>{setRecord(null)'));
 const make=new Function('committedCardActionOwner','cardActionOwner','props',body+';return ownsCardAction;');
 const token={},documentState={},current={workspaceId:'work',userId:'u',historyIndex:null,documentState};let observed=current;
 const ref={current:token},props={workspaceId:'work',userId:'u',historyIndex:null,annotationDocument:documentState,readSceneCardContext:()=>observed};
 const owns=make(ref,token,props);assert.equal(owns(),true);
 for(const change of [null,{...current,userId:'other'},{...current,workspaceId:'other'},{...current,historyIndex:2},{...current,documentState:{}}]){observed=change;assert.equal(owns(),false);}
 observed=current;ref.current={};assert.equal(owns(),false,'Equal A values cannot revive old committed token');
});
