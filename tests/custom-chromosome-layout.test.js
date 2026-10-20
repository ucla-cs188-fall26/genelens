import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {sceneChromosomeLayout,broadSceneFeaturePosition} from '../shared/scene-chromosome-layout.js';
import {ownsChromosomeDescriptor} from '../shared/chromosome-metadata.js';
import {initialState,applyAction} from '../shared/model.js';
import {createAnnotationManagerCommands} from '../src/workspace-annotation-manager-commands.js';
const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),scene=await readFile(new URL('../src/GenomeScene.jsx',import.meta.url),'utf8');
function attribute(source,scope,name){const anchor=source.indexOf(scope),start=source.indexOf(name+'={',anchor);assert.ok(anchor>=0&&start>anchor);let depth=1,quote=null,i=start+name.length+2;const first=i;for(;i<source.length;i++){const c=source[i];if(quote){if(c==='\\'){i++;continue;}if(c===quote)quote=null;continue;}if(['"',"'",'`'].includes(c)){quote=c;continue;}if(c==='{')depth++;if(c==='}'&&!--depth)break;}assert.equal(depth,0);return source.slice(first,i);}
function compile(expression,env){return Function(...Object.keys(env),`return (${expression});`)(...Object.values(env));}
const state=()=>applyAction(initialState(),{id:'loaded',type:'load',payload:{genome:'custom',chrom:'FASTA|actual_contig',start:100,sequence:'ACGT'.repeat(5),source:'SIMULATED'}});

test('canonical display layout keeps actual custom contig/length while reference order and object identities remain unchanged',()=>{
 const current=state(),stale=[{name:'sequence',size:90000}],layout=sceneChromosomeLayout(current,stale);assert.deepEqual(layout.displayed,[{name:current.chrom,size:20}]);assert.equal(layout.maximum,20);assert.equal(layout.rows,1);assert.deepEqual(sceneChromosomeLayout({...current,sequence:''},stale).displayed,[]);
 const reference=[{name:'chr10',size:50},{name:'chr2',size:100},{name:'chr1_alt',size:1000}],real=sceneChromosomeLayout({...current,genome:'hg38'},reference);assert.deepEqual(real.displayed,[reference[1],reference[0]]);assert.equal(real.displayed[0],reference[1]);assert.equal(real.maximum,100);
});

test('custom no-world popup projects absolute selected coordinates to local rod, reference placement unchanged',()=>{
 const current=state(),feature={genome:'custom',chrom:current.chrom,start:102,end:108};assert.deepEqual(broadSceneFeaturePosition(feature,current,[{name:'sequence',size:90000}],'genome'),[-9.799999999999999,.75,.85]);assert.deepEqual(broadSceneFeaturePosition(feature,current,[],'chromosome'),[-5.5,0,.85]);
 const reference={...current,genome:'hg38',chrom:'chr2'},chromosomes=[{name:'chr2',size:1000}];assert.deepEqual(broadSceneFeaturePosition({chrom:'chr2',start:100,end:200},reference,chromosomes,'chromosome'),[-7.7,0,.5]);assert.deepEqual(broadSceneFeaturePosition({chrom:'chr2',start:100,end:200},reference,chromosomes,'genome'),[-9.799999999999999,0,0]);
});

test('actual manager selection and resumed selection effect place custom annotation card without a pointer world anchor',()=>{
 const current=applyAction(state(),{id:'note',type:'annotation',payload:{kind:'highlight',start:2,end:8,label:'Saved annotation'}});let selected;
 const context={workspaceId:'w',userId:'u',generation:0,historyIndex:null,sourceKey:'custom-source',state:current,currentIntent:true,canAnnotate:true};
 const annotationManagerCommands=createAnnotationManagerCommands({workspaceId:'w',userId:'u',historyIndex:null,documentState:current,displayState:current,workingStrand:'+',selectionAvailable:true,readOnly:false,readContext:()=>context,isCurrentInteraction:()=>true,action:()=>assert.fail('Inspection must not mutate'),setSelected:value=>{selected=value;},setPropertiesOpen(){},setRange(){},setModal(){},frameWorkingDNA:()=>assert.fail('Ordinary manager focus must not frame'),updateView:()=>assert.fail('Ordinary manager focus must not frame'),navigate:()=>assert.fail('Local annotation must not browse'),fail:message=>assert.fail(message)});
 const focus=compile(attribute(app,'<AnnotationManagerDialog ','onFocus'),{annotationManagerCommands});focus(current.annotations[0]);assert.deepEqual([selected.start,selected.end],[102,108]);
 const begin=scene.indexOf('    const feature=props.selectedFeature;'),end=scene.indexOf('  },[props.selectedFeature]);',begin);assert.ok(begin>=0&&end>begin);assert.match(scene,/const broadFeaturePosition=feature=>broadSceneFeaturePosition\(feature,props.state,props.chromosomes,level\)/);
 for(const feature of [selected,JSON.parse(JSON.stringify(selected))])for(const level of ['genome','chromosome']){
  const props={selectedFeature:feature,state:current,chromosomes:[{name:'sequence',size:90000}],data:{tracks:[]},view:{center:110,span:20}},recordPosition={current:null},recordAnchorCoordinate={current:null};
  const environment={props,level,record:null,recordPosition,recordAnchorCoordinate,recordProjectionContext:{current:null},projectionContext:'actual-effect-harness-display',setRecord:record=>assert.equal(record,feature),setCandidates(){},broadFeaturePosition:record=>broadSceneFeaturePosition(record,props.state,props.chromosomes,level)};
  Function('env',`with(env){return (()=>{${scene.slice(begin,end)}})();}`)(environment);assert.deepEqual(recordPosition.current,level==='genome'?[-9.799999999999999,.75,.85]:[-5.5,0,.85]);assert.equal(recordAnchorCoordinate.current,105);
 }
});

test('actual custom Ctrl/wheel callback frames canonical live/replay working source without reference browse and retains reference branch',async()=>{
 const current=state(),live={...current,start:500,end:520},calls=[],env={state:current,work:{id:'w'},user:{id:'u'},workRef:{current:{id:'w',state:live}},statusIdentity:{current:{userId:'u'}},loadGeneration:{current:0},historyIndex:null,committedDraftAcceptance:{current:{historyIndex:null}},inspectionDocument:current,frameWorkingDNA:patch=>calls.push(['live',patch]),setReplayView:updater=>calls.push(['replay',updater({center:999})]),navigate:async destination=>calls.push(['browse',destination]),fail:message=>assert.fail(message)};
 const expression=attribute(app,'<GenomeScene','onChromosome');await compile(expression,env)({name:current.chrom,size:90000});assert.deepEqual(calls,[['live',{center:510,span:72,sceneLevel:'sequence',geneView:false,camera:null}]]);assert.equal(live.sequence,current.sequence);calls.length=0;
 await compile(expression,{...env,historyIndex:2,committedDraftAcceptance:{current:{historyIndex:2}}})({name:current.chrom,size:90000});assert.equal(calls[0][0],'replay');assert.equal(calls[0][1].center,110);assert.equal(calls[0][1].span,72);assert.equal(calls.some(call=>call[0]==='browse'),false);calls.length=0;
 await compile(expression,{...env,committedDraftAcceptance:{current:{historyIndex:2}}})({name:current.chrom,size:90000});assert.deepEqual(calls,[]);await compile(expression,env)({name:'different',size:20});assert.deepEqual(calls,[]);
 const retainedReplay={center:432,span:123,camera:{saved:true}},beforeReplay=JSON.stringify(retainedReplay);await compile(expression,{...env,historyIndex:1,committedDraftAcceptance:{current:{historyIndex:2}},setReplayView:updater=>{calls.push(['replay',updater(retainedReplay)]);}})({name:current.chrom,size:90000});assert.deepEqual(calls,[]);assert.equal(JSON.stringify(retainedReplay),beforeReplay);
 const descriptor={name:'chr2',size:1000},token={};
 await compile(expression,{...env,state:{...current,genome:'hg38'},ownsChromosomeDescriptor,chromosomeMetadataToken:token,chromosomeMetadataScope:{current:{assembly:'hg38',records:[descriptor],token}}})(descriptor);assert.deepEqual(calls,[['browse',{chrom:'chr2',start:0,end:1000}]]);
});

test('actual horizontal overview callback frames replay locally and rejects stale historical owners',()=>{
 const document=state(),calls=[],env={historyIndex:2,work:{id:'w'},user:{id:'u'},workRef:{current:{id:'w'}},statusIdentity:{current:{userId:'u'}},committedDraftAcceptance:{current:{historyIndex:2}},inspectionDocument:document,chromosomes:[{name:document.chrom,size:9000}],shownView:{center:110,span:200},updateView:value=>calls.push(['live',value]),setReplayView:updater=>calls.push(['replay',updater({center:999})])},expression=attribute(app,'<GenomeScene','onNavigate');compile(expression,env)(120,100);assert.deepEqual(calls,[['replay',{center:110,span:100,sceneLevel:'sequence',geneView:false,camera:null}]]);calls.length=0;compile(expression,{...env,committedDraftAcceptance:{current:{historyIndex:3}}})(110,20);assert.deepEqual(calls,[]);compile(expression,{...env,historyIndex:null})(110,20);assert.deepEqual(calls,[['live',{center:110,span:20,sceneLevel:'sequence',geneView:false}]]);
});

test('actual reference atlas callback preserves current navigation errors but ignores obsolete owner or newer intent',{timeout:30000},async()=>{
 for(const owner of ['current','workspace','actor','navigation','history','history-ABA']){
  const descriptor={name:'chr2',size:1000000},token={},lifetime={},calls=[],env={ownsChromosomeDescriptor,chromosomeMetadataToken:token,chromosomeMetadataScope:{current:{assembly:'hg38',records:[descriptor],token}},state:{genome:'hg38'},work:{id:'A'},user:{id:'u'},workRef:{current:{id:'A'}},statusIdentity:{current:{userId:'u'}},loadGeneration:{current:0},historyIndex:null,committedDraftAcceptance:{current:{historyIndex:null}},sceneCardLifetime:lifetime,committedSceneCardLifetime:{current:lifetime},fail:message=>calls.push(message)};
  let reject;env.navigate=destination=>{assert.deepEqual(destination,{chrom:'chr2',start:0,end:1000000});env.loadGeneration.current+=9;return new Promise((_,no)=>reject=no);};
  const pending=compile(attribute(app,'<GenomeScene','onChromosome'),env)(descriptor);
  if(owner==='workspace')env.workRef.current={id:'B'};
  if(owner==='actor')env.statusIdentity.current={userId:'other'};
  if(owner==='navigation')env.loadGeneration.current++;
  if(owner==='history')env.committedDraftAcceptance.current.historyIndex=2;
  if(owner==='history-ABA'){env.committedDraftAcceptance.current.historyIndex=2;env.committedSceneCardLifetime.current={};env.committedDraftAcceptance.current.historyIndex=null;env.committedSceneCardLifetime.current={};}
  reject(Error('Atlas navigation failed'));await pending;assert.deepEqual(calls,owner==='current'?['Atlas navigation failed']:[]);
 }
});
