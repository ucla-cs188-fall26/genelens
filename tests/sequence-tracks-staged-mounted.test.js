import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,forwardRef,useLayoutEffect,useRef} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {projectIntervals,projectSignal,signalMaximum,isSignalTrack} from '../src/track-projection.js';
import {evidenceOverlaps} from '../shared/evidence-boundary.js';
import {createEvidenceDependencySource,EVIDENCE_DEPENDENCY_SOURCE} from '../shared/evidence-selected-source.js';
import {createEvidenceResourceLedger} from '../shared/evidence-resource-ledger.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';

const require=createRequire(import.meta.url);let fixtureSerial=0;
function scheduler(){let serial=0;const tasks=new Map();return {schedule:fn=>{tasks.set(++serial,fn);return serial;},cancel:id=>tasks.delete(id),get size(){return tasks.size;},step(){const entry=tasks.entries().next().value;if(entry){tasks.delete(entry[0]);entry[1]();}},async drain(){let count=0;while(tasks.size){assert.ok(++count<10000);await act(async()=>this.step());}}};}
async function mounted(run){
 const prior={window:globalThis.window,IS_REACT_ACT_ENVIRONMENT:globalThis.IS_REACT_ACT_ENVIRONMENT,__stagedHost:globalThis.__stagedHost},nodes=new Set(),clock=scheduler();let root;
 const Host=forwardRef(function Host({tag,...props},ref){const stable=useRef(null);if(!stable.current)stable.current=Object.assign(new EventTarget(),{tagName:tag,style:{},setAttribute(){},removeAttribute(){},getBoundingClientRect:()=>({left:0,width:1000}),querySelector:()=>null});const node=stable.current;node.props=props;
  useLayoutEffect(()=>{nodes.add(node);return()=>nodes.delete(node);},[]);
  useLayoutEffect(()=>{if(typeof ref==='function')ref(node);else if(ref)ref.current=node;return()=>{if(typeof ref==='function')ref(null);else if(ref)ref.current=null;};},[ref]);return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));});
 globalThis.window=new EventTarget();globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.__stagedHost=(tag,props,...children)=>React.createElement(typeof tag==='string'?Host:tag,typeof tag==='string'?{tag,...props}:props,...children);
 try{
  const url=new URL('../src/SequenceTracks.jsx',import.meta.url);let source=await readFile(url,'utf8');source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`);source+='\nconst capture=globalThis.__stagedHost;';
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture',jsxFragment:'React.Fragment'}),Component=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#fixture-'+(++fixtureSerial))).default;
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const track={id:'source',kind:'custom',label:'Source',features:[{id:'one',name:'One',start:10,end:20}]},state={genome:'custom',chrom:'construct',start:0,sequence:'A'.repeat(1000),annotations:[],overlays:{}},selected=[];
  let props={workspaceId:'workspace',userId:'A',state,data:{...state,tracks:[track]},view:{center:50,span:100},peers:[],onSelect:record=>selected.push(record),onHover(){},onRange(){},onZoom(){},projectionScheduler:clock};
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Component,props)));};
  const marks=()=>[...nodes].filter(node=>node.props.className==='track-feature');
  const pending=()=>[...nodes].filter(node=>node.props['data-projection-status']==='pending');
  await render({});await run({clock,render,marks,pending,selected,track,state,nodes,get props(){return props;},unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());for(const[key,value]of Object.entries(prior)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
}

test('actual SequenceTracks exposes pending shells until final projection then retires stale inspection callbacks',()=>mounted(async f=>{
 assert.equal(f.pending().length,1);assert.equal(f.marks().length,0);assert.equal(f.clock.size,1);
 await f.clock.drain();assert.equal(f.pending().length,0);assert.equal(f.marks().length,1);
 const old=f.marks()[0].props.onClick;await act(async()=>old({ctrlKey:false}));assert.equal(f.selected.length,1);
 await f.render({view:{center:550,span:100}});assert.equal(f.pending().length,1);assert.equal(f.marks().length,0);await act(async()=>old({ctrlKey:false}));assert.equal(f.selected.length,1);
 await f.clock.drain();assert.equal(f.marks().length,0);
}));

test('actual unfrozen producer snapshots support hover reuse, source/actor ABA and bounded unmount cleanup',()=>mounted(async f=>{
 assert.equal(Object.isFrozen(f.track),false);await f.clock.drain();assert.equal(f.marks().length,1);
 await f.render({peers:[],selectedRange:{start:1,end:2},onHover(){}});assert.equal(f.clock.size,0);assert.equal(f.marks().length,1);
 const old=f.marks()[0].props.onClick;await f.render({userId:'B'});assert.equal(f.marks().length,0);assert.equal(f.clock.size,1);await f.render({userId:'A'});await act(async()=>old({}));assert.equal(f.selected.length,0);assert.equal(f.clock.size,1);
 await f.unmount();assert.equal(f.clock.size,0);
}));

test('staged complete output equals original projections with exact occurrences and no partial publication',async()=>{
 const {startTrackProjection}=await import('../src/staged-track-projection.js'),clock=scheduler(),publications=[];
 const duplicate={id:'same',start:3,end:7,value:0},features=Array.from({length:160},(_,i)=>({id:'f'+i,start:i,end:i+3,value:i%9?i:null}));features.splice(3,0,duplicate,duplicate);
 const tracks=[{id:'signal',kind:'conservation',features},{id:'intervals',kind:'custom',features}];
 const expected=new Map(tracks.map(track=>{const visible=track.features.filter(feature=>evidenceOverlaps(feature,0,200,undefined)),signal=isSignalTrack(track),projected=signal?projectSignal(visible,0,200,140):projectIntervals(visible,0,200,140,{sourceEnd:undefined});return [track.id,{signal,visible,displayed:projected.length>300?projected.slice(0,300):projected,overflow:Math.max(0,projected.length-300),maximum:signalMaximum(track.features,track)}];}));
 const lease=startTrackProjection({tracks,min:0,max:200,isCurrent:()=>true,scheduler:clock,workQuantum:8,onResult:value=>publications.push(value),onError:error=>{throw error;}});
 assert.equal(publications.length,0);assert.equal(clock.size,1);clock.step();assert.equal(publications.length,0);await clock.drain();assert.equal(publications.length,1);assert.deepEqual(publications[0],expected);assert.equal(publications[0].get('signal').visible[3],duplicate);assert.equal(publications[0].get('signal').visible[4],duplicate);lease.cancel();assert.equal(clock.size,0);
});

test('runner cancellation and input error publish no partial bundle and release their only scheduled continuation',async()=>{
 const {startTrackProjection}=await import('../src/staged-track-projection.js');
 for(const kind of ['custom','conservation'])for(const turns of [0,1,2,10,30,90,160,300]){
  const clock=scheduler(),results=[],errors=[];let current=true;
  const lease=startTrackProjection({tracks:[{id:'dense',kind,features:Array.from({length:300},(_,i)=>({start:i,end:i+4,value:i}))}],min:0,max:400,isCurrent:()=>current,scheduler:clock,workQuantum:4,onResult:value=>results.push(value),onError:error=>errors.push(error)});
  for(let index=0;index<turns;index++){assert.equal(clock.size,1);clock.step();}
  current=false;clock.step();assert.equal(clock.size,0);assert.deepEqual(results,[]);assert.deepEqual(errors,[]);lease.cancel();
 }
 const clock=scheduler(),results=[],errors=[];
 startTrackProjection({tracks:[{id:'good',kind:'custom',features:[]},{id:'bad',kind:'custom',features:[null]}],min:0,max:10,isCurrent:()=>true,scheduler:clock,onResult:value=>results.push(value),onError:error=>errors.push(error)});
 await clock.drain();assert.equal(results.length,0);assert.equal(errors.length,1);assert.equal(clock.size,0);
});

test('actual consumer source replacement hides stale rows before scheduled completion and never adopts an aborted bundle',()=>mounted(async f=>{
 await f.clock.drain();const old=f.marks()[0].props.onClick;
 const nextTrack={...f.track,features:[{id:'two',name:'Two',start:30,end:40}]};
 await f.render({data:{...f.props.data,tracks:[nextTrack]}});assert.equal(f.marks().length,0);assert.equal(f.pending().length,1);
 f.clock.step();await f.render({data:{...f.props.data,tracks:[{...nextTrack,features:[]}]}});await f.clock.drain();assert.equal(f.marks().length,0);assert.equal(f.pending().length,0);await act(async()=>old({}));assert.equal(f.selected.length,0);
}));

test('retired literal scheduled callback and synchronous scheduler cannot publish or recursively drain',async()=>{
 const {startTrackProjection}=await import('../src/staged-track-projection.js'),results=[],errors=[];let callback,cancelled=0;
 const scheduler={schedule:fn=>{callback=fn;return 1;},cancel:()=>cancelled++};
 const lease=startTrackProjection({tracks:[],min:0,max:10,isCurrent:()=>true,scheduler,onResult:value=>results.push(value),onError:error=>errors.push(error)});lease.cancel();callback();assert.equal(cancelled,1);assert.deepEqual(results,[]);assert.deepEqual(errors,[]);
 startTrackProjection({tracks:[],min:0,max:10,isCurrent:()=>true,scheduler:{schedule:fn=>{fn();return 2;},cancel:()=>cancelled++},onResult:value=>results.push(value),onError:error=>errors.push(error)});assert.equal(cancelled,2);assert.equal(results.length,0);assert.match(errors[0].message,/must defer/);
});

test('actual staged 2D pointer and keyboard selection retain registered source token and original scientific payload',()=>mounted(async f=>{
 const sessionToken={},zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0},ledger=createEvidenceResourceLedger({actorId:'A',sessionToken,isCurrent:()=>true,capacity:zero,foregroundReserve:zero}),intent={id:'source',source:'UCSC',assembly:'hg38',catalogId:'catalog',sourceTrack:'provider',kind:'custom'},scientific={isCurrent:()=>true},details={unknown:'Original retained metadata'};
 try{
  const token=createEvidenceDependencySource({intent,assembly:'hg38',workspaceId:'workspace',actorId:'A',sessionToken,ledger,isCurrent:()=>true,readScope:{workspaceId:'workspace',isCurrent:()=>true},sourceOwner:{isCurrent:()=>true}}),track={...f.track,...intent,[EVIDENCE_DEPENDENCY_SOURCE]:token,features:[{...f.track.features[0],details,[AUTOMATIC_PRESENTATION_GATE]:scientific}]};
  await f.render({data:{...f.props.data,tracks:[track]}});await f.clock.drain();const mark=f.marks()[0];assert.ok(mark);await act(async()=>mark.props.onClick({ctrlKey:true}));assert.equal(f.selected.at(-1).id,'one');assert.equal(f.selected.at(-1).details,details);assert.equal(f.selected.at(-1)[AUTOMATIC_PRESENTATION_GATE],scientific);assert.equal(f.selected.at(-1)[EVIDENCE_DEPENDENCY_SOURCE],token,'actual pointer selector must not drop canonical routing source');let prevented=false;await act(async()=>mark.props.onKeyDown({key:'Enter',preventDefault(){prevented=true;}}));assert.equal(prevented,true);assert.equal(f.selected.at(-1)[EVIDENCE_DEPENDENCY_SOURCE],token);
 }finally{ledger.dispose();}
}));

test('actual 2D exon geometry and omitted-exon original-gene action keep the same registered parent source',()=>mounted(async f=>{
 const sessionToken={},zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0},ledger=createEvidenceResourceLedger({actorId:'A',sessionToken,isCurrent:()=>true,capacity:zero,foregroundReserve:zero}),intent={id:'source',source:'UCSC',assembly:'hg38',catalogId:'catalog',sourceTrack:'provider',kind:'genes'};
 try{
  const token=createEvidenceDependencySource({intent,assembly:'hg38',workspaceId:'workspace',actorId:'A',sessionToken,ledger,isCurrent:()=>true,readScope:{workspaceId:'workspace',isCurrent:()=>true},sourceOwner:{isCurrent:()=>true}}),feature={id:'gene',name:'Original gene',start:5,end:263,strand:'+',details:{exonStarts:Array.from({length:129},(_,index)=>5+index*2),exonEnds:Array.from({length:129},(_,index)=>6+index*2),transcriptModel:{id:'TX',status:'noncoding',strand:'+',exons:Array.from({length:129},(_,index)=>({start:5+index*2,end:6+index*2}))}}},track={...intent,[EVIDENCE_DEPENDENCY_SOURCE]:token,features:[feature]};
  await f.render({view:{center:150,span:300},data:{...f.props.data,tracks:[track]}});await f.clock.drain();const exon=[...f.nodes].find(node=>node.props['data-exon']==='true');assert.ok(exon);await act(async()=>exon.props.onClick({ctrlKey:false,stopPropagation(){}}));assert.equal(f.selected.at(-1).kind,'Exon');assert.equal(f.selected.at(-1)[EVIDENCE_DEPENDENCY_SOURCE],token);
  const text=value=>Array.isArray(value)?value.map(text).join(''):value==null||typeof value==='object'?'':String(value),button=[...f.nodes].find(node=>node.tagName==='button'&&text(node.props.children).includes('in-view exons'));assert.ok(button,'actual omitted-exon original-gene action is reachable');await act(async()=>button.props.onClick({ctrlKey:true,stopPropagation(){}}));assert.equal(f.selected.at(-1).id,feature.id);assert.equal(f.selected.at(-1).details,feature.details);assert.equal(f.selected.at(-1)[EVIDENCE_DEPENDENCY_SOURCE],token);
 }finally{ledger.dispose();}
}));

test('actual2D generated motif fills share gold and outlined boundaries while user lookalikes stay gray',()=>mounted(async f=>{
 const track={id:'automatic-motifs',kind:'custom',label:'Automatic motifs \u00b7 predictions',source:'Local versioned motif scan',features:[{id:'hit',start:10,end:20,name:'Motif prediction',score:2.75}]};await f.render({data:{...f.props.data,tracks:[track]}});await f.clock.drain();const rectangles=()=>[...f.nodes].filter(node=>node.tagName==='rect'&&node.props.rx==='2');assert.equal(rectangles().length,1);assert.equal(rectangles()[0].props.fill,'#ffd166');assert.equal(rectangles()[0].props.stroke,'#71501a');assert.equal(track.features[0].score,2.75);
 await f.render({data:{...f.props.data,tracks:[{...track,source:'User import'}]}});await f.clock.drain();assert.equal(rectangles()[0].props.fill,'#b4bece');assert.equal(rectangles()[0].props.stroke,undefined);
}));
