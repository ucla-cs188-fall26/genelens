import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readNavigationDiagnosticBoundary} from '../e2e/helpers/navigation-diagnostic-boundary.js';
const key='BIOLENS_NAVIGATION_DIAGNOSTIC_BOUNDARY',flags=['BIOLENS_NAVIGATION_CPU_DIAGNOSTIC','BIOLENS_NAVIGATION_COLD_CPU_DIAGNOSTIC','BIOLENS_PHASE_TRACE','BIOLENS_TIMELINE_TRACE','BIOLENS_INPUT_PRESENTATION_TRACE'];
test('no override retains exact original crypto random expression and distribution',()=>{
 const source=readFileSync(new URL('../e2e/v5-navigation-http-readiness.spec.js',import.meta.url),'utf8'),expression=source.match(/const boundary=([^;]+);/)[1];assert.equal(expression,'diagnosticBoundary??10000000+(crypto.getRandomValues(new Uint32Array(1))[0]%40)*100000');
 assert.equal(readNavigationDiagnosticBoundary({}),null);for(const flag of flags)assert.equal(readNavigationDiagnosticBoundary({[flag]:'1'}),null);
 for(const word of [...Array(40).keys(),4294967295]){let calls=0;const crypto={getRandomValues(array){calls++;array[0]=word;return array;}},actual=new Function('diagnosticBoundary','crypto','return '+expression)(null,crypto);assert.equal(actual,10000000+(word%40)*100000);assert.equal(calls,1);}
});
test('normal acceptance rejects every supplied boundary even when eligible',()=>{for(const raw of ['10000000','13800000','13900000',''])assert.throws(()=>readNavigationDiagnosticBoundary({[key]:raw}),/diagnostic-only/);assert.throws(()=>readNavigationDiagnosticBoundary({[key]:'13800000',BIOLENS_PHASE_TIMELINE:'1'}),/diagnostic-only/);});
test('each existing diagnostic flag permits only original eligible canonical loci',()=>{for(const flag of flags){for(const value of [10000000,13800000,13900000])assert.equal(readNavigationDiagnosticBoundary({[key]:String(value),[flag]:'1'}),value);for(const raw of ['9999999','14000000','13800001','13800000.0',' 13800000','013800000','+13800000','1.38e7','NaN','Infinity','9007199254740992',13800000,null])assert.throws(()=>readNavigationDiagnosticBoundary({[key]:raw,[flag]:'1'}),/boundary/);}});

test('presentation boundary replay requires the explicit trace value and keeps recorded slow loci',()=>{for(const value of ['0','true','',undefined])assert.throws(()=>readNavigationDiagnosticBoundary({[key]:'10600000',BIOLENS_INPUT_PRESENTATION_TRACE:value}),/diagnostic-only/);for(const value of ['10600000','13900000'])assert.equal(readNavigationDiagnosticBoundary({[key]:value,BIOLENS_INPUT_PRESENTATION_TRACE:'1'}),Number(value));});
