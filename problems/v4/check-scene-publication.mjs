import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const path=process.argv[2];
if(!path)throw Error('Pass the four-case scene-publication diagnostic JSON report.');
const html=process.argv.includes('--html');
const expected=html?['Studio:settings','Immersive:settings']:['Studio:range','Studio:settings','Immersive:range','Immersive:settings'];
const report=JSON.parse(await readFile(path,'utf8')),cases=[];
function walk(suite){
  for(const spec of suite.specs||[])for(const test of spec.tests||[])cases.push({title:spec.title,test});
  for(const child of suite.suites||[])walk(child);
}
for(const suite of report.suites||[])walk(suite);
assert.equal((report.errors||[]).length,0,'Report errors');
assert.equal(cases.length,expected.length,'Require all layout/operation cases');
const seen=new Set(),violations=[];
for(const {title,test} of cases){
  assert.equal(test.expectedStatus,'passed',title);
  assert.equal(test.results.length,1,`${title}: retries are not clean evidence`);
  const attempt=test.results[0];assert.equal(attempt.status,'passed',title);
  const attachments=attempt.attachments.filter(item=>item.name===(html?'scene-publication-stationary-html':'scene-publication-raf-raycast'));
  assert.equal(attachments.length,1,`${title}: require one observation`);
  const data=JSON.parse(Buffer.from(attachments[0].body,'base64').toString('utf8'));
  const key=`${data.layout}:${data.operation}`;
  assert.ok(expected.includes(key));
  assert.ok(!seen.has(key),'Duplicate case');seen.add(key);
  const {preflight,report:observation}=data,probe=observation.probe;
  assert.ok(preflight.point&&preflight.candidate?.id,'Nonvacuous identified preflight');
  assert.equal(preflight.geometry.truncated,false,'Preflight raycast truncated');
  assert.ok(preflight.geometry.hits.some(hit=>hit.trackId==='automatic-guides'&&hit.recordId===preflight.candidate.id));
  assert.equal(probe.reason,'observed-pending-and-old-guide-absent-two-raf-samples','Incomplete observation');
  assert.equal(probe.errors.length,0);assert.equal(observation.triggerDrops,0);
  assert.ok(observation.heldResponses>0,'Real replacement worker response must be held');
  if(html){
    assert.equal(probe.domBefore.tooltip.visible,true,'Require positive visible tooltip before input');
    assert.equal(probe.domBefore.label.visible,true,'Require positive visible guide label before input');
    assert.equal(probe.pointerDropped,0,'Incomplete pointer evidence');
    assert.equal(probe.pointerEvents.length,0,'Pointer movement/out prevents attributing hover removal solely to invalidation');
  }
  let pending=0;
  for(const sample of probe.samples){
    assert.ok(Number.isFinite(sample.at));assert.ok(sample.geometry);
    assert.equal(sample.geometry.truncated,false,'Sample raycast truncated');
    const old=sample.geometry.hits.some(hit=>hit.trackId==='automatic-guides'&&hit.recordId===preflight.candidate.id);
    assert.equal(sample.oldGuide,old,'Derived old-guide flag disagrees with actual hit IDs');
    if(sample.requestedChanged&&sample.local?.status==='pending'){
      pending++;if(old)violations.push({case:key,at:sample.at,record:preflight.candidate.id});
      if(html){
        assert.equal(typeof sample.dom?.tooltip?.visible,'boolean');
        assert.equal(typeof sample.dom?.label?.visible,'boolean');
        assert.ok(Number.isInteger(sample.dom.visibleTooltips)&&sample.dom.visibleTooltips>=0);
        assert.ok(Number.isInteger(sample.dom.visibleGuideLabels)&&sample.dom.visibleGuideLabels>=0);
        if(sample.dom.tooltip.visible||sample.dom.label.visible||sample.dom.visibleTooltips||sample.dom.visibleGuideLabels)violations.push({case:key,at:sample.at,dom:sample.dom});
      }
    }
  }
  assert.ok(pending>=2,'Missing committed pending observations');
}
console.log(JSON.stringify({cases:seen.size,html,violations,scope:'Complete bounded RAF raycast and optional DOM visibility samples only; absence cannot exclude unsampled intervals or prove physical display atomicity.'},null,2));
if(violations.length)process.exitCode=1;
