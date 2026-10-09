import test from 'node:test';
import assert from 'node:assert/strict';
import {createAutomaticProjectionReader} from '../shared/automatic-projection-reader.js';
import {originalEvidence} from './fixtures/automatic-projection-before.js';
import {assembleTranscriptTemplate} from '../shared/transcript-primers.js';
import {sequenceRevision} from '../shared/coordinate-model.js';
function freeze(x){if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.freeze(x);Object.values(x).forEach(freeze);}return x;}
function fixture(){const state={genome:'hg38',chrom:'chr1',start:100,end:112,sequence:'ACGTACGTACGT',reference:'ACGTACGTACGT',tracks:[{id:'automatic-motifs',features:[{start:100,end:101,value:0}]},{id:'measured',features:[{start:100,end:102,value:-2}]}]};state.sequenceRevision={...sequenceRevision(state),id:'r'};const context={state,sourceData:state,workspaceId:'w',historyIndex:null,draftPending:false,analyses:[],hasEvidenceIntent:true,evidenceTracks:[{id:'automatic-motifs',features:[]}]};const source={genome:state.genome,chrom:state.chrom,start:100,sequence:state.sequence,revision:'r',domain:'project',sourceVersion:'v1'};return {context,result:{owner:'w',source,motifs:{hits:[{id:'m',start:1,end:3}],capped:true},orfs:{candidates:[{id:'o',start:2,end:5}]},guides:{candidates:[]},primers:{candidates:[]}}};}
const automatic=data=>data.tracks.find(t=>t.id==='automatic-motifs');
test('retained layers reuse exact projected references while merges/order remain fresh',()=>{
 const {context,result}=fixture(),read=createAutomaticProjectionReader();freeze(context);freeze(result);
 const a=read(context,result),b=read({...context}, {...result,selection:{range:{start:3,end:4}}});
 assert.deepEqual(b,originalEvidence(context,result));assert.notEqual(a,b);assert.notEqual(a.tracks,b.tracks);
 for(let i=0;i<a.tracks.length;i++)assert.equal(a.tracks[i],b.tracks[i]);
 assert.equal(a.tracks[1],context.state.tracks[1]);assert.deepEqual(a.tracks.map(t=>t.id),['automatic-motifs','measured','automatic-orfs','automatic-guides','automatic-primers']);
 const changed={...result,motifs:{...result.motifs,hits:[{id:'new',start:4,end:6}]}};
 const c=read(context,changed);assert.notEqual(automatic(c),automatic(b));assert.equal(c.tracks[2],b.tracks[2]);assert.deepEqual(c,originalEvidence(context,changed));
 const independent=createAutomaticProjectionReader()(context,changed);assert.notEqual(automatic(c),automatic(independent));
});
test('source identity/metadata and owner changes invalidate; removed/ineligible layers release previous entries',()=>{
 const {context,result}=fixture(),read=createAutomaticProjectionReader();freeze(context);freeze(result);
 let previous=automatic(read(context,result));
 for(const source of [{...result.source},{...result.source,sourceVersion:'v2'},{...result.source,revision:'r2'},{...result.source,coverage:{partial:true}}]){
  const next={...result,source},actual=read(context,next);assert.deepEqual(actual,originalEvidence(context,next));assert.notEqual(automatic(actual),previous);previous=automatic(actual);
 }
 const ownerResult={...result,owner:'other'},ownerContext={...context,workspaceId:'other'};
 const own=read(ownerContext,ownerResult);assert.deepEqual(own,originalEvidence(ownerContext,ownerResult));assert.notEqual(automatic(own),previous);
 for(const [c,r]of [[context,null],[context,{...result,motifs:null}],[{...context,historyIndex:0},result],[{...context,draftPending:true},result],[{...context,workspaceId:'foreign'},result],[context,{...result,source:{...result.source,sequence:'T'}}]]){
  const before=automatic(read(context,result));assert.deepEqual(read(c,r),originalEvidence(c,r));assert.notEqual(automatic(read(context,result)),before,'a removed or ineligible layer must not survive in dormant cache');
 }
});
test('valid spliced primers preserve project/reference mapping and source changes',()=>{
 const {context,result}=fixture(),read=createAutomaticProjectionReader();
 const templateContext=assembleTranscriptTemplate(context.state,{id:'tx',strand:'+',exons:[{start:100,end:104},{start:108,end:112}]});assert.equal(templateContext.status,'ready');
 for(const domain of ['project','reference']){
  const value={...result,source:{...result.source,domain},primers:{templateContext,candidates:[{id:'p',coordinateDomain:'transcript',forward:{start:2,end:6},reverse:{start:5,end:8},amplicon:{start:2,end:8}}]}};
  freeze(value);freeze(context);const actual=read(context,value);assert.deepEqual(actual,originalEvidence(context,value));
  const primer=actual.tracks.find(t=>t.id==='automatic-primers');assert.deepEqual(primer.features.filter(f=>f.part==='forward').map(f=>[f.start,f.end]),[[102,104],[108,110]]);
  assert.equal(read(context,{...value}).tracks.find(t=>t.id==='automatic-primers'),primer);
 }
});
