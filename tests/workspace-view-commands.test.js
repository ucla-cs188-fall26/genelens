import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
const source=await readFile(new URL('../src/workspace-view-commands.js',import.meta.url),'utf8');
const isolated=source.replace(/from '(\.\.?\/[^']+)'/g,(_,path)=>`from ${JSON.stringify(new URL('../src/'+path,import.meta.url).href)}`).replace('  function updateView(p,{frameCoalesced=false}={}) {','  const {requestAnimationFrame,cancelAnimationFrame,setTimeout,clearTimeout,now}=environment;\n  function updateView(p,{frameCoalesced=false}={}) {').replace('Date.now()','now()');
const {createWorkspaceViewCommands,setup}=await import('data:text/javascript;base64,'+Buffer.from('let environment;export function setup(value){environment=value;}\n'+isolated).toString('base64'));

test('only actual local strand changes synchronously retire captured selection intent including ABA',()=>{
 const f=fixture(),strands=[];f.input.viewRef.current.strand='+';
 const commands=f.create({onStrandIntent:strand=>strands.push(strand)});
 commands.updateView({strand:'+'});assert.deepEqual(strands,[],'same strand is a no-op');
 commands.updateView({center:120});commands.updateView({span:50});assert.deepEqual(strands,[],'pan/zoom do not retire editor selection');
 commands.updateView({strand:'-'});assert.deepEqual(strands,['-'],'retirement precedes deferred RAF/publication');
 commands.updateView({strand:'+'});assert.deepEqual(strands,['-','+'],'strand ABA remains a newer intent');
 f.create({historyIndex:2,onStrandIntent:()=>strands.push('replay')}).updateView({strand:'-'});assert.deepEqual(strands,['-','+']);
 f.input.statusIdentity.current={userId:'retired'};commands.updateView({strand:'-'});assert.deepEqual(strands,['-','+']);
});
function fixture(){const timers=new Map(),frames=new Map(),calls=[];let id=0,time=100;const environment={now:()=>time++,requestAnimationFrame:callback=>{frames.set(++id,callback);return id;},cancelAnimationFrame:key=>frames.delete(key),setTimeout:(callback,delay)=>{timers.set(++id,{callback,delay});return id;},clearTimeout:key=>timers.delete(key)};setup(environment);const input={historyIndex:null,readOnlyProject:false,chromosomes:[{name:'chr1',size:1000}],state:{genome:'hg38',chrom:'chr1',start:0,sequence:'A'.repeat(200),end:200},range:{start:40,end:60},selected:{kind:'Selection',start:40,end:60},shownView:{center:100,span:100,rotation:.2},viewRef:{current:{center:100,span:100,rotation:.2,sceneLevel:'sequence',camera:{position:[1,2,3]}}},viewDirty:{current:false},viewFrame:{current:null},viewTimer:{current:null},gestureSamples:{current:[]},navigationPreviewRef:{current:null},setPresentation:value=>calls.push(['presentation',value]),setView:value=>calls.push(['view',value]),setReplayView:value=>calls.push(['replay',value]),action:async(...args)=>calls.push(['action',...args]),navigate:async(...args)=>calls.push(['navigate',...args]),fail:value=>calls.push(['error',value])};input.work={id:'A',state:input.state,revision:0,events:[]};input.user={id:'u'};input.workRef={current:input.work};input.statusIdentity={current:{userId:'u'}};input.loadGeneration={current:0};input.committedDraftAcceptance={current:{historyIndex:null}};input.readCommittedDraftAcceptance=()=>input.committedDraftAcceptance.current;return {input,timers,frames,calls,create:patch=>{const next={...input,...patch};input.workRef.current={...input.workRef.current,id:input.work.id,state:next.state};next.work=input.workRef.current;input.committedDraftAcceptance.current={historyIndex:next.historyIndex};return createWorkspaceViewCommands(next);},flush(){assert.equal(timers.size,1);const [key,timer]=timers.entries().next().value;timers.delete(key);assert.equal(timer.delay,350);timer.callback();},frame(){assert.equal(frames.size,1);const [key,callback]=frames.entries().next().value;frames.delete(key);callback();}};}

test('accepted view timing observes the exact object before RAF while no-op and retired commands stay silent',()=>{
 const f=fixture(),seen=[],commands=f.create({onViewIntent:(next,previous)=>{assert.equal(f.input.viewRef.current,previous);seen.push(next);}});
 commands.updateView({center:100});assert.equal(seen.length,0);commands.zoom(.5,100);assert.equal(seen.length,1);assert.equal(f.input.viewRef.current,seen[0]);assert.equal(f.calls.some(call=>call[0]==='view'),false);f.frame();assert.equal(f.calls.find(call=>call[0]==='view')[1],seen[0]);
 f.input.workRef.current={...f.input.workRef.current,id:'retired'};commands.zoom(.5,100);assert.equal(seen.length,1);
});
test('diagnostic observer failure cannot prevent the original viewer-local navigation',()=>{
 const f=fixture(),commands=f.create({readOnlyProject:true,onViewIntent:()=>{throw Error('diagnostics only');}});commands.zoom(.5,100);assert.equal(f.input.viewRef.current.span,50);assert.equal(f.calls.some(call=>call[0]==='view'),true);assert.equal(f.calls.some(call=>call[0]==='action'),false);
});

test('real view factory is inert and preserves one RAF, trailing350ms sample path and captured action owner',()=>{
 const f=fixture(),commands=f.create();assert.equal(f.calls.length,0);commands.updateView({center:120});commands.updateView({center:130});assert.equal(f.frames.size,1);assert.equal(f.timers.size,1);assert.equal(f.input.gestureSamples.current.length,3);assert.equal(f.input.viewDirty.current,true);const latest=f.input.viewRef.current;f.frame();assert.equal(f.calls.at(-1)[1],latest);assert.equal(f.input.viewFrame.current,null);const other=[];f.create({action:async(...args)=>other.push(args)});f.flush();const saved=f.calls.find(c=>c[0]==='action');assert.equal(saved[1],'view');assert.equal(saved[2].center,130);assert.deepEqual(saved[2].samples.map(s=>s.center),[100,120,130]);assert.deepEqual(f.input.gestureSamples.current,[]);assert.equal(other.length,0);
});
test('unchanged or clamped no-op camera requests schedule no frame timer sample or view action',()=>{
 const f=fixture(),commands=f.create();commands.updateView({center:100,span:100});commands.zoom(1);commands.panGenome(0,f.input.viewRef.current.camera);
 assert.deepEqual(f.calls,[]);assert.equal(f.frames.size,0);assert.equal(f.timers.size,0);assert.deepEqual(f.input.gestureSamples.current,[]);assert.equal(f.input.viewDirty.current,false);
 f.input.viewRef.current={...f.input.viewRef.current,center:50};commands.updateView({center:-100});assert.equal(f.timers.size,0,'clamping cannot create an identical view transaction');
 commands.updateView({center:100});const timer=f.input.viewTimer.current,samples=f.input.gestureSamples.current.length;commands.updateView({center:100});assert.equal(f.input.viewTimer.current,timer);assert.equal(f.input.gestureSamples.current.length,samples,'no-op must not extend an active gesture');
});

test('real view command preserves all256 samples and full chunk flush rather than truncating gestures',()=>{
 const f=fixture(),commands=f.create();for(let n=1;n<=255;n++)commands.updateView({center:100+n});assert.equal(f.calls.filter(c=>c[0]==='action').length,1);assert.equal(f.calls.find(c=>c[0]==='action')[2].samples.length,256);assert.equal(f.timers.size,0);assert.equal(f.frames.size,1);commands.updateView({center:400});assert.equal(f.input.gestureSamples.current.length,2);f.flush();assert.equal(f.calls.filter(c=>c[0]==='action').at(-1)[2].samples.length,2);
});

test('real view command keeps replay barrier, local presentation split and read-only preview camera semantics',()=>{
 const f=fixture();f.create({historyIndex:0}).updateView({center:200,dockOpen:true});assert.equal(f.calls.length,0);const commands=f.create();commands.updateView({dockOpen:true});assert.deepEqual(f.calls,[['presentation',{dockOpen:true}]]);assert.equal(f.timers.size,0);f.input.navigationPreviewRef.current={generation:1};f.create({readOnlyProject:true}).updateView({center:200,span:1});assert.equal(f.input.viewRef.current.center,200);assert.equal(f.input.viewRef.current.span,1);assert.equal(f.input.viewDirty.current,true);assert.equal(f.timers.size,0);assert.equal(f.frames.size,0);assert.equal(f.calls.at(-1)[0],'view');
});

test('real view command retains span/locus/camera clamps and reset-head-on uses same path',()=>{
 const f=fixture(),commands=f.create();commands.updateView({center:-500,span:1,sceneLevel:'chromosome'});assert.equal(f.input.viewRef.current.span,12);assert.equal(f.input.viewRef.current.center,6);assert.equal(f.input.viewRef.current.camera,null);commands.updateView({center:99999,span:100});assert.equal(f.input.viewRef.current.center,950);commands.updateView({span:5e9});assert.equal(f.input.viewRef.current.span,4e9);commands.resetHeadOn();assert.equal(f.input.viewRef.current.rotation,0);assert.equal(f.input.viewRef.current.camera,null);assert.equal(f.frames.size,1);
});

test('real zoom preserves explicit hover anchor over fallback local selection and genome threshold',()=>{
 const f=fixture(),commands=f.create();commands.zoom(.5);assert.equal(f.input.viewRef.current.center,75);assert.equal(f.input.viewRef.current.span,50);f.input.viewRef.current={center:100,span:100};commands.zoom(.5,150);assert.equal(f.input.viewRef.current.center,125);assert.equal(f.input.viewRef.current.span,50);const broad=f.create({chromosomes:[{name:'chr1',size:10000000}]});f.input.viewRef.current={center:10000000,span:10000000};broad.zoom(2,10000000);assert.equal(f.input.viewRef.current.sceneLevel,'genome');
});

test('real pan and pinch adapters preserve custom bounds, replay locality and current-chromosome-only replay',async()=>{
 const f=fixture(),custom=f.create({state:{...f.input.state,genome:'custom',start:1000,sequence:'A'.repeat(200)},chromosomes:[{name:'chr1',size:2000}]});f.input.viewRef.current={center:1100,span:100};custom.panGenome(9999,{position:[1,2,3]});assert.equal(f.input.viewRef.current.center,1150);assert.deepEqual(f.input.viewRef.current.camera,{position:[1,2,3]});const replay=f.create({historyIndex:4});replay.pinchView({span:100,center:-50});assert.equal(f.calls.at(-1)[0],'replay');assert.equal(f.calls.at(-1)[1].center,50);const before=f.calls.length;await replay.pinchChromosome({name:'chr2',size:1000000},500000);assert.equal(f.calls.length,before);await replay.pinchChromosome({name:'chr1',size:1000000},500000);assert.deepEqual(f.calls.at(-1),['replay',{...f.input.shownView,center:500000,span:100000,sceneLevel:'sequence'}]);assert.equal(f.calls.some(c=>c[0]==='navigate'),false);await f.create().pinchChromosome({name:'chr2',size:1000000},500000);assert.deepEqual(f.calls.at(-1),['navigate',{chrom:'chr2',start:450000,end:550000}]);
});

test('real chromosome pinch retains navigation error reporting',async()=>{
 const f=fixture();await f.create({navigate:async()=>{throw Error('navigation failed');}}).pinchChromosome({name:'chr2',size:1000000},500000);assert.deepEqual(f.calls,[['error','navigation failed']]);
});

test('real reference pinch captures actual navigate generation and suppresses obsolete workspace actor or navigation rejection',{timeout:30000},async()=>{
 for(const owner of ['current','workspace','actor','navigation','history']){const f=fixture();let reject;const commands=f.create({navigate:()=>{f.input.loadGeneration.current+=7;return new Promise((_,no)=>reject=no);}}),pending=commands.pinchChromosome({name:'chr2',size:1000000},500000);assert.equal(f.input.loadGeneration.current,7);if(owner==='workspace')f.input.workRef.current={id:'B'};if(owner==='actor')f.input.statusIdentity.current={userId:'other'};if(owner==='navigation')f.input.loadGeneration.current++;if(owner==='history')f.input.committedDraftAcceptance.current.historyIndex=2;reject(Error('Pinch navigation failed'));await pending;assert.deepEqual(f.calls,owner==='current'?[['error','Pinch navigation failed']]:[]);}
});

test('custom view commands ignore stale metadata and keep nonzero-origin padding centered through pan zoom and pinch',async()=>{
 const f=fixture(),state={...f.input.state,genome:'custom',chrom:'local',start:1000,end:1200,sequence:'A'.repeat(200)},commands=f.create({state,chromosomes:[{name:'local',size:200}]});f.input.viewRef.current={center:1100,span:100,camera:{saved:true}};
 commands.panGenome(9999,{saved:true});assert.equal(f.input.viewRef.current.center,1150);commands.updateView({center:-999,span:500});assert.equal(f.input.viewRef.current.center,1100);assert.equal(f.input.viewRef.current.span,500);assert.deepEqual(f.input.viewRef.current.camera,{saved:true});commands.zoom(.5,1100);assert.equal(f.input.viewRef.current.center,1100);commands.pinchView({span:40,center:99999});assert.equal(f.input.viewRef.current.center,1180);await commands.pinchChromosome({name:'local',size:99999},50);assert.equal(f.input.viewRef.current.center,1100);assert.equal(f.calls.some(call=>call[0]==='navigate'),false);
 const replay=f.create({state,historyIndex:2,chromosomes:[{name:'local',size:200}]});replay.pinchView({span:500,center:9999});assert.equal(f.calls.at(-1)[1].center,1100);await replay.pinchChromosome({name:'local',size:200},50);assert.equal(f.calls.at(-1)[1].center,1100);assert.equal(f.calls.some(call=>call[0]==='navigate'),false);
});

test('empty custom source stays at origin with minimum span without reference navigation',async()=>{
 const f=fixture(),state={...f.input.state,genome:'custom',start:321,sequence:'',end:321},commands=f.create({state});commands.updateView({span:1,center:900});assert.equal(f.input.viewRef.current.center,321);assert.equal(f.input.viewRef.current.span,12);commands.pinchView({span:100,center:-9});assert.equal(f.input.viewRef.current.center,321);await commands.pinchChromosome({name:state.chrom,size:1000},500);assert.equal(f.input.viewRef.current.center,321);assert.equal(f.calls.some(call=>call[0]==='navigate'),false);
});

test('custom atlas pinch translates interior local coordinates once for long live and replay sources',async()=>{
 const f=fixture(),state={...f.input.state,genome:'custom',chrom:'long',start:1000000,end:1300000,sequence:'A'.repeat(300000)},commands=f.create({state,chromosomes:[{name:'long',size:9}]});await commands.pinchChromosome({name:'long',size:9},150000);assert.equal(f.input.viewRef.current.center,1150000);assert.equal(f.input.viewRef.current.span,100000);const replay=f.create({state,historyIndex:2});await replay.pinchChromosome({name:'long',size:9},150000);assert.equal(f.calls.at(-1)[0],'replay');assert.equal(f.calls.at(-1)[1].center,1150000);assert.equal(f.calls.at(-1)[1].span,100000);const count=f.calls.length,before={...f.input.viewRef.current};await replay.pinchChromosome({name:'other',size:300000},150000);await commands.pinchChromosome({name:'other',size:300000},150000);assert.equal(f.calls.length,count);assert.deepEqual(f.input.viewRef.current,before);assert.equal(f.calls.some(call=>call[0]==='navigate'),false);
});

test('App retains init after read-only owner and original zoom assignment/listener/cleanup positions',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),init=app.indexOf('=createWorkspaceViewCommands('),owner=app.indexOf('  const readOnlyProject ='),wheel=app.indexOf('  const viewportWheel=useViewportWheel(');assert.ok(owner<init&&init<wheel);assert.match(app,/onGenomicPan=\{panGenome\}/);assert.match(app,/onPinchView=\{pinchView\}/);assert.match(app,/onPinchChromosome=\{pinchChromosome\}/);assert.match(await readFile(new URL('../src/use-viewport-wheel.js',import.meta.url),'utf8'),/clearTimeout\(viewTimer.current\);\s*cancelAnimationFrame\(viewFrame.current\)/);assert.match(await readFile(new URL('../src/viewer-wheel-controller.js',import.meta.url),'utf8'),/element.addEventListener\('wheel',wheel,\{passive:false\}\)/);assert.match(await readFile(new URL('../src/viewer-wheel-controller.js',import.meta.url),'utf8'),/element.removeEventListener\('wheel',wheel\)/);assert.doesNotMatch(source,/useState|useRef|useEffect|useMemo|useCallback/);assert.doesNotMatch(app,/function (updateView|zoom|resetHeadOn)\(/);
});

test('retained camera timer cannot consume a new workspace samples or send old camera to its current workspace',()=>{
 const f=fixture(),commands=f.create();commands.updateView({center:125});const old=[...f.timers.values()][0].callback;
 f.input.workRef.current={id:'B',state:{...f.input.state,chrom:'chr2'}};f.input.loadGeneration.current++;const samples=[{time:500,center:700,span:80}];f.input.gestureSamples.current=samples;f.input.viewRef.current={center:700,span:80};
 old();assert.equal(f.input.gestureSamples.current,samples);assert.deepEqual(f.input.viewRef.current,{center:700,span:80});assert.equal(f.calls.some(call=>call[0]==='action'),false);commands.updateView({center:100,dockOpen:true});assert.equal(f.calls.length,0);assert.equal(f.input.gestureSamples.current,samples);
});

test('a canceled same-owner timer cannot flush replacement samples before the current trailing timer',()=>{
 const f=fixture(),commands=f.create();commands.updateView({center:120});const old=[...f.timers.values()][0].callback;commands.updateView({center:140});const handle=f.input.viewTimer.current,samples=f.input.gestureSamples.current;
 old();assert.equal(f.input.viewTimer.current,handle);assert.equal(f.input.gestureSamples.current,samples);assert.equal(f.calls.some(call=>call[0]==='action'),false);f.flush();assert.equal(f.calls.filter(call=>call[0]==='action').length,1);assert.deepEqual(f.calls.find(call=>call[0]==='action')[2].samples.map(sample=>sample.center),[100,120,140]);
});

test('retained live camera callbacks and timer refuse actor replay navigation and biological source retirement',()=>{
 for(const change of [f=>{f.input.statusIdentity.current={userId:'other'};},f=>{f.input.committedDraftAcceptance.current.historyIndex=2;},f=>{f.input.loadGeneration.current++;},f=>{f.input.workRef.current={...f.input.workRef.current,owner:'other',roles:{u:'viewer'}};},f=>{f.input.workRef.current={...f.input.workRef.current,state:{...f.input.state,sequence:'T'.repeat(200)}};}]){
  const f=fixture(),commands=f.create();commands.updateView({center:120});const old=[...f.timers.values()][0].callback,samples=f.input.gestureSamples.current,view=f.input.viewRef.current;change(f);old();commands.updateView({center:180,dockOpen:true});commands.zoom(.5);commands.panGenome(10);commands.pinchView({span:40,center:100});assert.equal(f.input.gestureSamples.current,samples);assert.equal(f.input.viewRef.current,view);assert.equal(f.calls.length,0);
 }
});

test('retained custom replay pinch cannot replace a newer replay revision pose',async()=>{
 const f=fixture(),state={...f.input.state,genome:'custom',start:1000},old=f.create({state,historyIndex:1});f.input.committedDraftAcceptance.current.historyIndex=2;old.pinchView({span:40,center:1100});await old.pinchChromosome({name:state.chrom,size:200},100);assert.deepEqual(f.calls,[]);
 const current=f.create({state,historyIndex:2});current.pinchView({span:40,center:1100});assert.equal(f.calls.length,1);assert.equal(f.calls[0][0],'replay');assert.equal(f.calls[0][1].center,1100);assert.equal(f.calls.some(call=>call[0]==='action'||call[0]==='navigate'),false);
});

test('ordinary view-only rerenders preserve current camera gestures and 350ms sample delivery',()=>{
 const f=fixture(),commands=f.create();f.input.workRef.current={...f.input.workRef.current,revision:9,events:Array.from({length:9},(_,index)=>({id:'view-'+index,type:'view'})),state:{...f.input.state,view:{center:150,span:100}}};commands.updateView({center:130});f.flush();assert.equal(f.calls.filter(call=>call[0]==='action').length,1);assert.equal(f.calls.find(call=>call[0]==='action')[2].center,130);
});

test('fresh viewer can browse local camera while canonical working source remains a different construct',()=>{
 const f=fixture(),working={...f.input.work,owner:'other',roles:{u:'viewer'},state:f.input.state};f.input.workRef.current=working;
 const commands=createWorkspaceViewCommands({...f.input,work:working,readOnlyProject:true,state:{...f.input.state,genome:'hg19',chrom:'chr2',start:500,sequence:'T'.repeat(100),browsingReference:true}});commands.updateView({center:550,span:80});assert.equal(f.input.viewRef.current.center,550);assert.equal(f.calls.at(-1)[0],'view');assert.equal(f.calls.some(call=>call[0]==='action'),false);assert.equal(f.timers.size,0);assert.equal(f.input.workRef.current.state,f.input.state);
});

test('restored identical source cannot revive an old camera timer after source event ABA',()=>{
 const f=fixture(),commands=f.create();commands.updateView({center:130});const old=[...f.timers.values()][0].callback,samples=[{time:800,center:100,span:60}];f.input.workRef.current={...f.input.workRef.current,revision:2,events:[{id:'edit',type:'edit'},{id:'restore',type:'restore'}]};f.input.gestureSamples.current=samples;old();commands.updateView({center:150});assert.equal(f.input.gestureSamples.current,samples);assert.equal(f.calls.length,0);
});

test('fresh historical camera commands use displayed historical geometry without replacing the distinct canonical head',async()=>{
 const f=fixture(),load={id:'historical-load',revision:1,userId:'u',type:'load',payload:{genome:'custom',chrom:'historical-H',start:1000,sequence:'ACGT'.repeat(50),source:'SIMULATED',tracks:[]}},replacement={id:'head-load',revision:2,userId:'u',type:'load',payload:{genome:'custom',chrom:'current-A',start:9000,sequence:'T'.repeat(80),source:'SIMULATED',tracks:[]}};
 const historical=applyAction(initialState(),load),head=applyAction(historical,replacement),work={id:'A',owner:'u',revision:2,events:[load,replacement],state:head};
 f.input.workRef.current=work;f.input.committedDraftAcceptance.current={historyIndex:1};const shownView={...historical.view,center:1100,span:100,sceneLevel:'chromosome',camera:{position:[2,3,4]}},liveView=f.input.viewRef.current,samples=f.input.gestureSamples.current;
 // Bypass fixture.create: App supplies work.state=head while state is replay.
 const commands=createWorkspaceViewCommands({...f.input,work,state:historical,shownView,historyIndex:1});
 commands.pinchView({center:1090,span:60});assert.equal(f.calls.length,1);assert.deepEqual(f.calls[0],['replay',{...shownView,center:1090,span:60,sceneLevel:'sequence'}]);
 await commands.pinchChromosome({name:'historical-H',size:200},150);assert.equal(f.calls.length,2);assert.equal(f.calls[1][0],'replay');assert.equal(f.calls[1][1].center,1100);assert.equal(f.calls[1][1].span,200);assert.equal(f.calls[1][1].sceneLevel,'sequence');
 assert.equal(f.input.workRef.current,work);assert.equal(work.state,head);assert.equal(head.chrom,'current-A');assert.equal(historical.chrom,'historical-H');assert.notEqual(head.sequence,historical.sequence);assert.equal(f.input.viewRef.current,liveView);assert.equal(f.input.gestureSamples.current,samples);assert.equal(f.timers.size,0);assert.equal(f.frames.size,0);assert.equal(f.calls.some(call=>['action','navigate','presentation','view','error'].includes(call[0])),false);
 const prior=f.calls.length;f.input.committedDraftAcceptance.current={historyIndex:0};commands.pinchView({center:1050,span:30});await commands.pinchChromosome({name:'historical-H',size:200},40);commands.updateView({center:1050,dockOpen:true});assert.equal(f.calls.length,prior);assert.equal(f.input.workRef.current,work);assert.equal(f.input.viewRef.current,liveView);assert.equal(f.input.gestureSamples.current,samples);
});

 test('already frame-coalesced keyboard view commits without a second RAF and retains original durable samples',()=>{
 const f=fixture(),commands=f.create();commands.updateView({center:120});assert.equal(f.frames.size,1);commands.pinchView({center:130,span:100},{frameCoalesced:true});assert.equal(f.frames.size,0);assert.equal(f.input.viewFrame.current,null);assert.equal(f.calls.at(-1)[0],'view');assert.equal(f.calls.at(-1)[1].center,130);assert.equal(f.input.gestureSamples.current.length,3);assert.equal(f.timers.size,1);
 const before=f.calls.length;f.input.statusIdentity.current={userId:'retired'};commands.pinchView({center:140,span:100},{frameCoalesced:true});assert.equal(f.calls.length,before);
 });


test('actual App pending browse camera stays local then finishNavigation drains only the latest view',async()=>{
 const {createWorkspaceNavigation}=await import('../src/workspace-navigation.js'),{browsingState}=await import('../shared/browsing.js');
 const f=fixture(),canonical=f.input.workRef.current;
 f.input.loadGeneration.current=1;
 const preview={workspaceId:'A',generation:1,state:{...canonical.state,annotations:[],browseLocation:{genome:'hg38',chrom:'chr2',start:100,end:300},view:{center:200,span:200,sceneLevel:'sequence'}}};
 f.input.navigationPreviewRef.current=preview;f.input.viewRef.current=preview.state.view;
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),readonlyExpression=app.match(/const readOnlyProject = ([^;]+);/);assert.ok(readonlyExpression);
 const actualReadOnly=new Function('authPhase','navigationPreview','viewerProject',`return ${readonlyExpression[1]};`)('verified',preview,false);assert.equal(actualReadOnly,true);
 const target=browsingState(preview.state),commands=createWorkspaceViewCommands({...f.input,readOnlyProject:actualReadOnly,state:target,displayedNavigationPreview:preview,chromosomes:[{name:'chr2',size:1000}]});
 commands.pinchView({center:220,span:100});commands.pinchView({center:230,span:72});
 assert.equal(f.input.viewRef.current.center,230);assert.equal(f.input.viewDirty.current,true);
 assert.equal(f.input.workRef.current,canonical,'pending camera never replaces canonical science');
 assert.equal(f.timers.size,0,'no VIEW flush timer may target the old canonical head');
 assert.equal(f.frames.size,0,'preview camera uses existing immediate local-view publication');
 assert.equal(f.calls.some(([kind])=>kind==='action'),false);
 const latest=f.input.viewRef.current;
 f.input.workRef.current={...canonical,state:preview.state};
 const navigation=createWorkspaceNavigation({...f.input,state:target,workingTargets:{current:new Map()},setNavigationPreview(){},setBusy(){},setLocalBrowse(){},setSelected(){},setRange(){},setStream(){},setHover(){},setLensOpen(){}});
 navigation.finishNavigation(1);
 assert.equal(f.input.navigationPreviewRef.current,null);
 assert.deepEqual(f.calls.filter(([kind])=>kind==='action'),[['action','view',latest]],'only accepted navigation drains the newest local camera');
});


test('pending camera cancels old scheduled publication and stale generations cannot post into target',()=>{
 const f=fixture(),old=f.create();old.updateView({center:120});
 const oldTimer=[...f.timers.values()][0].callback,oldFrame=[...f.frames.values()][0];
 f.input.loadGeneration.current=1;
 const preview={workspaceId:'A',generation:1,state:f.input.state};f.input.navigationPreviewRef.current=preview;
 const commands=createWorkspaceViewCommands({...f.input,readOnlyProject:true,displayedNavigationPreview:preview});
 commands.updateView({center:150,span:72});const latest=f.input.viewRef.current;
 assert.equal(f.timers.size,0);assert.equal(f.frames.size,0);assert.deepEqual(f.input.gestureSamples.current,[]);
 oldTimer();oldFrame();old.updateView({center:199});
 assert.equal(f.input.viewRef.current,latest);assert.equal(f.calls.some(([kind])=>kind==='action'),false);
 assert.equal(f.calls.filter(([kind])=>kind==='view').every(([,value])=>value===latest),true);
});

test('pending local camera rejects replaced preview actor workspace generation and history owners',()=>{
 for(const change of [f=>{f.input.navigationPreviewRef.current={...f.input.navigationPreviewRef.current};},f=>{f.input.statusIdentity.current={userId:'B'};},f=>{f.input.workRef.current={...f.input.workRef.current,id:'B'};},f=>{f.input.loadGeneration.current++;},f=>{f.input.committedDraftAcceptance.current={historyIndex:1};}]){
  const f=fixture(),preview={workspaceId:'A',generation:0,state:f.input.state};f.input.navigationPreviewRef.current=preview;
  const commands=createWorkspaceViewCommands({...f.input,readOnlyProject:true,displayedNavigationPreview:preview}),original=f.input.viewRef.current;change(f);commands.updateView({center:150,span:72});
  assert.equal(f.input.viewRef.current,original);assert.equal(f.calls.length,0);assert.equal(f.frames.size,0);assert.equal(f.timers.size,0);
 }
});

test('failed original navigation resets pending local camera without VIEW publication',async()=>{
 const {createWorkspaceNavigation}=await import('../src/workspace-navigation.js'),f=fixture(),preview={workspaceId:'A',generation:0,state:f.input.state};f.input.navigationPreviewRef.current=preview;
 const commands=createWorkspaceViewCommands({...f.input,readOnlyProject:true,displayedNavigationPreview:preview});commands.updateView({center:150,span:72});
 const canonical=f.input.workRef.current;canonical.state={...canonical.state,view:{center:100,span:100}};
 const navigation=createWorkspaceNavigation({...f.input,workingTargets:{current:new Map()},setNavigationPreview(){},setBusy(){}});navigation.finishNavigation(0,true);
 assert.equal(f.input.viewRef.current,canonical.state.view);assert.equal(f.input.viewDirty.current,false);assert.equal(f.calls.some(([kind])=>kind==='action'),false);
});

test('actual App camera admission remains available during loading while authentication and graphics guards remain',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),start=app.indexOf('const viewerNavigation=useWorkspaceViewerNavigation('),slice=app.slice(start,app.indexOf('const graphicalSelection=',start));
 const expression=slice.match(/enabled:([^,]+),/);assert.ok(expression);
 const enabled=new Function('work','authPhase','graphicsLost','busy','navigationPreview',`return ${expression[1]};`);
 assert.equal(enabled({},'verified',false,'Reading saved workspace',{}),true);
 assert.equal(enabled(null,'verified',false,'',null),false);assert.equal(enabled({},'pending',false,'',null),false);assert.equal(enabled({},'verified',true,'',null),false);
});
