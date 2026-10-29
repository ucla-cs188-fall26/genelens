import test from 'node:test';import assert from 'node:assert/strict';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';import {pythonRuntime} from '../server/python.js';
test('actual Python numeric diagnostic protocol is bounded optional and source files compile without numeric imports',async()=>{
 const directory=fileURLToPath(new URL('../problems/v4/ancestry-reference/',import.meta.url)),runtime=await pythonRuntime(),code=String.raw`import importlib.util,json,pathlib,sys
root=pathlib.Path(sys.argv[1]);spec=importlib.util.spec_from_file_location('diagnostic',root/'classifier_stage_diagnostic.py');module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
lines=[];ticks=iter(range(0,13000000,1000000));stage=module.create_numeric_diagnostic(True,sink=lines.append,clock=lambda:next(ticks))
for name in module.NUMERIC_STAGES:stage(name)
stage('numpy-begin')
def fail():raise AssertionError('disabled diagnostic accessed clock')
disabled=[];module.create_numeric_diagnostic(False,sink=disabled.append,clock=fail)('numpy-begin')
invalid=[];invalid_stage=module.create_numeric_diagnostic(True,sink=invalid.append,clock=lambda:0);invalid_stage('arbitrary-private-input');invalid_stage('numpy-begin')
def broken_sink(_value):raise RuntimeError('observer failed')
module.create_numeric_diagnostic(True,sink=broken_sink,clock=lambda:0)('numpy-begin')
compiled=[]
for name in ['numeric-predictor.py','predict-classifier.py','classifier_stage_diagnostic.py']:compile((root/name).read_text(encoding='utf-8'),name,'exec');compiled.append(name)
print(json.dumps({'lines':lines,'disabled':disabled,'invalid':invalid,'compiled':compiled,'numericImported':any(name in sys.modules for name in ['numpy','sklearn','scipy'])}))`;
 const result=spawnSync(runtime.exe,[...runtime.args,'-B','-c',code,directory],{windowsHide:true,encoding:'utf8',timeout:10000,maxBuffer:16384});assert.equal(result.error,undefined);assert.equal(result.status,0,result.stderr);assert.equal(result.stderr,'');const observed=JSON.parse(result.stdout),stages=['numpy-begin','numpy-end','sklearn-begin','sklearn-end','libsvm-begin','libsvm-end','artifact-begin','artifact-end','npz-begin','npz-end','validation-begin','validation-end'];assert.deepEqual(observed.lines.map(line=>JSON.parse(line.slice('BIOLENS_CLASSIFIER_NUMERIC '.length))),stages.map((stage,index)=>({stage,elapsedMs:index+1})));assert.ok(observed.lines.every(line=>line.length<=256));assert.deepEqual(observed.disabled,[]);assert.equal(observed.invalid.length,1);assert.equal(observed.invalid[0].includes('arbitrary-private-input'),false);assert.equal(JSON.parse(observed.invalid[0].slice('BIOLENS_CLASSIFIER_NUMERIC '.length)).stage,'numpy-begin');assert.equal(observed.numericImported,false);assert.equal(observed.compiled.length,3);
});
