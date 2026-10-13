import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';

// Generated fixture data is one real public reference row, never a constructed
// person. Run only against previously independently identity-verified inputs.
// This extractor checks artifact digests, not the separate identity proof.
const [directory,output]=process.argv.slice(2);
if(!directory||!output)throw Error('Provide pinned reference directory and output JSON path.');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
if(fs.statSync(path.join(directory,'GRCH37.sites.bin.gz')).size>6000000||fs.statSync(path.join(directory,'samples.panel')).size>100000)throw Error('Reference input exceeds pinned artifact bounds.');
const compressed=fs.readFileSync(path.join(directory,'GRCH37.sites.bin.gz'));
const panelBytes=fs.readFileSync(path.join(directory,'samples.panel'));
if(sha(compressed)!=='61cf27b489292bc8c5670199845f690667b64bfa58035aa3a67d4474c7c1e0ef')throw Error('Reference matrix artifact differs from pinned source.');
if(sha(panelBytes)!=='b4023dc6ee2d62ee89c8d4d347db4d348e65518d66d346574cdae7a4bbd76858')throw Error('Official sample panel differs from pinned source.');
const rows=panelBytes.toString('utf8').trim().split(/\r?\n/).slice(1).map(line=>line.trim().split(/\s+/));
if(rows.length!==2504||rows[0][0]!=='HG00096'||rows[0][2]!=='EUR')throw Error('Unexpected verified reference sample order.');
const matrix=gunzipSync(compressed,{maxOutputLength:23770*2504});
if(matrix.length!==23770*2504)throw Error('Reference matrix shape differs.');
const dosages=Array.from({length:23770},(_,marker)=>matrix[marker*2504]);
if(dosages.some(value=>value>3)||dosages.some(value=>value===3))throw Error('Expected complete public row 0.');
const fixture={schema:'biolens-public-reference-browser-fixture/1',sample:rows[0][0],population:rows[0][1],superPopulation:rows[0][2],row:0,assembly:'hg19',upstreamCommit:'1d340cd3e87623c8c58b4a82b18f33ba532101aa',matrixArtifactSha256:sha(compressed),samplePanelSha256:sha(panelBytes),markerCount:23770,dosages,interpretation:'Actual public reference row, not a synthetic person; smoke/integration observation, not an additional held-out accuracy claim.'};
fs.writeFileSync(output,JSON.stringify(fixture)+'\n',{flag:'wx'});
process.stdout.write(JSON.stringify({sample:fixture.sample,markers:dosages.length,bytes:fs.statSync(output).size,sha256:sha(fs.readFileSync(output))})+'\n');
