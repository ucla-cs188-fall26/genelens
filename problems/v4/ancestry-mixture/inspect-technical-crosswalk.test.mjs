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

const fakePreamble=Array.from({length:22},(_,index)=>`##SIMULATED_FIELD_${index}=explicit fake metadata only`);
const preambleFixture=(rows=[row()],preamble=fakePreamble)=>Buffer.from([...preamble,header.join('\t'),...rows].join('\n')+'\n');
const preambleAuthority=raw=>({...authority(raw),tableLayout:{format:'igsr-sequence-index-preamble-v1',headerLine:23,preamble:[...fakePreamble]}});

test('explicit fake preamble layout preserves exact raw pins, metadata and actual source lines',()=>{
 const raw=preambleFixture([row(),row('FAKE_RUN2'),row()]),result=inspectTechnicalCrosswalk(raw,preambleAuthority(raw));
 assert.equal(result.source.sha256,createHash('sha256').update(raw).digest('hex'));assert.equal(result.source.byteLength,raw.length);assert.deepEqual(result.header,header);
 assert.deepEqual(result.tableLayout,{format:'igsr-sequence-index-preamble-v1',headerLine:23,preamble:fakePreamble.map((rawLine,index)=>({sourceLine:index+1,rawLine}))});
 assert.deepEqual(result.rows.map(item=>item.sourceLine),[24,25,26]);assert.deepEqual(result.technicalGroups[0].sourceLines,[24,25,26]);assert.deepEqual(result.rows.map(item=>item.values),[row(),row('FAKE_RUN2'),row()].map(line=>line.split('\t')));
 assert.ok(Object.values(result.claims).every(value=>value===false));assert.equal(ACTUAL_TECHNICAL_AUTHORITY,null);
 const plain=bytes([row()]);assert.equal(inspectTechnicalCrosswalk(plain,authority(plain)).tableLayout,undefined);
});

test('preamble is never guessed, shifted, silently skipped or rewritten',()=>{
 const raw=preambleFixture(),pin=preambleAuthority(raw);
 assert.throws(()=>inspectTechnicalCrosswalk(raw,authority(raw)));
 for(const tableLayout of [null,{...pin.tableLayout,headerLine:22},{...pin.tableLayout,headerLine:24},{...pin.tableLayout,format:'guess'},{...pin.tableLayout,preamble:fakePreamble.slice(1)},{...pin.tableLayout,preamble:['##OTHER',...fakePreamble.slice(1)]}])assert.throws(()=>inspectTechnicalCrosswalk(raw,{...pin,tableLayout}));
 const shifted=preambleFixture([row()],['##UNDECLARED',...fakePreamble]);assert.throws(()=>inspectTechnicalCrosswalk(shifted,preambleAuthority(shifted)),/preamble/);
 const altered=Buffer.from(raw);altered[5]^=1;assert.throws(()=>inspectTechnicalCrosswalk(altered,pin),/SHA/);
 const renamed=Buffer.from(raw.toString().replace('#ENA_FILE_PATH','ENA_FILE_PATH'));assert.throws(()=>inspectTechnicalCrosswalk(renamed,{...preambleAuthority(renamed),header:['ENA_FILE_PATH',...header.slice(1)]}),/first technical header/);
});

test('explicit preamble does not weaken row, line, required-field or column limits',()=>{
 const oversized=[...fakePreamble];oversized[0]='##'+'x'.repeat(TECHNICAL_LIMITS.lineBytes);
 const long=preambleFixture([row()],oversized);assert.throws(()=>inspectTechnicalCrosswalk(long,{...preambleAuthority(long),tableLayout:{format:'igsr-sequence-index-preamble-v1',headerLine:23,preamble:oversized}}),/preamble/);
 const many=preambleFixture(Array.from({length:TECHNICAL_LIMITS.rows+1},()=>row()));assert.throws(()=>inspectTechnicalCrosswalk(many,preambleAuthority(many)),/Row bound/);
 for(const value of [row()+'\textra',row(''),'',row().replace('FAKE_EXPERIMENT','')]){const raw=preambleFixture([value]);assert.throws(()=>inspectTechnicalCrosswalk(raw,preambleAuthority(raw)));}
 const crlf=Buffer.from(preambleFixture().toString().replaceAll('\n','\r\n'));const result=inspectTechnicalCrosswalk(crlf,preambleAuthority(crlf));assert.equal(result.tableLayout.preamble[0].rawLine,fakePreamble[0]+'\r');assert.equal(result.rows[0].sourceLine,24);
});
