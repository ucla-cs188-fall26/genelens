import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFile} from 'node:fs/promises';
import {projectIntendedEdit} from '../shared/edit-presentation-projection.js';
import {intendedEditFixture,queuedShiftedEditFixture} from './helpers/intended-edit-fixture.js';
import {TrackEditPreview,trackEditPreviewGeometry,editPreviewLabel} from '../src/TrackEditPreview.js';

for(const strand of ['+','-'])test(`${strand}: SVG change outline uses existing ruler transform, not strand double-flip or evidence mutation`,()=>{
 const f=intendedEditFixture(undefined,strand),projection=projectIntendedEdit(f.intendedEdit),before=JSON.stringify(f),shapes=trackEditPreviewGeometry({projection,view:f.view,strand});
 assert.equal(shapes.length,1);assert.equal(shapes[0].kind,'substitution');assert.equal(shapes[0].x,strand==='-'?562:353);assert.equal(shapes[0].width,209);
 const html=renderToStaticMarkup(React.createElement('svg',null,React.createElement(TrackEditPreview,{projection,view:f.view,strand})));
 assert.match(html,/pointer-events="none"/);assert.match(html,/stroke-dasharray/);assert.match(html,/Intended DNA edit preview/);assert.ok(!html.includes('data-base='));assert.equal(JSON.stringify(f),before);
});
test('all edit kinds have bounded distinct SVG marks; no offscreen or unmapped range guessed',()=>{
 for(const payload of [{start:2,end:2,sequence:'TT'},{start:2,end:4,sequence:''},{start:2,end:4,sequence:'A'.repeat(50000)}]){
  const f=intendedEditFixture(payload),projection=projectIntendedEdit(f.intendedEdit),shapes=trackEditPreviewGeometry({projection,view:f.view});assert.ok(shapes.length<=2);assert.ok(JSON.stringify(shapes).length<2048);
 }
 assert.deepEqual(trackEditPreviewGeometry({projection:{status:'nonspatial',marks:[]},view:{center:104,span:8}}),[]);
 const f=intendedEditFixture();assert.deepEqual(trackEditPreviewGeometry({projection:projectIntendedEdit(f.intendedEdit),view:{center:1000,span:8}}),[]);assert.match(editPreviewLabel({status:'nonspatial'}),/mapping unavailable/i);
});
test('actual track assembly uses the shared projector once and a normal-flow status, keeping base/evidence handlers unchanged',async()=>{
 const source=await readFile(new URL('../src/SequenceTracks.jsx',import.meta.url),'utf8');assert.match(source,/projectIntendedPresentation/);assert.equal((source.match(/<TrackEditPreview /g)||[]).length,1);assert.match(source,/edit-preview-status/);
 const leaf=await readFile(new URL('../src/TrackEditPreview.js',import.meta.url),'utf8');assert.doesNotMatch(leaf,/onClick|onPointer|setSelection|setRange|requestAnimationFrame|getBoundingClientRect/);
});

for(const strand of ['+','-'])test(`${strand}: queued local insertion cannot silently shift a change outline onto acknowledged track bases`,()=>{
 const f=queuedShiftedEditFixture(strand),projection=projectIntendedEdit(f.intendedEdit);
 assert.deepEqual(projection.afterInterval,{start:104,end:106});
 assert.deepEqual(trackEditPreviewGeometry({...f,projection}),[]);
});
