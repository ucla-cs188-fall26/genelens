import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
import {runAutomaticAnalysis,prepareAnalysisDraft} from '../shared/automatic-analysis.js';
import {createAutomaticResultCommands} from '../src/workspace-automatic-result-commands.js';
import {createPreparedAnnotationSubmitter} from '../src/prepared-annotation-submit.js';
import {createAnnotationProvenance} from '../shared/annotation-provenance.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {parse} from '@babel/parser';
import {actualAppInspectorSetter} from './helpers/actual-app-inspector-setter.js';
const source=await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8'),app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
const draftController=await readFile(new URL('../src/workspace-editor-controller.js',import.meta.url),'utf8'),contextStart=draftController.indexOf('export function useAutomaticDraftContext('),contextEnd=draftController.indexOf('\nexport function ',contextStart+1);
assert.ok(contextStart>=0&&contextEnd>contextStart);
// Execute the actual context serialization effect, not a hand-authored oracle.
const publishContext=Function('useLayoutEffect','declaredSourceVersion','return ('+draftController.slice(contextStart,contextEnd).replace('export function','function')+');')(effect=>effect(),declaredSourceVersion);
const selectExpression=source.split('\n').find(line=>line.includes('const select=(item,kind,')).trim().replace(/^const select=/,'').replace(/;$/,'');
function fixture({domain='project',draft=false,display={genome:'hg19',chrom:'chr2'}}={}){
 const event={id:'load',type:'load',payload:{genome:'custom',chrom:'A',start:100,sequence:'GAATTC'+'C'.repeat(24),source:'SIMULATED'}},state=applyAction(initialState(),event),work={id:'A',owner:'u',roles:{},revision:1,events:[event],state};
 const workRef={current:work},statusIdentity={current:{userId:'u'}},loadGeneration={current:4},life={},lifetime={current:life},history={current:null},calls=[];
 let inputState=state;
 if(domain==='reference')inputState={...state,genome:'hg19',chrom:'chr1',start:800,sequenceRevision:null};
 if(draft)inputState={...state,...prepareAnalysisDraft(state,null,{start:0,end:0,sequence:'TT'},'draft')};
 const result=runAutomaticAnalysis({owner:'A',state:inputState,domain,settings:{motifs:true,collection:'restriction-v1'}}),contextRef={current:null};
 publishContext({work,historyIndex:null,browsingOutsideProject:domain==='reference',sourceData:inputState,draftPending:draft,localDraft:draft?inputState:null,automaticPublicationContext:contextRef,automaticPublisher:{reconcileContext(){}}});
 const context=contextRef.current;
 const env={work,user:{id:'u'},historyIndex:null,workRef,statusIdentity,loadGeneration,readCommittedHistory:()=>history.current,isCurrentInteraction:()=>lifetime.current===life,readAutomaticContext:()=>context,displayState:display,workingStrand:'-',setSelected:value=>calls.push(['selected',value]),setPropertiesOpen:value=>calls.push(['properties',value]),frameWorkingDNA:(...args)=>calls.push(['working',...args]),updateView:value=>calls.push(['view',value]),navigate:value=>{calls.push(['navigate',value]);},fail:value=>calls.push(['error',value])};
 const commands=createAutomaticResultCommands(env),select=Function('onSelect','state','domain','result','owner','return ('+selectExpression+');')(commands.onSelect,inputState,domain,result,'A');
 const hit=result.motifs.hits[0];assert.ok(hit);
 return {state,work,env,workRef,statusIdentity,loadGeneration,lifetime,history,context,result,hit,calls,select,commands};
}

test('actual App automatic inspection hands off its overlapping panel only after owned inspector admission',()=>{
 const ast=parse(app,{sourceType:'module',plugins:['jsx']});let property;
 function visit(node){if(!node||typeof node!=='object')return;if(node.type==='VariableDeclarator'&&node.id?.name==='automaticResultCommands')property=node.init.arguments[0].properties.find(value=>value.key?.name==='setPropertiesOpen');for(const value of Object.values(node))if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}
 visit(ast);assert.ok(property,'actual App automatic command delegate');const expression=app.slice(property.value.start,property.value.end);
 for(const change of ['accepted','blocked','actor','source']){
  const f=fixture(),calls=[];
  const originalSetter=actualAppInspectorSetter({ordinarySurfaces:{isCurrent:()=>true,change:(id,value,prior,write)=>{assert.equal(id,'inspector');calls.push(['properties',value]);if(change==='blocked')return false;write(value);return true;}},propertiesOpen:false,setPresentation:()=>{},setAutomationOpen:value=>calls.push(['automatic',value]),retireSettingsDestination:()=>calls.push(['retire-settings'])});
  const delegate=Function('setPropertiesOpen','setAutomationOpen','retireSettingsDestination','return ('+expression+');')(originalSetter,value=>calls.push(['automatic',value]),()=>calls.push(['retire-settings']));
  const commands=createAutomaticResultCommands({...f.env,setPropertiesOpen:delegate}),select=Function('onSelect','state','domain','result','owner','return ('+selectExpression+');')(commands.onSelect,f.state,'project',f.result,'A');
  if(change==='actor')f.statusIdentity.current.userId='other';if(change==='source')f.workRef.current={...f.work,state:{...f.state,sequence:'T'+f.state.sequence.slice(1)}};
  select(f.hit,'Motif prediction');
  assert.deepEqual(calls,change==='accepted'?[['properties',true],['retire-settings'],['automatic',false]]:change==='blocked'?[['properties',true]]:[],change);
  assert.equal(f.calls.filter(value=>value[0]==='working').length,0,'ordinary inspection never frames or publishes DNA');
 }
});
test('actual automatic producer ordinary inspection preserves original provenance without changing browse B or view',()=>{
 const f=fixture();f.select(f.hit,'Motif prediction');assert.deepEqual(f.calls.map(c=>c[0]),['selected','properties']);const selected=f.calls[0][1];assert.equal(selected.provenance.source,f.result.source);assert.equal(selected.provenance.engine,f.result.engine);assert.deepEqual(selected.workingRange,{start:f.hit.start,end:f.hit.end});assert.equal(selected.start,100+f.hit.start);assert.equal(f.env.displayState.chrom,'chr2');assert.equal(f.workRef.current,f.work);
});
test('Ctrl canonical project frames original owned strand and exact producer interval',()=>{
 const f=fixture();f.select(f.hit,'Motif prediction',{zoom:true});assert.deepEqual(f.calls.map(c=>c[0]),['selected','properties','working']);assert.deepEqual(f.calls[2],['working',{center:103,span:36,sceneLevel:'sequence',geneView:false,camera:null,strand:'-'},{restoreTarget:false}]);
});
test('Ctrl reference honors declared same-contig frame cross-contig navigation and assembly refusal',()=>{
 for(const display of [{genome:'hg19',chrom:'chr1'},{genome:'hg19',chrom:'chr2'},{genome:'hg38',chrom:'chr1'}]){
  const f=fixture({domain:'reference',display});f.select(f.hit,'Motif prediction',{zoom:true});assert.deepEqual(f.calls.slice(0,2).map(c=>c[0]),['selected','properties']);const last=f.calls.at(-1);
  if(display.genome==='hg38'){assert.equal(last[0],'error');assert.match(last[1],/assembly/);}else if(display.chrom==='chr2')assert.deepEqual(last,['navigate',{chrom:'chr1',start:800,end:806}]);else assert.deepEqual(last,['view',{center:803,span:36,sceneLevel:'sequence',geneView:false,camera:null}]);
 }
});
test('inserted draft offsets remain inspectable but cannot frame canonical bases until actual edit acknowledgment and refresh',()=>{
 const f=fixture({draft:true});assert.equal(f.hit.start,2);f.select(f.hit,'Motif prediction');assert.deepEqual(f.calls.map(c=>c[0]),['selected','properties']);f.calls.length=0;f.select(f.hit,'Motif prediction',{zoom:true});assert.deepEqual(f.calls.map(c=>c[0]),['selected','properties','error']);assert.match(f.calls[2][1],/unsaved sequence draft/);
 const edit={id:'ack-edit',type:'edit',payload:{start:0,end:0,sequence:'TT'}},current={...f.work,revision:2,events:[...f.work.events,edit],state:applyAction(f.state,edit)};f.workRef.current=current;
 const result=runAutomaticAnalysis({owner:'A',state:current.state,domain:'project',settings:{motifs:true,collection:'restriction-v1'}});Object.assign(f.context,result.source);const commands=createAutomaticResultCommands({...f.env,work:current});const select=Function('onSelect','state','domain','result','owner','return ('+selectExpression+');')(commands.onSelect,current.state,'project',result,'A');f.calls.length=0;select(result.motifs.hits[0],'Motif prediction',{zoom:true});assert.equal(f.calls.at(-1)[0],'working');assert.equal(f.calls.at(-1)[1].center,105);
});
test('canonical ref takeover and source ABA retire old automatic commands before render',()=>{
 for(const change of ['workspace','actor','history','history-ABA','generation','load','source-ABA']){
  const f=fixture();if(change==='workspace')f.workRef.current={...f.work,id:'B'};if(change==='actor')f.statusIdentity.current.userId='v';if(change==='history')f.history.current=2;if(change==='history-ABA')f.lifetime.current={};if(change==='generation')f.loadGeneration.current++;
  if(change==='load'){const event={id:'replacement',type:'load',payload:{genome:'custom',chrom:'other',start:0,sequence:'GAATTC'}};f.workRef.current={...f.work,state:applyAction(f.state,event),revision:2,events:[...f.work.events,event]};}
  if(change==='source-ABA'){const edit={id:'edit',type:'edit',payload:{start:0,end:1,sequence:'T'}},restore={id:'restore',type:'restore',payload:{state:f.state}};f.workRef.current={...f.work,state:f.state,revision:3,events:[...f.work.events,edit,restore]};}
  f.select(f.hit,'Motif prediction');f.select(f.hit,'Motif prediction',{zoom:true});assert.deepEqual(f.calls,[],change);
 }
});
test('late reference navigation failure cannot overwrite a changed canonical source even without generation change',async()=>{
 for(const change of ['current','edit','load','source-ABA']){
  const f=fixture({domain:'reference'});let reject;const commands=createAutomaticResultCommands({...f.env,navigate:()=>{f.loadGeneration.current++;return new Promise((_,no)=>reject=no);}});
  const select=Function('onSelect','state','domain','result','owner','return ('+selectExpression+');')(commands.onSelect,{...f.state,genome:'hg19',chrom:'chr1',start:800},'reference',f.result,'A');
  const pending=select(f.hit,'Motif prediction',{zoom:true});
  if(change!=='current'){const event={id:'changed',type:change==='source-ABA'?'restore':change,payload:{}};f.workRef.current={...f.work,revision:2,events:[...f.work.events,event],state:change==='source-ABA'?f.state:{...f.state,sequence:'T'+f.state.sequence.slice(1)}};}
  reject(Error('Reference navigation failed'));await pending;assert.equal(f.calls.filter(c=>c[0]==='error').length,change==='current'?1:0,change);
 }
});
function attribute(name){const from=app.indexOf('<AutomaticAnalysis '),marker=name+'={',start=app.indexOf(marker,from);assert.ok(start>from);let depth=1,quote=null,index=start+marker.length;const begin=index;for(;index<app.length;index++){const c=app[index];if(quote){if(c==='\\'){index++;continue;}if(c===quote)quote=null;continue;}if(['"',"'",'`'].includes(c)){quote=c;continue;}if(c==='{')depth++;if(c==='}'&&!--depth)break;}assert.equal(depth,0);return app.slice(begin,index);}
test('actual App automatic save callback uses canonical prepared submitter with original payload and rejects stale authority',async()=>{
 for(const domain of ['project','reference'])for(const change of ['current','workspace','source-ABA','actor','history-ABA']){
  const f=fixture({domain}),requests=[];const submit=createPreparedAnnotationSubmitter({work:f.work,user:{id:'u'},historyIndex:null,workRef:f.workRef,statusIdentity:f.statusIdentity,loadGeneration:f.loadGeneration,navigationPreviewRef:{current:null},readCommittedHistory:()=>f.history.current,isCurrentInteraction:f.env.isCurrentInteraction,action:async(type,payload)=>{requests.push({type,payload});return {id:'saved',type,payload};}});
  const callback=Function('historyIndex','readOnlyProject','submitPreparedAnnotation','color','return ('+attribute('onAnnotate')+');')(null,false,submit,'#123456');
  const provenance=await createAnnotationProvenance({engine:f.result.engine,source:f.result.source,motifId:f.hit.name||f.hit.id}),hit={...f.hit,...(domain==='reference'?{domain,assembly:'hg19',contig:'chr1',start:800+f.hit.start,end:800+f.hit.end}:{}),provenance};
  if(change==='workspace')f.workRef.current={...f.work,id:'B'};if(change==='actor')f.statusIdentity.current.userId='v';if(change==='history-ABA')f.lifetime.current={};if(change==='source-ABA')f.workRef.current={...f.work,revision:2,events:[...f.work.events,{id:'replacement',type:'load',payload:{}}]};
  if(change==='current'){await callback(hit);assert.deepEqual(requests,[{type:'annotation',payload:{kind:'highlight',start:hit.start,end:hit.end,label:hit.name||hit.id,color:'#123456',provenance,...(domain==='reference'?{anchor:{domain:'reference',kind:'interval',assembly:'hg19',contig:'chr1',start:hit.start,end:hit.end}}:{})}}]);}else{await assert.rejects(callback(hit),/annotation context changed/);assert.deepEqual(requests,[]);}
 }
});
