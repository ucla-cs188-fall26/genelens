// Explicit diagnostic scheduling only. Never substitutes for normal full-suite
// acceptance; does not edit npm test, assertions, deadlines or test selection.
import path from 'node:path';
import {readFile,lstat,mkdir,open,writeFile} from 'node:fs/promises';
import {parseArgs} from 'node:util';
import {resolveBrowserPython} from '../v4/resolve-browser-python.mjs';
import {requireFullUnitScript,withUnitEnvironment,launchNode} from '../v4/run-unit-verification.mjs';

const {values}=parseArgs({options:{repository:{type:'string'},'python-executable':{type:'string'},output:{type:'string'}},strict:true,allowPositionals:false});
const archive=path.resolve('D:/BioLens-Verification-Archive'),repo=path.resolve(values.repository||''),destination=path.resolve(values.output||''),relative=path.relative(archive,destination);
if(!path.isAbsolute(values.repository||'')||!path.isAbsolute(values.output||'')||!relative||relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))throw Error('Explicit repository and fresh output below D evidence archive required');
for(let current=destination;;current=path.dirname(current)){
 try{if((await lstat(current)).isSymbolicLink())throw Error('Reparse evidence path');}catch(error){if(error.code!=='ENOENT')throw error;}
 if(path.dirname(current)===current)break;
}
const python=await resolveBrowserPython(values['python-executable']);
requireFullUnitScript(JSON.parse(await readFile(path.join(repo,'package.json'),'utf8')));
await mkdir(destination);const temp=path.join(destination,'temp');await mkdir(temp);
const log=await open(path.join(destination,'test.log'),'wx'),keys=['BIOLENS_PYTHON','TEMP','TMP','BIOLENS_SOCKET_LIFECYCLE_DIAGNOSTIC','BIOLENS_CLASSIFIER_STAGE_DIAGNOSTIC'];
const before=Object.fromEntries(keys.map(key=>[key,process.env[key]??null]));
const args=['--test','--test-concurrency=1','tests/*.test.js'];
const receipt={schema:'biolens-serial-unit-diagnostic/1',acceptanceEligible:false,reason:'Explicit serial scheduling differs from the normal full-suite command; retain original failures.',repository:repo,python,command:{executable:process.execPath,args},startedAt:new Date().toISOString(),before,exitCode:null,signal:null,passed:false};
try{
 delete process.env.BIOLENS_SOCKET_LIFECYCLE_DIAGNOSTIC;delete process.env.BIOLENS_CLASSIFIER_STAGE_DIAGNOSTIC;
 Object.assign(receipt,await withUnitEnvironment(python,temp,()=>launchNode(process.execPath,args,{cwd:repo,env:{...process.env},log})));
 receipt.passed=receipt.exitCode===0&&receipt.signal===null;
}catch(error){receipt.error=String(error?.message||error);}
finally{
 for(const key of keys.slice(3)){if(before[key]===null)delete process.env[key];else process.env[key]=before[key];}
 await log.close();receipt.finishedAt=new Date().toISOString();receipt.environmentRestored=keys.every(key=>(process.env[key]??null)===before[key]);
 await writeFile(path.join(destination,'result.json'),JSON.stringify(receipt,null,2),{flag:'wx'});
}
console.log(JSON.stringify({output:destination,...receipt}));
process.exitCode=receipt.passed&&receipt.environmentRestored?0:1;
