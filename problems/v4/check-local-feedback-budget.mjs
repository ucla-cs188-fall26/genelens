import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

// DOM-result and RAF-callback targets only. Not visible acknowledgement,
// compositor presentation, network latency or minimum-hardware certification.
export function localFeedbackBudgetFailures(report){
  const failures=[];
  if(report?.schema!=='biolens-local-feedback-benchmark/2')failures.push('Unsupported or unattributed benchmark schema.');
  if(report?.instrumented)failures.push('Profiled observations are diagnostic, not budget evidence.');
  if(report?.scientific!==0||report?.errors?.length!==0||report?.unexpected?.length!==0)failures.push('Errors, unexpected requests or scientific submissions invalidate workload.');
  if(!report?.fixtureIdentity?.sequence||!report?.fixtureIdentity?.tracks||!report?.device?.gpu)failures.push('Declared fixture/device identity is required.');
  if(!Array.isArray(report?.operations)||report.operations.length!==100)failures.push('Exactly100 declared operation windows required.');
  for(const layout of ['Studio','Immersive']){
    const edits=(report?.operations||[]).filter(op=>op.layout===layout&&op.kind==='edit');
    const identityValid=op=>op.identity?.status==='ready'&&op.identity?.sourceVersionAvailable===true&&op.identity?.sequenceMatchesExpected===true&&op.identity?.revision!=null&&op.priorRevision!=null&&op.identity.revision!==op.priorRevision&&op.expectedIdentity?.owner==='perf-work'&&op.expectedIdentity?.genome==='custom'&&op.expectedIdentity?.chrom==='synthetic-benchmark'&&op.expectedIdentity?.start===0&&op.expectedIdentity?.domain==='project'&&['owner','genome','chrom','start','domain','sourceVersion'].every(key=>Object.hasOwn(op.expectedIdentity,key)&&op.identity[key]===op.expectedIdentity[key]);
    if(edits.length!==20||edits.some(op=>op.status!=='complete'||op.trusted!==true||!op.identityMatched||!identityValid(op)||!Number.isFinite(op.feedbackMs)||op.feedbackMs<0))failures.push(`${layout}: exactly20 trusted, identity-matched, uncensored feedback samples required.`);
    else{const values=edits.map(op=>op.feedbackMs).sort((a,b)=>a-b);if(values[Math.ceil(values.length*.95)-1]>=100)failures.push(`${layout}: p95 local DOM feedback must be below100ms.`);}
    for(const kind of ['edit','selection','layout','pan']){
      const windows=(report?.operations||[]).filter(op=>op.layout===layout&&op.kind===kind),expected=kind==='edit'?20:10;
      if(windows.length!==expected||windows.some(op=>op.status!=='complete'||op.trusted!==true||!op.frameWindow?.complete||op.frameWindow.visibility!=='visible'||!Array.isArray(op.frameWindow.intervals)||op.frameWindow.intervals.length<2||op.frameWindow.intervals.some(value=>!Number.isFinite(value)||value<0))){failures.push(`${layout} ${kind}: complete attributable RAF windows required.`);continue;}
      const intervals=windows.flatMap(op=>op.frameWindow.intervals),within=intervals.filter(ms=>ms<=33).length/intervals.length;
      if(within<.95)failures.push(`${layout} ${kind}: fewer than95% RAF callback intervals are within33ms.`);
    }
  }
  if(report?.editEvents!==40)failures.push('Exactly40 authoritative fixture edits required.');
  if(!Array.isArray(report?.resources)||report.resources.length<2)failures.push('Resource time series required (unavailable fields must be explicit).');
  if(!Array.isArray(report?.requests))failures.push('Timestamped request attribution required.');
  return failures;
}
export function extractLocalFeedbackReports(value){const found=[];function visit(node){if(!node||typeof node!=='object')return;if(node.schema==='biolens-local-feedback-benchmark/2'){found.push(node);return;}if(typeof node.text==='string'&&node.text.startsWith('AUT42_RESULT ')){const report=JSON.parse(node.text.slice(13));if(report.schema==='biolens-local-feedback-benchmark/2')found.push(report);}for(const child of Object.values(node))if(child&&typeof child==='object')Array.isArray(child)?child.forEach(visit):visit(child);}visit(value);return found;}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{const reports=extractLocalFeedbackReports(JSON.parse(readFileSync(process.argv[2],'utf8')));if(!reports.length)throw Error('No schema2 local feedback observations found.');let failed=false;for(const report of reports){const errors=localFeedbackBudgetFailures(report);failed||=errors.length>0;console.log(errors.length?'FAIL DOM/RAF proxy budgets':'PASS DOM/RAF proxy budgets only');for(const error of errors)console.error(error);}process.exitCode=failed?1:0;}catch(error){console.error(error.message);process.exitCode=1;}
}
