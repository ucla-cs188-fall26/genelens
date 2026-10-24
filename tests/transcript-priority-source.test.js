import test from 'node:test';
import assert from 'node:assert/strict';
import {createTranscriptCatalogReader,selectTranscriptPrioritySource} from '../shared/transcript-catalog.js';
import {transcriptSelectionKey} from '../shared/transcript-selection.js';
const model={schema:'biolens-transcript-model/1',id:'same',genome:'hg38',chrom:'chr1',strand:'+',exons:[{start:0,end:30}],cdsStart:0,cdsEnd:30};
const track=(id,provider=id)=>({id,assembly:'hg38',source:'UCSC',catalogId:provider,sourceTrack:provider,kind:'genes',sourceVersion:'v1',features:[model]});
const scope={workspaceId:'workspace',genome:'hg38',chrom:'chr1',start:0,end:20};
test('priority uses exact preferred or parsed key and refuses missing keys instead of first model fallback',()=>{const reader=createTranscriptCatalogReader(value=>value);reader([track('a')]);assert.equal(selectTranscriptPrioritySource(reader.sources(),{...scope,preferredTranscript:'missing',selectedModel:model}),null);assert.equal(selectTranscriptPrioritySource(reader.sources(),{...scope}),null);const result=selectTranscriptPrioritySource(reader.sources(),{...scope,selectedModel:model});assert.equal(result.model,model);assert.equal(result.track.id,'a');assert.equal(result.modelKey,transcriptSelectionKey(model));});
test('same model in different provider identities is ambiguous while same-source fragments coalesce',()=>{const reader=createTranscriptCatalogReader(value=>value);reader([track('a'),track('b')]);assert.equal(selectTranscriptPrioritySource(reader.sources(),{...scope,selectedModel:model}),null);reader([track('a','provider'),track('a','provider')]);assert.ok(selectTranscriptPrioritySource(reader.sources(),{...scope,selectedModel:model}));});
test('priority source reader reuses original parsed models and ordinary duplicate precedence',()=>{let calls=0;const reader=createTranscriptCatalogReader(value=>{calls++;return value;}),tracks=[track('a')],ordinary=reader(tracks);assert.equal(reader.sources()[0].models[0],ordinary[0]);reader(tracks);assert.equal(calls,1);assert.equal(selectTranscriptPrioritySource(reader.sources(),{...scope,start:100,end:120,selectedModel:model}),null);});

