import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {inspectTechnicalCrosswalk,ACTUAL_TECHNICAL_AUTHORITY,TECHNICAL_LIMITS} from './inspect-technical-crosswalk.mjs';
const header=['#ENA_FILE_PATH','SAMPLE_ID','SAMPLE_NAME','EXPERIMENT_ID','LIBRARY_NAME','RUN_ID'];
const row=(run='FAKE_RUN1',library='FAKE_LIBRARY')=>['metadata-only-placeholder','FAKE_SAMPLE','FAKE_ALIAS','FAKE_EXPERIMENT',library,run].join('\t');
const bytes=lines=>Buffer.from([header.join('\t'),...lines].join('\n')+'\n');
const authority=raw=>({evidenceMode:'SIMULATED',repository:'igsr/1000Genomes_data_indexes',path:'data_collections/simons_diversity_data/simons_diversity_wgs.sequence.index',commit:'a'.repeat(40),sha256:createHash('sha256').update(raw).digest('hex'),byteLength:raw.length,header});
test('actual intake remains failclosed; fake immutable pins are exact',()=>{assert.equal(ACTUAL_TECHNICAL_AUTHORITY,null);const raw=bytes([row()]);assert.throws(()=>inspectTechnicalCrosswalk(raw),/authority/);for(const patch of [{commit:'main'},{sha256:'b'.repeat(64)},{byteLength:raw.length+1},{path:'other'}])assert.throws(()=>inspectTechnicalCrosswalk(raw,{...authority(raw),...patch}));});
test('all fake rows and duplicate source lines survive technical grouping, never donor adjudication',()=>{const raw=bytes([row(),row('FAKE_RUN2'),row(),row('FAKE_RUN3','OTHER_LIBRARY')]),result=inspectTechnicalCrosswalk(raw,authority(raw));assert.equal(result.rows.length,4);assert.deepEqual(result.technicalGroups[0].sourceLines,[2,3,4]);assert.deepEqual(result.technicalGroups[0].runs,['FAKE_RUN1','FAKE_RUN2']);assert.equal(result.technicalGroups.length,2);assert.deepEqual(result.rows.map(item=>item.values),[row(),row('FAKE_RUN2'),row(),row('FAKE_RUN3','OTHER_LIBRARY')].map(line=>line.split('\t')));assert.ok(Object.values(result.claims).every(value=>value===false));});
test('schema drift, unresolved rows, invalid UTF8 and resource overflow reject rather than truncate',()=>{for(const raw of [Buffer.from('OTHER\nvalue\n'),bytes([row()+'\textra']),bytes(['']),Buffer.from([0xff]),bytes([row('X'.repeat(TECHNICAL_LIMITS.lineBytes+1))])])assert.throws(()=>inspectTechnicalCrosswalk(raw,authority(raw)));const raw=bytes([row()]);assert.throws(()=>inspectTechnicalCrosswalk(raw,{...authority(raw),header:[...header].reverse()}),/header/);const huge=new Uint8Array(TECHNICAL_LIMITS.rawBytes+1);assert.throws(()=>inspectTechnicalCrosswalk(huge,{...authority(raw),byteLength:huge.byteLength}),/bound/);});

test('BOM and independent row, column and aggregate output ceilings fail closed',()=>{
 const bom=Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),bytes([row()])]);assert.throws(()=>inspectTechnicalCrosswalk(bom,authority(bom)),/BOM/);
 const many=bytes(Array.from({length:TECHNICAL_LIMITS.rows+1},()=>row()));assert.throws(()=>inspectTechnicalCrosswalk(many,authority(many)),/Row bound/);
 const inspectHeader=(columns,count)=>{const raw=Buffer.from([columns.join('\t'),...Array.from({length:count},()=>columns.map(()=> 'FAKE').join('\t'))].join('\n')+'\n');return inspectTechnicalCrosswalk(raw,{...authority(raw),header:columns});};
 assert.throws(()=>inspectHeader([...header,...Array.from({length:59},(_,i)=>'EXTRA_'+i)],1),/header/);
 const expanded=[...header,...Array.from({length:58},(_,i)=>'EXTRA_'+i+'x'.repeat(200))];assert.throws(()=>inspectHeader(expanded,500),/Output.*bound/);
});
