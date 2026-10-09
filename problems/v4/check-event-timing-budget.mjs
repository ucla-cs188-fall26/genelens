import {readFileSync} from 'node:fs';
import {benchmarkOrientationFailures,benchmarkOrientationLabel} from '../../e2e/helpers/benchmark-orientation.js';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {benchmarkProtocolFailures,benchmarkProtocolLabel} from '../../e2e/helpers/benchmark-acknowledgment.js';

// This gate covers only discrete Event Timing acknowledgment. It does not
// certify frame presentation, local-result completion or a minimum device.
export function eventTimingBudgetFailures(report) {
  const failures=[...benchmarkProtocolFailures(report),...benchmarkOrientationFailures(report)];
  if(report?.instrumented===true)failures.push('Instrumented timing is diagnostic, not acceptance evidence.');
  for(const [field,label] of [['cpuInstrumentation','CPU'],['timelineInstrumentation','Timeline'],['commitInstrumentation','Commit/trigger'],['phaseInstrumentation','Input/render/worker phase']]){
    if(report?.[field]?.enabled)failures.push(`${label}-instrumented timing is diagnostic, not acceptance evidence.`);
  }
  if(!report?.calibrationBefore?.delivered||!report?.calibrationAfter?.delivered)failures.push('Both Event Timing calibration probes must be delivered.');
  if(report?.scientific!==0||!Array.isArray(report?.errors)||report.errors.length||!Array.isArray(report?.unexpected)||report.unexpected.length)failures.push('Workload contains errors, unexpected requests or scientific submissions.');
  if(!Array.isArray(report?.operations)||report.operations.length!==40)failures.push('Exactly 40 workload operations are required.');
  for(const layout of ['Studio','Immersive'])for(const kind of ['keyboard-substitution','dock-toggle']){
    const label=`${layout} ${kind}`;
    const samples=(report?.operations||[]).filter(op=>op.layout===layout&&op.kind===kind);
    if(samples.length!==10||samples.some(op=>op.status!=='observed'||!op.visibleVerified||op.events?.length!==1||op.events[0].trusted!==true||op.entries?.length!==1||!Number.isFinite(op.duration)||op.duration<0||op.duration!==op.entries[0].duration)){
      failures.push(`${label}: all 10 trusted, completed, uncensored samples must be observed.`);continue;
    }
    const values=samples.map(op=>op.duration).sort((a,b)=>a-b),p95=values[Math.ceil(values.length*.95)-1];
    // Event Timing values are quantized to 8ms. A boundary overlap is not a pass.
    if(p95+4>=50)failures.push(`${label}: p95 ${p95}ms (upper quantization bound ${p95+4}ms) does not establish <50ms.`);
  }
  return failures;
}

export function extractEventTimingReports(value){
  if(Array.isArray(value?.operations))return [value];
  const found=[];
  function visit(node){
    if(!node||typeof node!=='object')return;
    if(typeof node.text==='string'&&node.text.startsWith('AUT42_EVENT_TIMING '))found.push(JSON.parse(node.text.slice('AUT42_EVENT_TIMING '.length).trim()));
    for(const child of Object.values(node))if(child&&typeof child==='object')Array.isArray(child)?child.forEach(visit):visit(child);
  }
  visit(value);return found;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    if(process.argv.length!==3)throw new Error('Usage: node problems/v4/check-event-timing-budget.mjs <observation-or-Playwright-report.json>');
    const reports=extractEventTimingReports(JSON.parse(readFileSync(process.argv[2],'utf8')));
    if(!reports.length)throw new Error('No Event Timing observations found.');
    let failed=false;
    reports.forEach((report,index)=>{
      const failures=eventTimingBudgetFailures(report);failed ||= failures.length>0;
      console.log(`Observation ${index+1} [${benchmarkProtocolLabel(report)}; ${benchmarkOrientationLabel(report)}]: ${failures.length?'FAIL':'PASS'} discrete acknowledgment budget only`);
      failures.forEach(message=>console.error(`  ${message}`));
    });
    process.exitCode=failed?1:0;
  }catch(error){console.error(error.message);process.exitCode=1;}
}
