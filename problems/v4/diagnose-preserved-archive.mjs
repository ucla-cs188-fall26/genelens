import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';

const [snapshot,firstFile,workFile,output]=process.argv.slice(2);
if(process.argv.includes('--instrumented'))globalThis.__ARCHIVE_BOUNDS_EVENTS=[];
if(!snapshot||!firstFile||!workFile||!output)throw Error('Usage: snapshot first-compact.json second-workspace.json output.json');
const {createProjectArchive,verifyProjectArchive}=await import(pathToFileURL(path.join(snapshot,'shared/project-archive.js')));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const firstRaw=fs.readFileSync(firstFile),workRaw=fs.readFileSync(workFile),first=JSON.parse(firstRaw),work=JSON.parse(workRaw);
const bytes=value=>Buffer.byteLength(JSON.stringify(value));
const describe=value=>value===undefined?{absent:true}:({bytes:bytes(value),sha256:digest(JSON.stringify(value)),...(Array.isArray(value)?{length:value.length}:value&&typeof value==='object'?{fields:Object.fromEntries(Object.entries(value).map(([key,item])=>[key,{bytes:bytes(item),kind:Array.isArray(item)?'array':typeof item,...(Array.isArray(item)?{length:item.length}:{})}]))}:{})});
const evidence=first.archive.sections.evidence;
const inferred={evidence:evidence.displayedSnapshot,automatic:evidence.automaticSnapshot,viewedState:work.state,historyIndex:null,draft:null};
const report={scope:'Read-only Node reproduction using exact frozen helpers and preserved input files. First archive options are observed in saved sections; using them with current state is an explicitly inferred second App capture, not captured second-export JavaScript locals. No browser/native attribution.',node:process.version,snapshot,inputFiles:[{path:firstFile,bytes:firstRaw.length,sha256:digest(firstRaw)},{path:workFile,bytes:workRaw.length,sha256:digest(workRaw)}],workspaceId:work.id,firstArchive:describe(first),firstPhysicalSerializationReconstruction:{compactBytes:firstRaw.length,prettyBytes:Buffer.byteLength(JSON.stringify(first,null,2)),note:'Pretty bytes reconstructed from original App JSON.stringify(bundle,null,2), not a retained physical download.'},observedFirstOptions:{evidence:describe(inferred.evidence),automatic:describe(inferred.automatic),viewedState:describe(first.archive.sections.views)},currentState:describe(work.state),modes:[]};
for(const [name,options]of [['no-options',{}],['inferred-App-options',inferred]]){
 const result={name,inputCaptureBytes:bytes({workspace:work,...options})},start=performance.now();
 try{const archive=await createProjectArchive(work,options);result.createMs=performance.now()-start;result.outputBytes=bytes(archive);result.outputSha256=digest(JSON.stringify(archive));result.sections=Object.fromEntries(Object.entries(archive.archive.sections).map(([key,value])=>[key,describe(value)]));result.snapshotPool=archive.archive.snapshotPool.map(item=>({field:item.field,id:item.id,bytes:bytes(item.value)}));result.ancestorPool=archive.archive.ancestorPool.map(item=>({id:item.id,bodyBytes:bytes(item.body),replacementCount:item.replacements.length}));const verifyStart=performance.now();await verifyProjectArchive(archive);result.verifyMs=performance.now()-verifyStart;result.status='created-and-verified';}
 catch(error){result.createMs=performance.now()-start;result.status='rejected';result.error={name:error.name,message:error.message,stack:error.stack};}
 if(Array.isArray(globalThis.__ARCHIVE_BOUNDS_EVENTS))result.diagnosticBounds=globalThis.__ARCHIVE_BOUNDS_EVENTS.splice(0);
 report.modes.push(result);
}
fs.writeFileSync(output,JSON.stringify(report,null,2),{flag:'wx'});
console.log(JSON.stringify({output,inputFiles:report.inputFiles,physical:report.firstPhysicalSerializationReconstruction,automatic:report.observedFirstOptions.automatic,modes:report.modes.map(({name,status,error,createMs,verifyMs,outputBytes})=>({name,status,error,createMs,verifyMs,outputBytes}))}));
