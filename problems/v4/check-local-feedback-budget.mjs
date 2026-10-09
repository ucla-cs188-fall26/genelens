import {readFileSync} from 'node:fs';
import {benchmarkOrientationFailures,benchmarkOrientationLabel} from '../../e2e/helpers/benchmark-orientation.js';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {benchmarkProtocolFailures,benchmarkProtocolLabel} from '../../e2e/helpers/benchmark-acknowledgment.js';

// DOM-result and RAF-callback targets only. Not visible acknowledgement,
// compositor presentation, network latency or minimum-hardware certification.
export function localFeedbackBudgetFailures(report){
  const failures=[...benchmarkProtocolFailures(report),...benchmarkOrientationFailures(report)];
  const finite=value=>Number.isFinite(value)&&value>=0,operations=Array.isArray(report?.operations)?report.operations:[];
  const validWindow=op=>{
    const w=op?.frameWindow,times=w?.timestamps,intervals=w?.intervals;
    if(!finite(op?.start)||!finite(op?.end)||op.end-op.start<250||w?.start!==op.start||w?.end!==op.end||w.complete!==true||w.visibility!=='visible'||!Array.isArray(times)||!Array.isArray(intervals)||times.length<2||times.length!==intervals.length)return false;
    if(times.some((at,index)=>!finite(at)||at<op.start||at>op.end||!finite(intervals[index])||intervals[index]<=0||index>0&&(at<=times[index-1]||Math.abs(at-times[index-1]-intervals[index])>.001)))return false;
    // Keep the complete leading interval spanning input receipt. The trailing
    // interval is right-censored; a gap already >33ms cannot establish this gate.
    return times[0]-intervals[0]<=op.start&&op.end-times.at(-1)<=33;
  };
  if(report?.schema!=='biolens-local-feedback-benchmark/2')failures.push('Unsupported or unattributed benchmark schema.');
  if(report?.instrumented!==false||report?.cpuInstrumentation?.enabled||report?.timelineInstrumentation?.enabled||report?.commitInstrumentation?.enabled||report?.longFrameInstrumentation?.enabled||report?.phaseInstrumentation?.enabled)failures.push('Explicit instrumented:false required; profiled/undeclared observations are not budget evidence.');
  if(report?.scientific!==0||report?.errors?.length!==0||report?.unexpected?.length!==0)failures.push('Errors, unexpected requests or scientific submissions invalidate workload.');
  if(!report?.fixtureIdentity?.sequence||!report?.fixtureIdentity?.tracks||!report?.device?.gpu)failures.push('Declared fixture/device identity is required.');
  const profileIds=report?.fixtureIdentity?.requestedProfileIds,profileIdentityValid=Array.isArray(profileIds)&&profileIds.length>0&&profileIds.length<=100&&profileIds.every(id=>typeof id==='string')&&new Set(profileIds).size===profileIds.length&&report.fixtureIdentity.requestedProfileCount===profileIds.length&&report.fixtureIdentity.profileIdsSha256===createHash('sha256').update(JSON.stringify([...profileIds].sort())).digest('hex')&&Number.isInteger(report.fixtureIdentity.expectedModelWindows)&&report.fixtureIdentity.expectedModelWindows>0;
  if(!profileIdentityValid)failures.push('Explicit selected-profile IDs, count, hash and model-window scope required.');
  const motifValid=op=>{const m=op.identity?.motifs;return profileIdentityValid&&m?.status==='ready'&&m.enabled===true&&m.complete===true&&typeof m.capped==='boolean'&&typeof m.ambiguityPolicy==='string'&&m.windows===report.fixtureIdentity.expectedModelWindows&&m.evaluated===m.windows&&m.skipped===0&&Array.isArray(m.profileIds)&&JSON.stringify([...m.profileIds].sort())===JSON.stringify([...profileIds].sort())&&JSON.stringify(op.expectedProfileIds)===JSON.stringify(profileIds)&&op.expectedModelWindows===m.windows;};
  if(!Array.isArray(report?.operations)||report.operations.length!==100)failures.push('Exactly100 declared operation windows required.');
  const ids=new Set();let previousEnd=-1;
  for(const op of operations){if(typeof op?.id!=='string'||!op.id||ids.has(op.id)||!finite(op.start)||!finite(op.end)||op.start<previousEnd||op.end<op.start)failures.push('Operation IDs must be unique with finite ordered nonoverlapping timestamps.');ids.add(op?.id);previousEnd=op?.end;}
  for(const layout of ['Studio','Immersive']){
    const edits=operations.filter(op=>op?.layout===layout&&op.kind==='edit');
    const identityValid=op=>op.identity?.status==='ready'&&op.identity?.sourceVersionAvailable===true&&op.identity?.sequenceMatchesExpected===true&&op.identity?.revision!=null&&op.priorRevision!=null&&op.identity.revision!==op.priorRevision&&op.expectedIdentity?.owner==='perf-work'&&op.expectedIdentity?.genome==='custom'&&op.expectedIdentity?.chrom==='synthetic-benchmark'&&op.expectedIdentity?.start===0&&op.expectedIdentity?.domain==='project'&&['owner','genome','chrom','start','domain','sourceVersion'].every(key=>Object.hasOwn(op.expectedIdentity,key)&&op.identity[key]===op.expectedIdentity[key]);
    if(edits.length!==20||edits.some(op=>op.status!=='complete'||op.trusted!==true||!op.identityMatched||!identityValid(op)||!motifValid(op)||!finite(op.feedbackMs)||!finite(op.start)||!finite(op.end)||op.start+op.feedbackMs>op.end))failures.push(`${layout}: exactly20 trusted, identity-matched, complete motif-scope feedback samples required.`);
    else{const values=edits.map(op=>op.feedbackMs).sort((a,b)=>a-b);if(values[Math.ceil(values.length*.95)-1]>=100)failures.push(`${layout}: p95 local DOM feedback must be below100ms.`);}
    for(const kind of ['edit','selection','layout','pan']){
      const windows=operations.filter(op=>op?.layout===layout&&op.kind===kind),expected=kind==='edit'?20:10;
      if(windows.length!==expected||windows.some(op=>op.status!=='complete'||op.trusted!==true||!validWindow(op))){failures.push(`${layout} ${kind}: complete attributable RAF windows required.`);continue;}
      const intervals=windows.flatMap(op=>op.frameWindow.intervals),within=intervals.filter(ms=>ms<=33).length/intervals.length;
      if(within<.95)failures.push(`${layout} ${kind}: fewer than95% RAF callback intervals are within33ms.`);
    }
  }
  if(report?.editEvents!==40)failures.push('Exactly40 authoritative fixture edits required.');
  const resources=Array.isArray(report?.resources)?report.resources:[],byId=new Map(operations.filter(Boolean).map(op=>[op.id,op]));let previousSample=-1;
  const counts=new Map(),validNumbers=(value,keys)=>value===null||value&&keys.every(key=>finite(value[key]));
  for(const row of resources){const op=byId.get(row?.operationId);if(!op||!finite(row.at)||row.at<previousSample||row.at<op.start||row.at>op.end||!Object.hasOwn(row,'heap')||!Object.hasOwn(row,'renderer')||!validNumbers(row.heap,['used','total'])||row.heap&&row.heap.total<row.heap.used||!validNumbers(row.renderer,['geometries','textures','programs']))failures.push('Resource samples require ordered in-window attribution and explicit valid or null availability.');previousSample=row?.at;counts.set(row?.operationId,(counts.get(row?.operationId)||0)+1);}
  if(operations.length!==100||operations.some(op=>(counts.get(op?.id)||0)<2))failures.push('Each operation requires at least two attributed resource samples.');
  if(!Array.isArray(report?.requests))failures.push('Timestamped request attribution required.');
  return failures;
}
export function extractLocalFeedbackReports(value){const found=[];function visit(node){if(!node||typeof node!=='object')return;if(node.schema==='biolens-local-feedback-benchmark/2'){found.push(node);return;}if(typeof node.text==='string'&&node.text.startsWith('AUT42_RESULT ')){const report=JSON.parse(node.text.slice(13));if(report.schema==='biolens-local-feedback-benchmark/2')found.push(report);}for(const child of Object.values(node))if(child&&typeof child==='object')Array.isArray(child)?child.forEach(visit):visit(child);}visit(value);return found;}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{const reports=extractLocalFeedbackReports(JSON.parse(readFileSync(process.argv[2],'utf8')));if(!reports.length)throw Error('No schema2 local feedback observations found.');let failed=false;for(const report of reports){const errors=localFeedbackBudgetFailures(report);failed||=errors.length>0;console.log(`[${benchmarkProtocolLabel(report)}; ${benchmarkOrientationLabel(report)}] `+(errors.length?'FAIL DOM/RAF proxy budgets':'PASS DOM/RAF proxy budgets only'));for(const error of errors)console.error(error);}process.exitCode=failed?1:0;}catch(error){console.error(error.message);process.exitCode=1;}
}
