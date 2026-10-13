import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction,inverseAction} from '../shared/model.js';
import {annotationIntervalBounds,annotationIntervalUpdate,draggedAnnotationInterval,annotationBoundaryDisplay,annotationCoordinateAtDisplay} from '../shared/annotation-interval-edit.js';
import {numericSketchPayload} from '../shared/numeric-sketch.js';

const loaded=()=>applyAction(initialState(),{id:'load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:100,sequence:'ACGTACGTACGT',source:'UCSC'}});
const annotated=(reference=false)=>applyAction(loaded(),{id:'note',type:'annotation',userId:'u',payload:{kind:'highlight',label:'Interval',color:'#66dfb1',provenance:{kind:'user',note:'Keep metadata'},...(reference?{anchor:{domain:'reference',kind:'interval',assembly:'hg38',contig:'chr1',start:102,end:108,strand:'-'}}:{start:2,end:8,strand:'-'})}});
const chromosomes=[{name:'chr1',size:1000000},{name:'chr2',size:2000000}];

test('interval editing validates domain bounds, retains provenance, and has one reversible operation',()=>{
 for(const reference of [false,true]){
  const state=annotated(reference),annotation=state.annotations[0],payload=annotationIntervalUpdate(annotation,state,chromosomes,reference?50:1,reference?500000:10);
  const event={id:'resize',type:'updateAnnotation',payload,userId:'u'},inverse=inverseAction(state,event),next=applyAction(state,event);
  assert.equal(next.annotations.length,1);assert.equal(next.sequence,state.sequence);assert.equal(next.annotations[0].label,annotation.label);assert.deepEqual(next.annotations[0].provenance,annotation.provenance);
  assert.equal(next.annotations[0].anchor.domain,reference?'reference':'project');assert.equal(next.annotations[0].anchor.strand,'-');
  assert.equal(next.annotations[0].start,reference?50:1);assert.equal(next.annotations[0].end,reference?500000:10);
  const restored=applyAction(next,{id:'undo',...inverse});assert.equal(restored.annotations[0].start,annotation.start);assert.equal(restored.annotations[0].end,annotation.end);
  for(const [start,end]of [[-1,2],[2,2],[3,2],[.5,3],[0,reference?1000001:13]])assert.throws(()=>annotationIntervalUpdate(annotation,state,chromosomes,start,end));
 }
 const state=annotated(),annotation=state.annotations[0];assert.throws(()=>annotationIntervalBounds({...annotation,mappingStatus:'deleted-target'},state,chromosomes));
 assert.throws(()=>annotationIntervalBounds({...annotation,kind:'pin'},state,chromosomes));
 assert.doesNotThrow(()=>annotationIntervalBounds({...annotation,kind:'text'},state,chromosomes));
});

test('drag endpoints cross and clamp without empty intervals or sequence mutation',()=>{
 const state=annotated(),annotation=state.annotations[0],bounds=annotationIntervalBounds(annotation,state,chromosomes);
 assert.deepEqual(draggedAnnotationInterval(annotation,'start',11.2,bounds),{start:8,end:11});
 assert.deepEqual(draggedAnnotationInterval(annotation,'end',0,bounds),{start:0,end:2});
 assert.deepEqual(draggedAnnotationInterval(annotation,'end',999,bounds),{start:2,end:12});
 assert.equal(draggedAnnotationInterval(annotation,'start',8,bounds),null);assert.equal(draggedAnnotationInterval(annotation,'end',NaN,bounds),null);
 assert.equal(state.annotations[0].start,2);assert.equal(state.sequence,'ACGTACGTACGT');
});

test('reference endpoint mapping distinguishes inserted and deleted source positions from exterior coordinates',()=>{
 let state=annotated(true),annotation=state.annotations[0];
 state=applyAction(state,{id:'insert',type:'edit',payload:{start:3,end:3,sequence:'GG'}});
 assert.equal(annotationBoundaryDisplay(annotation,state,'start'),102);assert.equal(annotationBoundaryDisplay(annotation,state,'end'),110);
 assert.equal(annotationCoordinateAtDisplay(annotation,state,110),108);assert.equal(annotationCoordinateAtDisplay(annotation,state,104),null,'Inserted interior has no fabricated source boundary');
 assert.equal(annotationBoundaryDisplay({...annotation,start:50},state,'start'),50);assert.equal(annotationCoordinateAtDisplay(annotation,state,500000),500000);
 state=applyAction(annotated(true),{id:'delete',type:'edit',payload:{start:2,end:6,sequence:''}});
 assert.equal(annotationCoordinateAtDisplay(annotation,state,102),null,'Deletion junction has two distinct source boundaries');
 assert.equal(annotationBoundaryDisplay({...annotation,start:104},state,'start'),null,'Deleted source interior has no visible draggable endpoint');
});

test('numeric non-drag sketches preserve selected locus, camera plane, strand and shape geometry',()=>{
 const state=loaded(),camera={quaternion:[0,0,0,1]},input={state,view:{center:106,span:12},range:{start:2,end:8},text:'-1, 0; 1, 2',shape:'rectangle',strand:'-',color:'#abcdef',camera};
 const payload=numericSketchPayload(input);assert.deepEqual(payload.anchor,{start:2,end:8});assert.equal(payload.points.length,5);assert.deepEqual(payload.plane.quaternion,camera.quaternion);assert.equal(payload.plane.origin[0],22/12);assert.equal(payload.style.color,'#abcdef');
 const next=applyAction(state,{id:'sketch',type:'annotation',payload:{kind:'locus-sketch',start:payload.anchor.start,end:payload.anchor.end,points:payload.points,plane:payload.plane,style:payload.style,color:'#abcdef'}});
 assert.equal(next.annotations[0].kind,'locus-sketch');assert.equal(next.annotations[0].start,2);assert.equal(next.sequence,state.sequence);
 for(const patch of [{text:'NaN, 0; 1, 2'},{text:'1, 2'},{range:{start:0,end:0}},{camera:null}])assert.throws(()=>numericSketchPayload({...input,...patch}));
 assert.throws(()=>numericSketchPayload({...input,state:{...state,browsingReference:true}}),/working construct before creating a locus sketch/);
});
