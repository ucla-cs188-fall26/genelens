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
