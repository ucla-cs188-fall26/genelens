"""One fresh quiet native40 on exact44d2. Import grants no process authority."""
import argparse
import base64
import hashlib
import json
import os
import pathlib
import shutil
import subprocess
import tarfile
import importlib.util

HERE=pathlib.Path(__file__).resolve().parent
def load(name):
    spec=importlib.util.spec_from_file_location('quiet44_'+name.replace('-','_'),HERE/(name+'.py'))
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
base=load('run-native-phase-frozen');policy=base.policy
# Extend only this private imported launcher instance. The original phase
# launcher file/behavior/authority are never modified.
base.CLOSURE=(*base.CLOSURE,'public','problems/v4/check-event-timing-budget.mjs')
COMMIT='44d2f3ee0073211563e137cd8011843c822724b5'
CAPTURE_NAME='v4-quiet-native44-44d2f3e-v1'
BUILD_RECEIPT=base.ARCHIVE/'node/evidence-source-predicate-44d2f3e-clean-build-db0da9feb3054d43a510d3f7d980b0ef/build.log'
CLOSURE=('run-quiet-native44-frozen.py','run-native-phase-frozen.py','native-phase-plan.py','native-phase-windows-job.py','native-phase-authority.py')
DIST_PATHS=frozenset(('index.html','third-party/hash-wasm.txt',*('assets/'+name for name in (
 'AlphaFoldPanel-BM8ePhHl.js','automatic-analysis.worker-CGH8shVf.js','ComputationPolicyControls-DAchSXww.js',
 'editor-draft-hash-wasm-C3Z5Vkzd.js','GenomeScene-DHSzDyvF.js','historical-tool-snapshot-Dc1hfuF3.js',
 'import-worker-DPtXKm3G.js','index-BV8NgaIW.js','index-DUTIOwQG.css','jaspar-vertebrates-2026-data-DjgNOPvL.js',
 'LocalComputationPolicyControls-CmYFsXYP.js','OptimizationPanel-BKsMIVHQ.js','ResearchPanel-BBgec1pj.js',
 'TrainingPanel-CoErpQrg.js','use-submission-identity-BrI7RzZE.js'))))

def validate_plan(value):
    keys={'schema','approvedFor','commit','baseline','captureName','buildInventorySha256','buildReceiptSha256','fullDiscoverySha256','fullCaseCount','fullFileCount','launcherSourceSha256','nativeFixtureBlob'}
    if type(value)is not dict or set(value)!=keys or value['schema']!='biolens-quiet-native44-root-plan/1' or value['approvedFor']!='one-original-native40-quiet-strict-gate' or value['commit']!=COMMIT or value['baseline']!=COMMIT or value['captureName']!=CAPTURE_NAME: raise ValueError('Exact one-shot quiet44 plan required')
    if type(value['fullCaseCount'])is not int or value['fullCaseCount']!=691 or type(value['fullFileCount'])is not int or value['fullFileCount']!=172 or value['nativeFixtureBlob']!=policy.CURRENT_NATIVE_FIXTURE_BLOB: raise ValueError('Original native fixture and full691/172 required')
    if type(value['launcherSourceSha256'])is not dict or set(value['launcherSourceSha256'])!=set(CLOSURE): raise ValueError('Complete quiet launcher source closure required')
    for pin in [value[k] for k in ('buildInventorySha256','buildReceiptSha256','fullDiscoverySha256')]+list(value['launcherSourceSha256'].values()):policy.authorized(pin,'Metadata')
    return value

def validate_inventory(value,receipt):
    if type(value)is not dict or set(value)!={'schema','buildSourceCommit','buildReceiptSha256','files','embeddedWasmAsset'} or value['schema']!='biolens-full-dist-inventory/1' or value['buildSourceCommit']!=COMMIT or value['buildReceiptSha256']!=receipt or type(value['files'])is not dict or set(value['files'])!=DIST_PATHS or value['embeddedWasmAsset']!=policy.EMBEDDED_WASM: raise ValueError('Exact quiet44 complete17 build inventory required')
    for item in value['files'].values():
        if type(item)is not dict or set(item)!={'sha256','bytes'} or type(item['bytes'])is not int or item['bytes']<0:raise ValueError('Literal whole asset inventory required')
        policy.authorized(item['sha256'],'Asset')
    if value['files'][policy.EMBEDDED_WASM['path']]!={key:policy.EMBEDDED_WASM[key] for key in ('bytes','sha256')}:raise ValueError('Exact embedded WASM bytes/hash required')
    return value

def environment(original,capture,python,report):
    env=dict(original)
    for name in policy.TOUCHED:env.pop(name,None)
    env.update(TEMP=str(capture/'temp'),TMP=str(capture/'temp'),BIOLENS_DATA=str(capture/'data'),BIOLENS_PYTHON=str(python),BIOLENS_ACK_MODE='production-compact',BIOLENS_BENCHMARK_STRAND='forward',BIOLENS_E2E_PRODUCTION='1',BIOLENS_E2E_PORT='3114',BIOLENS_NATIVE_GPU='1',PLAYWRIGHT_JSON_OUTPUT_FILE=str(report))
    return env

def verify(plan_sha):
    policy.authorized(plan_sha,'Explicit quiet preparation plan')
    raw=base.raw(base.ROOT_PLAN)
    if hashlib.sha256(raw).hexdigest()!=plan_sha:raise ValueError('Quiet root plan changed')
    plan=validate_plan(json.loads(raw))
    for name,pin in plan['launcherSourceSha256'].items():
        if base.sha(HERE/name)!=pin:raise ValueError('Quiet launcher source changed')
    for path,key in ((base.BUILD_INVENTORY,'buildInventorySha256'),(base.BUILD_RECEIPT,'buildReceiptSha256'),(base.EXPECTED_DISCOVERY,'fullDiscoverySha256')):
        if base.sha(path)!=plan[key]:raise ValueError('Quiet original metadata changed')
    if base.BUILD_RECEIPT!=BUILD_RECEIPT.resolve(strict=True):raise ValueError('Original44 clean-build receipt path required')
    inventory=validate_inventory(json.loads(base.raw(base.BUILD_INVENTORY)),plan['buildReceiptSha256'])
    capture=base.CAPTURES/CAPTURE_NAME;base.safe(base.CAPTURES);base.safe(capture)
    return plan,capture,inventory,json.loads(base.raw(base.EXPECTED_DISCOVERY))

def configure(args):
    base.configure_runtime(args.repository_path,args.python_executable,args.dependency_root)
    base.configure_metadata({'rootPlan':args.root_plan,'buildInventory':args.build_inventory,'buildReceipt':args.build_receipt,'expectedDiscovery':args.expected_discovery})
    if base.git('rev-parse','HEAD')!=COMMIT:raise ValueError('Exact44 checkout HEAD required')

def owned(arguments,snapshot,env,stdout,receipt,seconds):
    before=(os.environ.get('TEMP'),os.environ.get('TMP'))
    try:
        result=base.load('native-phase-windows-job').run_owned(arguments,snapshot,env,stdout,seconds)
    except Exception as error:
        base.publish(receipt,{'error':repr(error),'callerTempTmpUnchanged':before==(os.environ.get('TEMP'),os.environ.get('TMP')),'ownershipAbsenceProven':False});raise
    result={**result,'callerTempTmpUnchanged':before==(os.environ.get('TEMP'),os.environ.get('TMP'))}
    base.publish(receipt,result)
    if not result['callerTempTmpUnchanged']or result.get('ownedJobActiveProcessesAfterCleanup')!=0:raise ValueError('Owned cleanup or caller environment restoration failed')
    base.port_clear()
    return result

def prepare(args):
    policy.authorized(args.plan_sha256,'Explicit quiet preparation plan') # Before IO.
    configure(args);plan,capture,inventory,expected=verify(args.plan_sha256);base.port_clear()
    if capture.exists():raise ValueError('Fresh one-shot capture only; no reroll/overwrite')
    base.verify_source(COMMIT,COMMIT,native_fixture_blob=policy.CURRENT_NATIVE_FIXTURE_BLOB);base.verify_dist(base.REPO/'dist',inventory)
    node,python,dependencies=base.dependency_identity()
    capture.mkdir();snapshot=capture/'snapshot';snapshot.mkdir();(capture/'temp').mkdir();(capture/'data').mkdir()
    try:
        archive=capture/'runtime.tar';base.git('archive','--format=tar','--output='+str(archive),COMMIT)
        with tarfile.open(archive,'r:')as source:
            if any(m.issym()or m.islnk()or m.isdev()or m.name.startswith('/')or '..'in pathlib.PurePosixPath(m.name).parts for m in source.getmembers()):raise ValueError('Unsafe source archive')
            source.extractall(snapshot,filter='data')
        shutil.copytree(base.REPO/'dist',snapshot/'dist')
        result=subprocess.run([shutil.which('cmd')or 'cmd.exe','/d','/c','mklink','/J',str(snapshot/'node_modules'),str(base.DEPENDENCY_ROOT)],stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=30,shell=False)
        if result.returncode:raise ValueError('Owned snapshot dependency junction failed')
        base.validate_snapshot_dependencies(snapshot)
        sources=base.verify_source(COMMIT,COMMIT,snapshot,native_fixture_blob=policy.CURRENT_NATIVE_FIXTURE_BLOB);base.verify_dist(snapshot/'dist',inventory)
        env=environment(os.environ,capture,python,capture/'full-discovery.json');cli=snapshot/'node_modules/@playwright/test/cli.js'
        full_job=owned([node,cli,'test','--list','--reporter=json'],snapshot,env,capture/'full-discovery-stdout.txt',capture/'full-discovery-job.json',120)
        if full_job['timedOut']or full_job['exitCode']!=0:raise ValueError('Actual full discovery failed')
        env['PLAYWRIGHT_JSON_OUTPUT_FILE']=str(capture/'native-discovery.json')
        native_job=owned([node,cli,'test','e2e/v4-event-timing.spec.js','--list','--reporter=json'],snapshot,env,capture/'native-discovery-stdout.txt',capture/'native-discovery-job.json',120)
        if native_job['timedOut']or native_job['exitCode']!=0:raise ValueError('Actual selected discovery failed')
        selected=policy.validate_manifests(json.loads(base.raw(capture/'full-discovery.json')),json.loads(base.raw(capture/'native-discovery.json')),expected,plan)
        receipt={'schema':'biolens-quiet-native44-prepared/1','rootPlanSha256':args.plan_sha256,'commit':COMMIT,'source':sources,'dependencies':dependencies,'selectedId':selected,'fullDiscoverySha256':base.sha(capture/'full-discovery.json'),'nativeDiscoverySha256':base.sha(capture/'native-discovery.json'),'repository':str(base.REPO),'pythonExecutable':str(python),'dependencyRoot':str(base.DEPENDENCY_ROOT),'metadataPaths':base.metadata_identity(),'captureStarted':False,'quietNativeOnly':True,'environment':{key:env.get(key)for key in policy.TOUCHED}}
        print('PREPARED ONLY SHA256='+base.publish(capture/'prepared.json',receipt),flush=True)
    except Exception as error:
        base.publish(capture/'prepare-rejected.json',{'error':repr(error),'captureStarted':False});raise

def validate_observation(value):
    import math,re
    if value.get('instrumented')is True or any(value.get(key,{}).get('enabled')for key in ('cpuInstrumentation','timelineInstrumentation','commitInstrumentation','phaseInstrumentation')):raise ValueError('Quiet evidence must not be instrumented')
    if value.get('scientific')!=0 or type(value.get('scientific'))is not int or any(value.get(key)!=[]for key in ('errors','unexpected','protocolFailures')):raise ValueError('Workload/protocol errors')
    if value.get('acknowledgmentProtocol',{}).get('mode')!='production-compact'or value['acknowledgmentProtocol'].get('postEventWorkspaceGets')!=0 or value.get('orientation')!={'name':'forward','strand':'+'}:raise ValueError('Original compactACK/forward required')
    device=value.get('device',{})
    if not re.search('Intel.*Iris.*D3D11',device.get('gpu',''))or device.get('viewport')!=[1440,1000]or device.get('dpr')!=1:raise ValueError('Actual IrisXeD3D11/1440x1000/dpr1 required')
    if any(value.get('scope',{}).get(k)!=v for k,v in {'bases':100000,'genes':400,'signals':2000,'profiles':5,'externalScientificSubmissions':0}.items())or not all(value.get(k,{}).get('delivered')is True for k in ('calibrationBefore','calibrationAfter')):raise ValueError('Original workload and calibrations required')
    operations=value.get('operations');expected=[f'{layout}-{kind}-{i}'for layout in ('Studio','Immersive')for kind in ('key','click')for i in range(10)]
    if type(operations)is not list or [op.get('id')for op in operations]!=expected:raise ValueError('Exact original40 order including first key required')
    for op in operations:
        duration=op.get('duration')
        if op.get('status')!='observed'or op.get('visibleVerified')is not True or len(op.get('events',[]))!=1 or op['events'][0].get('trusted')is not True or len(op.get('entries',[]))!=1 or type(duration)not in (int,float)or not math.isfinite(duration)or duration<0 or duration!=op['entries'][0].get('duration'):raise ValueError('All40 trusted completed uncensored observations required')
        if '-key-'in op['id']:
            edit=op.get('editTarget',{})
            if edit.get('strand')!='+'or type(edit.get('start'))is not int or edit['start']<0 or edit.get('end')!=edit['start']+1 or edit.get('sequence')not in ('A','C','G','T'):raise ValueError('Original one-base key replacement required')

def capture_once(args):
    policy.authorized(args.plan_sha256,'Explicit quiet preparation plan');policy.authorized(args.prepared_sha256,'Explicit quiet GO prepared receipt') # Before IO.
    configure(args);plan,capture,inventory,expected=verify(args.plan_sha256);snapshot=capture/'snapshot'
    if base.sha(capture/'prepared.json')!=args.prepared_sha256:raise ValueError('Exact reviewed quiet prepared receipt required')
    prepared=json.loads(base.raw(capture/'prepared.json'));base.validate_prepared_runtime(prepared);base.validate_snapshot_dependencies(snapshot)
    if prepared.get('schema')!='biolens-quiet-native44-prepared/1'or prepared.get('rootPlanSha256')!=args.plan_sha256 or prepared.get('commit')!=COMMIT or (capture/'prepare-rejected.json').exists():raise ValueError('Prepared quiet identity invalid')
    if prepared['source']!=base.verify_source(COMMIT,COMMIT,snapshot,native_fixture_blob=policy.CURRENT_NATIVE_FIXTURE_BLOB):raise ValueError('Prepared source closure changed')
    base.verify_dist(base.REPO/'dist',inventory);base.verify_dist(snapshot/'dist',inventory);node,python,dependencies=base.dependency_identity()
    if dependencies!=prepared['dependencies']or any(base.sha(capture/name)!=prepared[key]for name,key in (('full-discovery.json','fullDiscoverySha256'),('native-discovery.json','nativeDiscoverySha256'))):raise ValueError('Dependencies/discovery changed')
    policy.validate_manifests(json.loads(base.raw(capture/'full-discovery.json')),json.loads(base.raw(capture/'native-discovery.json')),expected,plan);base.port_clear()
    for name in ('capture-start.json','native-report.json','native-output','native-stdout.txt','capture-terminal.json','capture-rejected.json','strict-gate-stdout.txt','strict-gate-result.json'):
        if(capture/name).exists():raise ValueError('Single-use evidence exists; no reroll')
    env=environment(os.environ,capture,python,capture/'native-report.json');cli=snapshot/'node_modules/@playwright/test/cli.js'
    base.publish(capture/'capture-start.json',{'preparedSha256':args.prepared_sha256,'commit':COMMIT,'quietNativeOnly':True,'originalOperations':40})
    try:
        result=owned([node,cli,'test','e2e/v4-event-timing.spec.js','--retries=0','--trace=off','--reporter=line,json','--output='+str(capture/'native-output')],snapshot,env,capture/'native-stdout.txt',capture/'capture-terminal.json',360)
        if result['timedOut']or result['exitCode']!=0 or result.get('ownedJobActiveProcessesAfterCleanup')!=0:raise ValueError('Native functional/ownership terminal failed')
        report=json.loads(base.raw(capture/'native-report.json',64*1024*1024));specs=policy.manifest(report);results=[]
        def walk(suite):
            for spec in suite.get('specs',[]):
                for test in spec['tests']:results.extend(test.get('results',[]))
            for child in suite.get('suites',[]):walk(child)
        walk(report)
        if len(specs)!=1 or specs[0][0]!=prepared['selectedId']or len(results)!=1 or results[0].get('status')!='passed'or results[0].get('retry')!=0:raise ValueError('Exact one nonretried native result required')
        attachments=[a for a in results[0].get('attachments',[])if a.get('name')=='event-timing-observations']
        if len(attachments)!=1 or type(attachments[0].get('body'))is not str:raise ValueError('One retained original observation required')
        observation=json.loads(base64.b64decode(attachments[0]['body'],validate=True));validate_observation(observation)
        from urllib.parse import urlsplit,unquote
        if not observation.get('assets'):raise ValueError('Actual loaded assets missing')
        for asset in observation['assets']:
            address=urlsplit(asset)
            if address.hostname!='127.0.0.1'or address.port!=3114 or unquote(address.path).lstrip('/')not in inventory['files']:raise ValueError('Loaded asset outside pinned dist')
        # The unchanged gate is captured separately; functional PASS never masks
        # its failure. No automatic schema100 or second browser attempt follows.
        gate=owned([node,snapshot/'problems/v4/check-event-timing-budget.mjs',capture/'native-report.json'],snapshot,env,capture/'strict-gate-stdout.txt',capture/'strict-gate-result.json',30)
        if gate['timedOut']or gate['exitCode']!=0 or gate.get('ownedJobActiveProcessesAfterCleanup')!=0:raise ValueError('Original strict native<50 gate FAILED; retained, never retried')
        base.publish(capture/'quiet-validation.json',{'strictDiscreteGatePassed':True,'originalOperations':40,'reportSha256':base.sha(capture/'native-report.json'),'device':observation['device'],'physicalPresentationCertified':False,'minimumHardwareCertified':False})
    except Exception as error:
        base.publish(capture/'capture-rejected.json',{'error':repr(error),'quietNativeOnly':True});raise

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);mode=parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--prepare-only',action='store_true');mode.add_argument('--capture-once',action='store_true')
    parser.add_argument('--plan-sha256',required=True);parser.add_argument('--prepared-sha256')
    parser.add_argument('--repository-path',default=str(base.REPO/'problems/v4/evidence-source-predicate'));parser.add_argument('--python-executable',default=str(base.DEFAULT_PYTHON));parser.add_argument('--dependency-root',default=str(base.DEFAULT_DEPENDENCY_ROOT))
    for name in ('root-plan','build-inventory','expected-discovery'):parser.add_argument('--'+name,required=True)
    parser.add_argument('--build-receipt',default=str(BUILD_RECEIPT));args=parser.parse_args()
    if args.prepare_only:prepare(args)
    else:capture_once(args)
