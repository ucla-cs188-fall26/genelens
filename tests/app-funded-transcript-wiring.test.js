import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';

const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
parse(source,{sourceType:'module',plugins:['jsx']});
const start=source.indexOf('  const fundedOverviewSource='),end=source.indexOf('  const transcriptPresentation=',start);assert.ok(start>=0&&end>start);
const body=source.slice(start,end);
function actual(patch={}){
 const tracks=[{id:'native',kind:'genes',features:[]}],document={genome:'custom',tracks,sequence:'ACGT'},work={id:'A',state:document},state={...document,browsingReference:false},prepared={status:'ready',models:[{id:'owned-model'}]},legacy=[{id:'legacy-model'}],calls=[];
 const bindings={stream:null,evidence:{contextTracks:[],tracks:[],contextSourceTracks:[],sourceTracks:[],hasIntent:false},referenceCatalog:{status:'ready'},overviewPublicationScope:null,wideTrackView:false,referenceAuthority:{isCurrent:()=>true},referenceIntent:{isCurrent:()=>true},selected:null,sceneLevel:'sequence',historyIndex:null,draftPending:false,state,sourceData:state,work,matchingOverview:null,publicationOwner:{readSupport:value=>value===work?{}:null},trackData:{tracks},automaticResult:null,sceneState:{analyses:[]},shownView:{center:2,span:4,geneView:false},useMemo:fn=>fn(),useOwnedWorkspaceCanonical:options=>{calls.push(['canonical',options]);return {status:'ready',models:prepared.models};},useOwnedTranscriptPresentation:options=>{calls.push(['presentation',options]);return prepared;},transcriptContextModels:()=>{calls.push(['legacy']);return legacy;},...patch};
 const value=new Function(...Object.keys(bindings),body+';return {fundedTranscriptOrigin,transcriptModels,transcriptPreparation};')(...Object.values(bindings));return {value,calls,prepared,legacy,work,tracks};
}
test('actual App native custom route uses complete producer and prepared consumer without synchronous canonical construction',()=>{
 const f=actual();assert.equal(f.value.fundedTranscriptOrigin,true);assert.equal(f.value.transcriptModels,f.prepared.models);assert.equal(f.value.transcriptPreparation,f.prepared);assert.equal(f.calls.some(([kind])=>kind==='legacy'),false);const options=f.calls[0][1];assert.equal(options.workspace,f.work);assert.equal(options.projectionTracks,f.tracks);assert.equal(options.enabled,true);
});
test('actual App retains other origin behavior during staged activation and cannot route history through the working certificate',()=>{
 for(const patch of [{historyIndex:0},{draftPending:true},{matchingOverview:{genes:[]}},{state:{genome:'hg38',tracks:[],browsingReference:true}}]){const f=actual(patch);assert.equal(f.value.fundedTranscriptOrigin,false);assert.equal(f.calls[0][1].enabled,false);assert.equal(f.value.transcriptModels,f.legacy);assert.equal(f.value.transcriptPreparation,undefined);}
});
test('admitted route never evades pending or refused resource work through the synchronous legacy constructor',()=>{
 for(const status of ['pending','unavailable']){const prepared={status,models:[]},f=actual({useOwnedTranscriptPresentation:()=>prepared});assert.equal(f.value.fundedTranscriptOrigin,true);assert.equal(f.value.transcriptPreparation,prepared);assert.equal(f.calls.some(([kind])=>kind==='legacy'),false);}
});
test('actual recognized reference route remains owned before source admission and never evades quota refusal',()=>{
 for(const sourceAdmitted of [false,true])for(const status of ['pending','unavailable']){const prepared={status,models:[]},f=actual({state:{genome:'hg38',tracks:[],browsingReference:true},overviewPublicationScope:{},useOwnedWorkspaceCanonical:()=>({status,sourceAdmitted}),useOwnedTranscriptPresentation:()=>prepared});assert.equal(f.value.fundedTranscriptOrigin,true);assert.equal(f.value.transcriptPreparation,prepared);assert.equal(f.value.transcriptModels,prepared.models);assert.deepEqual(f.value.transcriptModels,[]);assert.equal(f.calls.some(([kind])=>kind==='legacy'),false);}
});
