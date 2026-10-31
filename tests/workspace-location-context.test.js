import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceLocationContext,workspaceLocationLabel} from '../shared/workspace-location-context.js';
const reference={genome:'hg38',chrom:'chr1',browsingReference:true,start:10,sequence:'AAAA'},view={center:12,span:8};
test('only current matching reference metadata supplies extent; partial loaded bases never substitute chromosome extent',()=>{
 const before=structuredClone({reference,view}),args={state:reference,view,strand:'-',level:'sequence',replaying:false,chromosomeAssembly:'hg38',chromosomes:[{name:'chr1',size:14}]};assert.deepEqual(workspaceLocationContext(args).bounds,{start:0,end:14});assert.match(workspaceLocationLabel(workspaceLocationContext(args)),/chr1:9–14 · − strand$/);
 for(const patch of [{chromosomeAssembly:'hg19'},{chromosomes:[]},{chromosomes:[{name:'chr2',size:1000}]},{chromosomes:[{name:'chr1',size:NaN}]}]){const context=workspaceLocationContext({...args,...patch});assert.equal(context.bounds,null);assert.match(workspaceLocationLabel(context),/chr1:9–16 · − strand · extent unknown$/);}
 assert.deepEqual({reference,view},before);
});
test('working DNA bounds use current working start/length independently of reference metadata and strand',()=>{
 for(const strand of ['+','-']){const context=workspaceLocationContext({state:{...reference,browsingReference:false},view,strand,chromosomeAssembly:'hg38',chromosomes:[{name:'chr1',size:9999}]});assert.deepEqual(context.bounds,{start:10,end:14});assert.match(workspaceLocationLabel(context),/chr1:11–14/);assert.equal(context.domain,'project');}
});
test('fractional camera bounds use outward half-open coverage; known disjoint/empty and invalid view never fabricate interval',()=>{
 const base={assembly:'custom',chrom:'SIMULATED',domain:'project',strand:'+',center:10.25,span:1,bounds:{start:0,end:30}};assert.match(workspaceLocationLabel(base),/:10–11 ·/);
 for(const bounds of [{start:20,end:30},{start:0,end:0}])assert.match(workspaceLocationLabel({...base,bounds}),/no visible interval in current bounds/);
 for(const patch of [{center:NaN},{span:0},{span:Infinity}])assert.match(workspaceLocationLabel({...base,...patch}),/visible interval unavailable/);
});
test('atlas omits selected chromosome, interval and global strand; replay remains explicit',()=>{
 const label=workspaceLocationLabel({assembly:'hg38',chrom:'chr17',center:42,span:20,strand:'-',domain:'reference',level:'genome',replaying:true});assert.equal(label,'Replay · Reference context · hg38 genome atlas · no single interval');assert.doesNotMatch(label,/chr17|42|strand/);
});

test('explicit legacy synthetic availability remains unknown without guessing from N content',()=>{
 const state={...reference,genome:'custom',source:'SIMULATED',browsingReference:false,sequence:'NNNN'};
 for(const syntheticReference of [{sequence_available:false},{unknownSequence:true},{unknownSequence:false,sequence_available:false}]){
  const context=workspaceLocationContext({state:{...state,syntheticReference},view,strand:'+',level:'sequence'});assert.equal(context.unknownSequence,true);assert.match(workspaceLocationLabel(context),/unknown bases/);
 }
 for(const syntheticReference of [undefined,{}, {sequence_available:true},{sequence_available:0},{sequence_available:'false'}]){
  const context=workspaceLocationContext({state:{...state,syntheticReference},view,strand:'+',level:'sequence'});assert.equal(context.unknownSequence,false);assert.doesNotMatch(workspaceLocationLabel(context),/unknown bases/);
 }
});
