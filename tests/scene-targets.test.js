import test from "node:test";
import assert from "node:assert/strict";
import {coordinateAtLocalX,localXAtCoordinate,exactSequenceTarget,regionSequenceTarget,sequenceInteractionTarget,sequenceDragPlaneNormal,sequenceGestureRange,annotationFragments,evidenceFragments,sketchPoints,semanticDetail} from "../src/scene-targets.js";

test('default base dragging selects streamed reference without implying editable project offsets',()=>{
  const state={genome:'hg38',start:1000,sequence:''};
  for(const mode of ['orbit','inspect','select',undefined]) {
    const target=sequenceInteractionTarget(1500.5,state,30,mode,'+',2000);
    assert.equal(target.reference,true);assert.equal(target.start+state.start,1500);
  }
  assert.equal(sequenceInteractionTarget(1500,state,30,'pin','+',2000),null);
  const opened={...state,sequence:'A'.repeat(100)};
  assert.equal(sequenceInteractionTarget(1050.5,opened,30,'orbit','+',2000).reference,false);
  assert.equal(sequenceInteractionTarget(1050.5,opened,30,'orbit','+',2000,true).reference,true);
  assert.equal(sequenceInteractionTarget(1050.5,opened,30,'highlight','+',2000).reference,false);
});

test('oblique drag plane retains genomic axis and refuses degenerate end-on picking',()=>{
  const normal=sequenceDragPlaneNormal([.3,.6,.8]);
  assert.deepEqual(normal,[0,.6,.8]);
  assert.equal(sequenceDragPlaneNormal([1,0,0]),null);
  assert.deepEqual(sequenceDragPlaneNormal([0,0,-1]),[0,0,-1]);
});

test("scene genomic mapping round trips large reference coordinates independently of geometry",()=>{
  const view={center:248956421,span:72};
  for(const coordinate of [248956400,248956421,248956440])assert.equal(coordinateAtLocalX(localXAtCoordinate(coordinate,view),view),coordinate);
});

test('coarse region targets do not require readable bases and respect their coordinate domain',()=>{
  const state={genome:'hg38',chrom:'chr1',start:100,sequence:'AACG'};
  assert.equal(regionSequenceTarget(101.8,state).start,1);
  assert.equal(regionSequenceTarget(900,state,'-',1000).start,800);
  assert.equal(regionSequenceTarget(1005,state,'+',1000).end,900);
  assert.equal(regionSequenceTarget(-100,{...state,genome:'custom'}).start,0);
  assert.equal(regionSequenceTarget(1005,{...state,genome:'custom'}).end,4);
});

test('reference highlights render flanks and mapped project pieces without false chromosome offsets',()=>{
  const state={genome:'hg38',chrom:'chr1',start:100,sequence:'AACG',reference:'AACG'};
  const annotation={anchor:{domain:'reference',assembly:'hg38',contig:'chr1',start:90,end:110}};
  const fragments=annotationFragments(annotation,state);
  assert.deepEqual(fragments.map(({start,end})=>({start,end})),[{start:-10,end:0},{start:0,end:4},{start:4,end:10}]);
  assert.deepEqual(annotationFragments(annotation,{...state,chrom:'chr2'}),[]);
});
test("readable targets distinguish bases and legal end boundaries; dense sequence is not editable",()=>{
  const state={start:100,sequence:"AACG"};
  assert.equal(exactSequenceTarget(101.5,state,8),null);
  assert.deepEqual(exactSequenceTarget(101.5,state,24),{kind:"base",offset:1,start:1,end:2,strand:"+"});
  assert.deepEqual(exactSequenceTarget(102,state,24),{kind:"boundary",offset:2,start:2,end:2,strand:"+"});
  assert.equal(exactSequenceTarget(100,state,24,"pin").offset,0);
  assert.equal(exactSequenceTarget(104,state,24,"pin").offset,4);
  assert.equal(exactSequenceTarget(104.1,state,24,"pin"),null);
  assert.equal(exactSequenceTarget(101.5,state,24,"inspect","-").strand,"-");
});
test("captured selection follows canonical order and remains inside one sequence",()=>{
  assert.deepEqual(sequenceGestureRange(8,2,12),{start:2,end:9});
  assert.deepEqual(sequenceGestureRange(2,200,12),{start:2,end:12});
  assert.deepEqual(sequenceGestureRange(2,-20,12),{start:0,end:3});
});
test("stable annotation fragments exclude new replacement DNA and evidence gaps",()=>{
  const state={sequenceRevision:{segments:[{id:"source",offset:0,length:2},{id:"insert",offset:0,length:3},{id:"source",offset:5,length:3}]}};
  const annotation={start:1,end:7,anchor:{segments:[{id:"source",offset:1,length:1},{id:"source",offset:5,length:2}]}};
  assert.deepEqual(annotationFragments(annotation,state),[{start:1,end:2},{start:5,end:7}]);
  const evidence={id:"gene",start:1,end:7,mappedSegments:[{start:1,end:2},{start:5,end:7}]};
  assert.deepEqual(evidenceFragments(evidence).map(f=>[f.id,f.start,f.end]),[["gene",1,2],["gene",5,7]]);
  assert.deepEqual(evidenceFragments({...evidence,mappedSegments:[]}),[]);
});
test("shape drawings remain vector paths with closed shapes and pressure",()=>{
  const path=[[0,0,.4],[1,1,.8],[2,3,.6]];
  const rectangle=sketchPoints(path,"rectangle");assert.deepEqual(rectangle[0],rectangle.at(-1));
  const ellipse=sketchPoints(path,"ellipse");assert.equal(ellipse.length,49);assert.ok(Math.abs(ellipse[0][0]-ellipse.at(-1)[0])<1e-10);
  assert.equal(sketchPoints(path,"arrow").length,5);assert.deepEqual(sketchPoints(path),path);
});
test("semantic thresholds have hysteresis to avoid oscillation near a boundary",()=>{
  const bases=semanticDetail(72);assert.equal(bases.labels,true);
  assert.equal(semanticDetail(85,bases).labels,true);
  const helix=semanticDetail(95,bases);assert.equal(helix.labels,false);
  assert.equal(semanticDetail(85,helix).labels,false);
  const coarse=semanticDetail(550,helix);assert.equal(coarse.skeleton,true);
  assert.equal(semanticDetail(500,coarse).skeleton,true);
  assert.equal(semanticDetail(455,coarse).skeleton,false);
});
