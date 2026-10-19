import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {parseImport} from '../../shared/import-format.js';
import {verifyProjectArchive} from '../../shared/project-archive.js';
const directory='D:/BioLens-Verification-Archive/archive-import-diagnosis-86c6114-v1';
let text;
for(const line of fs.readFileSync(`${directory}/1-trace.trace`,'utf8').split('\n')){
 if(line.length<20_000_000)continue;
 const value=JSON.parse(line).snapshot?.html?.[4]?.[3]?.[2]?.[6]?.[2]?.[3]?.[8]?.[1]?.__playwright_value_;
 if(typeof value==='string'&&Buffer.byteLength(value)===17_876_951){text=value;break;}
}
if(!text)throw Error('Exact physical archive snapshot was not found.');
const bytes=Buffer.from(text),digest=createHash('sha256').update(bytes).digest('hex');
fs.writeFileSync(`${directory}/exact-physical-archive.json`,bytes,{flag:'wx'});
console.log(JSON.stringify({bytes:bytes.length,sha256:digest}));
let start=performance.now();const parsed=parseImport(text,{format:'project'});console.log(JSON.stringify({phase:'parseImport',ms:performance.now()-start}));
start=performance.now();await verifyProjectArchive(parsed.project);console.log(JSON.stringify({phase:'verifyProjectArchive',ms:performance.now()-start}));
