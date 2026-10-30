import test from 'node:test';
import assert from 'node:assert/strict';
import {applyAction,initialState} from '../shared/model.js';
import {browseLocation,browsingState} from '../shared/browsing.js';
import {validateProjectBundle,parseImport} from '../shared/import-format.js';
const load=chrom=>applyAction(initialState(),{id:'native-load',type:'load',payload:{genome:'custom',chrom,start:100,sequence:'AACCGGTTAACC',source:'SIMULATED',tracks:[]}});
const target=chrom=>({genome:'custom',chrom,start:100,end:106});
for(const chrom of ['sample,alternate','sample:segment','FASTA segment '+'.'.repeat(81)])test('actual custom load retains literal browse identity and archive roundtrip: '+chrom,()=>{
 const state=load(chrom),original=structuredClone(state),payload=target(chrom),event={id:'literal-browse',type:'browse',payload,userId:'owner',revision:1,time:1};
 assert.deepEqual(browseLocation(payload,state),payload);const next=applyAction(state,event);assert.deepEqual(next.browseLocation,payload);assert.equal(browsingState(next).browsingReference,false);for(const key of ['sequence','start','end','genome','chrom','sequenceRevision','annotations','tracks'])assert.deepEqual(next[key],original[key]);assert.deepEqual(state,original,'original current state is not mutated');
 const bundle={format:'biolens-project',workspace:{id:'literal-project',state:next,initial:state,events:[event],revision:1},unknown:{preserved:'original'}};assert.deepEqual(validateProjectBundle(bundle),bundle);assert.deepEqual(parseImport(JSON.stringify(bundle),{format:'project'}).project,bundle);
});
test('custom exception never admits unknown names or weakens reference/default validation',()=>{
 const state=load('sample,alternate'),valid=target(state.chrom);
 for(const owner of [undefined,{...state,genome:'hg38'},load('other,contig')])assert.throws(()=>browseLocation(valid,owner),/Invalid browsing location/);
 for(const patch of [{genome:'hg38'},{chrom:'unknown,contig'},{chrom:''},{chrom:12},{start:-1},{start:100.5},{end:100},{end:Infinity},{end:5e9+1}])assert.throws(()=>browseLocation({...valid,...patch},state),/Invalid browsing location/);
 assert.deepEqual(browseLocation({genome:'hg38',chrom:'chr1',start:0,end:1}),{genome:'hg38',chrom:'chr1',start:0,end:1});assert.throws(()=>browseLocation({genome:'hg38',chrom:'sample,alternate',start:0,end:1},state),/Invalid browsing location/);
 const foreign={...state,browseLocation:{...valid,chrom:'foreign,contig'}};assert.throws(()=>validateProjectBundle({state:foreign}),/Invalid browsing location/);
});
