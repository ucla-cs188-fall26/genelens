import test from 'node:test';
import assert from 'node:assert/strict';
import {sameEvidenceSource,evidenceProviderId,selectCoreEvidence} from '../shared/evidence-source-identity.js';
import {resolveEvidencePreset} from '../shared/evidence-presets.js';
import {archiveTrackSource} from '../shared/archive-track-source.js';
const track={id:'ensGene',sourceTrack:'ensGene',assembly:'hg38',source:'UCSC',sample:'heart',compatibility:{state:'available',renderer:'gene'}};
test('source identity distinguishes assembly/hub/sample/snapshot and reuses known legacy IDs only',()=>{
 const local={...track,id:'source-local',catalogId:'ensGene',sourceSample:'heart',sample:'user choice'};
 assert.equal(sameEvidenceSource(local,track),true);assert.equal(evidenceProviderId(local),'ensGene');
 for(const change of [{assembly:'hg19'},{hubUrl:'https://example.org/a'},{sample:'brain'},{snapshotId:'historic'},{assembly:null}])assert.equal(sameEvidenceSource(track,{...track,...change}),false);
 assert.equal(sameEvidenceSource({...track,assembly:undefined},track),false);
 assert.equal(evidenceProviderId(track),'ensGene');
});
test('Core uses one available registered gene fallback and excludes guessed assays',()=>{
 const catalog=[{id:'heartMethyl',compatibility:{state:'available',renderer:'interval'}},track];
 assert.deepEqual(resolveEvidencePreset(catalog).tracks,selectCoreEvidence(catalog));
 assert.deepEqual(selectCoreEvidence(catalog).map(t=>t.id),['ensGene']);
 const foreign={...track,assembly:'mm39',pinned:true};
 const resolved=resolveEvidencePreset([track],{pinnedTracks:[foreign]});
 assert.deepEqual(resolved.tracks.map(t=>t.assembly),['hg38','mm39']);assert.equal(resolved.tracks[1],foreign);
 const targets={...track,id:'array',measurementFamily:'methylation',measurementRole:'array-target'},measured={...targets,id:'beta',measurementRole:'measured'};
 assert.deepEqual(resolveEvidencePreset([targets,measured],{preset:'methylation',sample:'heart'}).tracks.map(t=>t.id),['beta']);
});
test('archive retains local and provider identities and resolves provider-native track',()=>{
 const source={...track,id:'source-local',catalogId:'hub-abc.ensGene',hubUrl:'https://example.org/hub.txt'};
 const before=structuredClone(source),row=archiveTrackSource(source,{genome:'hg38',chrom:'chr1',start:0,end:4},'stored');
 assert.equal(row.id,'source-local');assert.equal(row.catalogId,'hub-abc.ensGene');assert.match(row.resolver,/&ensGene=full&hubUrl=/);assert.doesNotMatch(row.resolver,/source-local/);assert.deepEqual(source,before);
});
