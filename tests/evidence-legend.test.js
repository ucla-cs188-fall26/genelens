import test from 'node:test';
import assert from 'node:assert/strict';
import {evidenceLegend,evidenceSpatialTitle} from '../src/evidence-legend.js';
import {signalScaleLabel} from '../src/track-projection.js';
import {evidenceCoverageLabel} from '../shared/evidence.js';

test('full legend preserves exact source count, independent/shared scale, units, baseline and partial meaning',()=>{
 const base={id:'signal',kind:'conservation',label:'Pinned conservation',visibleCount:100,features:[{value:-4}],signal:true,maximum:4,status:'partial',units:'probability (0–1)'};
 for(const sharedScale of [false,true]){const track={...base,sharedScale};assert.equal(evidenceLegend(track),`conservation · Pinned conservation · 100 observed records / 1 displayed records or summaries · ${sharedScale?'shared':'independent'} scale ${signalScaleLabel(track,4)} probability (0–1) · baseline 0; gaps unknown · ${evidenceCoverageLabel(track)}`);}
 assert.equal(evidenceSpatialTitle(base),'conservation · Pinned conservation');
 assert.match(evidenceLegend({...base,units:null}),/\(units unspecified\)/);
});

test('empty, failed, loading, unavailable and interval subtype legends retain their distinct qualifications',()=>{
 for(const status of ['loading','failed','unsupported','unavailable','partial']){const track={id:'x',kind:'custom',visibleCount:0,features:[],status,error:'source reason'};assert.ok(evidenceLegend(track).endsWith(evidenceCoverageLabel(track)));}
 const sites={id:'sites',kind:'methylation',visibleCount:0,features:[]};assert.match(evidenceLegend(sites),/^Methylation sites\/probes \(not beta values\)/);assert.match(evidenceLegend(sites),/No returned observations in the displayed interval$/);assert.doesNotMatch(evidenceLegend(sites),/baseline 0/);
});

test('only the original generated local motif lane gets a concise prediction caption; source and full legend remain intact',async()=>{
 const {projectAutomaticLayer}=await import('../shared/automatic-presentation.js');
 const original={hits:[{id:'real-local-prediction',start:2,end:8,strand:'+'}],total:1},source={start:1000};
 const track=projectAutomaticLayer('motifs',original,source),before=structuredClone(track);
 const fullLegend=evidenceLegend({...track,visibleCount:1});
 assert.equal(evidenceSpatialTitle(track),'Motif predictions');
 assert.deepEqual(track,before);assert.equal(track.features[0].start,1002);assert.equal(track.features[0].end,1008);
 assert.match(fullLegend,/Automatic motifs \u00b7 predictions/);assert.match(fullLegend,/1 observed records/);
 for(const change of [{id:'user-motif-track'},{kind:'genes'},{source:'User import'},{label:'User supplied predictions'}]){
  const other={...track,...change};assert.notEqual(evidenceSpatialTitle(other),'Motif predictions');
 }
 assert.equal(evidenceSpatialTitle({id:'user',kind:'custom',label:'Automatic motifs \u00b7 predictions'}),'custom \u00b7 Automatic motifs \u00b7 predictions');
});
