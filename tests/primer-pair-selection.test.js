import test from 'node:test';
import assert from 'node:assert/strict';
import {selectPrimerPair,selectedPrimerTracks,primerPresentationColor} from '../shared/primer-pair-selection.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
import {assembleTranscriptTemplate} from '../shared/transcript-primers.js';
const candidate={id:'pair',forward:{start:2,end:6,sequence:'AAAA'},reverse:{start:8,end:12,sequence:'TTTT'},amplicon:{start:2,end:12}};
const source={genome:'custom',chrom:'x',start:100,sequence:'A'.repeat(20),revision:'r1',domain:'project'};
const result=()=>({owner:'A',source,primers:{status:'ready',candidates:[candidate]}});
const context={workspaceId:'A',historyIndex:null,draftPending:false,publisher:{isSceneLayerActive:()=>true,subscribeScene:()=>()=>{}}};
test('pair selection projects three distinct oriented parts without modifying target or raw candidates',()=>{
 const r=result(),before=JSON.stringify(r),selection=selectPrimerPair(r,candidate),tracks=selectedPrimerTracks(selection,r,context);
 assert.equal(selection.presentationOnly,true);assert.equal(selection.workingRange,undefined);
 assert.deepEqual(tracks.map(t=>t.features.map(f=>[f.start,f.end,f.strand])),[[[102,106,'+']],[[108,112,'-']],[[102,112,'+']]]);
 assert.equal(new Set(tracks.map(t=>primerPresentationColor(t,'fallback'))).size,3);
 assert.equal(JSON.stringify(r),before);assert.equal(JSON.stringify(tracks).includes('subscribe'),false);
 assert.deepEqual(selectedPrimerTracks(JSON.parse(JSON.stringify(selection)),r,context),[],'serialized selection cannot forge live source capability');
});
test('owner/history/draft and exact source/layer replacement reject old presentation immediately',()=>{
 const r=result(),selection=selectPrimerPair(r,candidate);
 for(const change of [{workspaceId:'B'},{historyIndex:0},{draftPending:true}])assert.deepEqual(selectedPrimerTracks(selection,r,{...context,...change}),[]);
 for(const changed of [null,{...r,owner:'B'},{...r,source:{...source}},{...r,primers:{...r.primers}}])assert.deepEqual(selectedPrimerTracks(selection,changed,context),[]);
 let current=true;const [track]=selectedPrimerTracks(selection,r,{...context,publisher:{...context.publisher,isSceneLayerActive:()=>current}});
 assert.equal(track[AUTOMATIC_PRESENTATION_GATE].isCurrent(),true);current=false;assert.equal(track[AUTOMATIC_PRESENTATION_GATE].isCurrent(),false);
});
test('spliced negative-strand pair preserves separate mapped exon pieces and missing source bases',()=>{
 const state={sequence:'ACGTACGTACGT',reference:'ACGTACGTACGT',start:100,genome:'custom',chrom:'x'};
 const template=assembleTranscriptTemplate(state,{id:'tx',strand:'-',exons:[{start:100,end:104},{start:108,end:112}]});
 template.templateBaseMap[3]={...template.templateBaseMap[3],source:null};
 const pair={id:'spliced',coordinateDomain:'transcript',forward:{start:2,end:6},reverse:{start:5,end:8},amplicon:{start:2,end:8}};
 const r={owner:'A',source:{...source,sequence:state.sequence,revision:template.source.revision,domain:'reference'},primers:{status:'ready',templateContext:template,candidates:[pair]}};
 const selection=selectPrimerPair(r,pair),tracks=selectedPrimerTracks(selection,r,context);
 assert.equal(selection.parts.forward.omittedBases,1);assert.ok(tracks[0].features.every(f=>f.strand==='-'));assert.ok(tracks[1].features.every(f=>f.strand==='+'));
 assert.ok(tracks.flatMap(t=>t.features).every(f=>f.end<=104||f.start>=108),'no intron-spanning binding or amplicon');
 assert.equal(tracks[0].status,'partial');assert.match(tracks[0].label,/1 unmapped/);
});
test('malformed and foreign candidates do not acquire a selection capability',()=>{
 const r=result();assert.equal(selectPrimerPair(r,{...candidate}),null);
 const bad={...candidate,forward:{start:0,end:99}};assert.equal(selectPrimerPair({...r,primers:{candidates:[bad]}},bad),null);
});
