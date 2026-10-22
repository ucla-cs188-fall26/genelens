"""Prospective dedicated launcher. Separate root approvals default to deny."""
import hashlib
import importlib.util
import json
import os
import pathlib
import re
import shutil
import socket
import subprocess
import sys
import tarfile
import time

HERE=pathlib.Path(__file__).resolve().parent
REPO=HERE.parents[1]
DEFAULT_PYTHON=REPO/'.venv'/'Scripts'/'python.exe'
PYTHON=DEFAULT_PYTHON
DEFAULT_DEPENDENCY_ROOT=REPO/'node_modules'
DEPENDENCY_ROOT=DEFAULT_DEPENDENCY_ROOT
ARCHIVE=pathlib.Path('D:/BioLens-Verification-Archive')
CAPTURES=ARCHIVE/'captures'
ROOT_PLAN=ARCHIVE/'native-phase-root-plan-v1.json'
BUILD_INVENTORY=ARCHIVE/'native-phase-full-dist-inventory-v1.json'
BUILD_RECEIPT=ARCHIVE/'native-phase-build-receipt-v1.txt'
EXPECTED_DISCOVERY=ARCHIVE/'native-phase-full-discovery-v1.json'
DEFAULT_METADATA_PATHS={'rootPlan':ROOT_PLAN,'buildInventory':BUILD_INVENTORY,'buildReceipt':BUILD_RECEIPT,'expectedDiscovery':EXPECTED_DISCOVERY}
CLOSURE=('src','shared','server','e2e','package.json','package-lock.json','vite.config.js','playwright.config.js')
DIRECTORY_CLOSURE=frozenset(('src','shared','server','e2e'))
ORIGINAL_MEASUREMENT=('e2e/v4-event-timing.spec.js','e2e/helpers/benchmark-acknowledgment.js',
                      'e2e/helpers/benchmark-orientation.js','e2e/helpers/benchmark-editor-target.js',
                      'e2e/helpers/input-phase-capture.js','e2e/helpers/timeline-capture.js',
                      'shared/phase-diagnostic.js','playwright.config.js')

def load(name):
    spec=importlib.util.spec_from_file_location(name.replace('-','_'),HERE/(name+'.py'))
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    return module
AUTHORITY=load('native-phase-authority');policy=load('native-phase-plan')

def safe(path):
    for ancestor in (path,*path.parents):
        if ancestor.exists() and (ancestor.is_symlink() or getattr(ancestor.stat(),'st_file_attributes',0)&0x400): raise ValueError('Reparse runtime/evidence path forbidden')

def raw(path,limit=8*1024*1024):
    safe(path)
    with path.open('rb') as source: value=source.read(limit+1)
    if len(value)>limit: raise ValueError('Bounded metadata input required')
    return value

def sha(path):
    safe(path);digest=hashlib.sha256()
    with path.open('rb') as source:
        for block in iter(lambda:source.read(1048576),b''): digest.update(block)
    return digest.hexdigest()

def publish(path,value):
    safe(path);value=json.dumps(value,sort_keys=True,separators=(',',':'),allow_nan=False).encode()
    if len(value)>8*1024*1024: raise ValueError('Bounded launcher receipt required')
    with path.open('xb') as target:
        if target.write(value)!=len(value): raise OSError('Short exclusive receipt')
        target.flush();os.fsync(target.fileno())
    return hashlib.sha256(value).hexdigest()

def git(*args):
    command=[shutil.which('git') or 'git','-C',str(REPO),*args]
    result=subprocess.run(command,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=120,shell=False)
    if result.returncode or len(result.stdout)>8*1024*1024: raise ValueError('Git preflight failed: '+result.stderr.decode(errors='replace')[:1000])
    return result.stdout.decode().strip()

def configure_runtime(repository=None,python_executable=None,dependency_root=None):
    """Resolve explicit prerequisites before capture creation, never install."""
    global REPO,PYTHON,DEPENDENCY_ROOT
    requested=pathlib.Path(repository) if repository is not None else REPO
    python=pathlib.Path(python_executable) if python_executable is not None else DEFAULT_PYTHON
    dependencies=pathlib.Path(dependency_root) if dependency_root is not None else DEFAULT_DEPENDENCY_ROOT
    # Validate the supplied physical dependency path BEFORE resolution too: do
    # not silently follow a checkout's node_modules junction or another reparse.
    safe(requested);safe(python);safe(dependencies)
    selected=requested.resolve(strict=True);python=python.resolve(strict=True)
    dependencies=dependencies.resolve(strict=True);safe(dependencies)
    if not selected.is_dir() or not dependencies.is_dir() or not python.is_file() or python.suffix.lower()!='.exe': raise ValueError('Existing repository/dependency directories and Python executable file required')
    result=subprocess.run([shutil.which('git') or 'git','-C',str(selected),'rev-parse','--show-toplevel'],stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=120,shell=False)
    if result.returncode or len(result.stdout)>32768: raise ValueError('Cannot establish canonical selected git root')
    root=result.stdout.decode().strip()
    if not root or pathlib.Path(root).resolve(strict=True)!=selected: raise ValueError('Repository must equal its canonical git root, not a nested directory')
    REPO=selected;PYTHON=python;DEPENDENCY_ROOT=dependencies
    return selected,python

def validate_prepared_runtime(prepared):
    if prepared.get('repository')!=str(REPO) or prepared.get('pythonExecutable')!=str(PYTHON) or prepared.get('dependencyRoot')!=str(DEPENDENCY_ROOT): raise ValueError('Prepared repository/Python/dependency identity changed; fresh preparation required')
    if prepared.get('metadataPaths')!=metadata_identity(): raise ValueError('Prepared metadata path identity changed; fresh preparation required')

def metadata_identity():
    return {'rootPlan':str(ROOT_PLAN),'buildInventory':str(BUILD_INVENTORY),'buildReceipt':str(BUILD_RECEIPT),'expectedDiscovery':str(EXPECTED_DISCOVERY)}

def configure_metadata(paths=None):
    """Select existing evidence only; never create/replace historical metadata."""
    global ROOT_PLAN,BUILD_INVENTORY,BUILD_RECEIPT,EXPECTED_DISCOVERY
    selected=dict(DEFAULT_METADATA_PATHS)
    if paths is not None:
        if type(paths) is not dict or set(paths)!=set(selected): raise ValueError('Exact four metadata paths required')
        selected={key:pathlib.Path(value) for key,value in paths.items()}
    resolved={}
    for key,path in selected.items():
        if not path.is_absolute(): raise ValueError('Metadata paths must be explicit absolute existing files')
        safe(path);physical=path.resolve(strict=True);safe(physical)
        if not physical.is_file(): raise ValueError('Metadata paths must be existing files')
        resolved[key]=physical
    ROOT_PLAN=resolved['rootPlan'];BUILD_INVENTORY=resolved['buildInventory'];BUILD_RECEIPT=resolved['buildReceipt'];EXPECTED_DISCOVERY=resolved['expectedDiscovery']
    return metadata_identity()

def validate_snapshot_dependencies(snapshot):
    safe(snapshot);safe(DEPENDENCY_ROOT)
    junction=snapshot/'node_modules'
    if not junction.is_junction() or junction.is_symlink() or junction.resolve(strict=True)!=DEPENDENCY_ROOT: raise ValueError('Only the owned snapshot dependency junction to the pinned physical dependency root is permitted')

def verify_root():
    anchor=policy.authorized(AUTHORITY.PREPARE_PLAN_SHA256,'Preparation')
    value=raw(ROOT_PLAN)
    if hashlib.sha256(value).hexdigest()!=anchor: raise ValueError('Changed root preparation plan')
    plan=policy.validate_plan(json.loads(value),AUTHORITY.VERIFIED_BUILD_SOURCE_COMMIT,AUTHORITY.EXPECTED_FULL_CASE_COUNT,AUTHORITY.EXPECTED_FULL_FILE_COUNT);capture=CAPTURES/plan['captureName']
    for name,pin in plan['launcherSourceSha256'].items():
        if sha(HERE/name)!=pin: raise ValueError('Changed root-reviewed launcher source')
    safe(CAPTURES);safe(capture)
    if capture.parent.resolve(strict=True)!=CAPTURES.resolve(strict=True): raise ValueError('Exact owned capture parent required')
    inventory_raw=raw(BUILD_INVENTORY)
    if hashlib.sha256(inventory_raw).hexdigest()!=plan['buildInventorySha256']: raise ValueError('Changed root-reviewed full build inventory')
    if sha(BUILD_RECEIPT)!=plan['buildReceiptSha256']: raise ValueError('Changed separately verified build receipt')
    inventory=policy.validate_inventory(json.loads(inventory_raw),plan['baseline'],plan['buildReceiptSha256'])
    discovery_raw=raw(EXPECTED_DISCOVERY)
    if hashlib.sha256(discovery_raw).hexdigest()!=plan['fullDiscoverySha256']: raise ValueError('Changed original baseline full discovery')
    return plan,capture,inventory,json.loads(discovery_raw)

def port_clear():
    with socket.socket() as probe:
        probe.settimeout(.5)
        if probe.connect_ex(('127.0.0.1',3114))==0: raise ValueError('Isolated3114 occupied; never reuse or kill unrelated listener')

def source_tree_inventory(value):
    """Parse one bounded exact Git tree; never replace snapshot clean filters."""
    if type(value) is not str or not value or len(value.encode('utf-8'))>8*1024*1024 or not value.endswith('\0'):
        raise ValueError('Bounded NUL-terminated source tree required')
    if value.count('\0')>10000: raise ValueError('Source tree entry bound exceeded')
    if not DIRECTORY_CLOSURE.issubset(CLOSURE): raise ValueError('Source directory must belong to declared closure')
    records={}
    for row in value[:-1].split('\0'):
        header,separator,name=row.partition('\t')
        fields=header.split(' ')
        if not separator or len(fields)!=3 or fields[0] not in ('100644','100755') or fields[1]!='blob' or not re.fullmatch('[0-9a-f]{40}',fields[2]):
            raise ValueError('Exact regular source blob required')
        policy.relative(name)
        if len(name.encode('utf-8'))>4096 or any(ord(character)<32 or ord(character)==127 for character in name):
            raise ValueError('Bounded portable source path required')
        if name not in CLOSURE and not any(name.startswith(prefix+'/') for prefix in DIRECTORY_CLOSURE):
            raise ValueError('Source path outside frozen closure')
        if name in records: raise ValueError('Duplicate source tree path')
        records[name]=fields[2]
    return records

def verify_source(commit,baseline,snapshot=None,native_fixture_blob=None):
    if git('rev-parse',commit)!=commit: raise ValueError('Exact immutable revision required')
    if git('diff','--name-only',baseline,commit,'--',*CLOSURE): raise ValueError('Chosen source closure differs from separately verified build')
    measurement_changes=git('diff','--name-only',policy.LEGACY_BASELINE,commit,'--',*ORIGINAL_MEASUREMENT).splitlines()
    policy.validate_measurement_change(measurement_changes,git('rev-parse',policy.LEGACY_BASELINE+':'+policy.NATIVE_FIXTURE_PATH),git('rev-parse',commit+':'+policy.NATIVE_FIXTURE_PATH),native_fixture_blob)
    if git('diff','--name-only',commit,'--',*CLOSURE) or git('ls-files','--others','--exclude-standard','--',*CLOSURE): raise ValueError('Relevant working/untracked source differs from frozen revision')
    files=source_tree_inventory(git('ls-tree','-r','-z','--full-tree',commit,'--',*CLOSURE));records={}
    for name,expected in files.items():
        if snapshot is not None:
            path=snapshot/name;safe(path)
            if git('hash-object','--path='+name,str(path))!=expected: raise ValueError('Archived canonical source changed: '+name)
            records[name]={'gitBlob':expected,'rawSha256':sha(path)}
    return records

def verify_dist(directory,inventory):
    safe(directory);actual={}
    for path in directory.rglob('*'):
        safe(path)
        if path.is_file(): actual[path.relative_to(directory).as_posix()]={'sha256':sha(path),'bytes':path.stat().st_size}
    if actual!=inventory['files']: raise ValueError('Full dist paths/bytes/SHA differ from reviewed baseline build inventory')
    return actual

def owned_command(arguments,snapshot,environment,stdout,seconds):
    result=load('native-phase-windows-job').run_owned(arguments,snapshot,environment,stdout,seconds)
    if result['timedOut'] or result['exitCode']!=0: raise RuntimeError('Owned command rejected: '+json.dumps(result))
    return result

def dependency_identity():
    node=shutil.which('node');python=PYTHON
    if not node or not python.is_file(): raise ValueError('Existing verified Node/Python required; no install')
    node=pathlib.Path(node);safe(node);safe(python)
    # Full dependency tree identity is not fabricated from package-lock alone.
    # Root must ensure unchanged installed dependencies; exact CLI/config files
    # are additionally pinned here before/after snapshot use.
    files=[REPO/'package-lock.json',DEPENDENCY_ROOT/'@playwright'/'test'/'cli.js',
           DEPENDENCY_ROOT/'playwright'/'lib'/'program.js',DEPENDENCY_ROOT/'playwright-core'/'package.json']
    return node,python,{str(p):sha(p) for p in files}

def prepare(repository=None,python_executable=None,dependency_root=None,metadata_paths=None):
    policy.authorized(AUTHORITY.PREPARE_PLAN_SHA256,'Preparation') # Before IO/process.
    configure_runtime(repository,python_executable,dependency_root)
    configure_metadata(metadata_paths)
    plan,capture,inventory,expected=verify_root();port_clear()
    if capture.exists(): raise ValueError('New exclusive capture only; no retry/resume')
    verify_source(plan['commit'],plan['baseline'],native_fixture_blob=plan['nativeFixtureBlob']);verify_dist(REPO/'dist',inventory)
    node,python,dependencies=dependency_identity()
    capture.mkdir();snapshot=capture/'snapshot';snapshot.mkdir();(capture/'temp').mkdir();(capture/'data').mkdir()
    try:
        archive=capture/'runtime.tar'
        git('archive','--format=tar','--output='+str(archive),plan['commit'])
        with tarfile.open(archive,'r:') as source:
            members=source.getmembers()
            if any(m.issym() or m.islnk() or m.isdev() or m.name.startswith('/') or '..' in pathlib.PurePosixPath(m.name).parts for m in members): raise ValueError('Unsupported unsafe archive member')
            source.extractall(snapshot,filter='data')
        shutil.copytree(REPO/'dist',snapshot/'dist')
        # Node resolution needs a real directory junction, so use native mklink
        # only in this fixed validated NEW snapshot, never string-built deletes.
        junction=snapshot/'node_modules'
        command=[shutil.which('cmd') or 'cmd.exe','/d','/c','mklink','/J',str(junction),str(DEPENDENCY_ROOT)]
        result=subprocess.run(command,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=30,shell=False)
        if result.returncode: raise RuntimeError('Fixed snapshot dependency junction creation failed')
        validate_snapshot_dependencies(snapshot)
        sources=verify_source(plan['commit'],plan['baseline'],snapshot,native_fixture_blob=plan['nativeFixtureBlob']);verify_dist(snapshot/'dist',inventory)
        environment=policy.environment(os.environ,capture,python,capture/'full-discovery.json')
        cli=snapshot/'node_modules'/'@playwright'/'test'/'cli.js'
        owned_command([node,cli,'test','--list','--reporter=json'],snapshot,environment,capture/'full-discovery-stdout.txt',120)
        environment['PLAYWRIGHT_JSON_OUTPUT_FILE']=str(capture/'native-discovery.json')
        owned_command([node,cli,'test','e2e/v4-event-timing.spec.js','--list','--reporter=json'],snapshot,environment,capture/'native-discovery-stdout.txt',120)
        selected=policy.validate_manifests(json.loads(raw(capture/'full-discovery.json')),json.loads(raw(capture/'native-discovery.json')),expected,plan)
        receipt={'schema':'biolens-native-phase-prepared/1','rootPlanSha256':AUTHORITY.PREPARE_PLAN_SHA256,'commit':plan['commit'],
                 'source':sources,'distInventorySha256':plan['buildInventorySha256'],'dependencies':dependencies,'selectedId':selected,
                 'fullDiscoverySha256':sha(capture/'full-discovery.json'),'nativeDiscoverySha256':sha(capture/'native-discovery.json'),
                 'snapshot':str(snapshot),'capture':str(capture),'repository':str(REPO),'pythonExecutable':str(python),'dependencyRoot':str(DEPENDENCY_ROOT),'metadataPaths':metadata_identity(),'captureStarted':False,'diagnosticOnly':True,
                 'environment':{k:environment.get(k) for k in policy.TOUCHED}}
        value=publish(capture/'prepared.json',receipt)
        print('PREPARED ONLY no browser/server launched; preparedSha256='+value,flush=True)
        return receipt
    except Exception as error:
        publish(capture/'prepare-rejected.json',{'captureStarted':False,'error':repr(error)[:20000]});raise

def capture_once(repository=None,python_executable=None,dependency_root=None,metadata_paths=None):
    approved=policy.authorized(AUTHORITY.CAPTURE_PREPARED_SHA256,'Capture') # Before IO/process.
    configure_runtime(repository,python_executable,dependency_root)
    configure_metadata(metadata_paths)
    plan,capture,inventory,expected=verify_root();snapshot=capture/'snapshot'
    if sha(capture/'prepared.json')!=approved: raise ValueError('Root has not approved this exact prepared receipt')
    prepared=json.loads(raw(capture/'prepared.json'))
    validate_prepared_runtime(prepared)
    validate_snapshot_dependencies(snapshot)
    if (capture/'prepare-rejected.json').exists() or prepared.get('rootPlanSha256')!=AUTHORITY.PREPARE_PLAN_SHA256 or prepared.get('commit')!=plan['commit']: raise ValueError('Invalid prepared identity')
    if prepared['source']!=verify_source(plan['commit'],plan['baseline'],snapshot,native_fixture_blob=plan['nativeFixtureBlob']): raise ValueError('Prepared source changed')
    verify_dist(REPO/'dist',inventory);verify_dist(snapshot/'dist',inventory)
    node,python,dependencies=dependency_identity()
    if prepared.get('dependencies')!=dependencies or sha(capture/'full-discovery.json')!=prepared['fullDiscoverySha256'] or sha(capture/'native-discovery.json')!=prepared['nativeDiscoverySha256']: raise ValueError('Prepared dependencies/manifests changed')
    policy.validate_manifests(json.loads(raw(capture/'full-discovery.json')),json.loads(raw(capture/'native-discovery.json')),expected,plan)
    port_clear()
    for name in ('capture-start.json','native-report.json','native-output','native-stdout.txt','capture-terminal.json','capture-rejected.json'):
        if (capture/name).exists(): raise ValueError('Capture evidence exists; no retry/overwrite')
    environment=policy.environment(os.environ,capture,python,capture/'native-report.json')
    cli=snapshot/'node_modules'/'@playwright'/'test'/'cli.js'
    publish(capture/'capture-start.json',{'preparedSha256':approved,'commit':plan['commit'],'diagnosticOnly':True,'originalOperationCount':40})
    try:
        result=load('native-phase-windows-job').run_owned([node,cli,'test','e2e/v4-event-timing.spec.js','--retries=0','--trace=off','--reporter=line,json','--output='+str(capture/'native-output')],snapshot,environment,capture/'native-stdout.txt',360)
        publish(capture/'capture-terminal.json',result)
        port_clear()
        if result['timedOut'] or result['exitCode']!=0: raise RuntimeError('Actual diagnostic terminal failure; partials retained')
        report=json.loads(raw(capture/'native-report.json',64*1024*1024))
        specs=policy.manifest(report)
        if len(specs)!=1 or specs[0][0]!=prepared['selectedId']: raise ValueError('Actual native result manifest drift')
        attachments=[];results=[]
        def walk(suite):
            for spec in suite.get('specs',[]):
                for test in spec['tests']: results.extend(test.get('results',[]))
            for child in suite.get('suites',[]): walk(child)
        walk(report)
        if len(results)!=1 or results[0].get('status')!='passed' or results[0].get('retry')!=0: raise ValueError('Exact one passing nonretried native result required')
        attachments=results[0].get('attachments',[])
        import base64
        values={}
        for name in ('event-timing-observations','input-phase-observations','browser-timeline-capture-metadata'):
            matches=[a for a in attachments if a.get('name')==name]
            if len(matches)!=1 or type(matches[0].get('body')) is not str: raise ValueError('Exact inline bounded attachment required '+name)
            values[name]=json.loads(base64.b64decode(matches[0]['body'],validate=True))
        policy.validate_observations(values['event-timing-observations'])
        phase=values['input-phase-observations'];timeline=values['browser-timeline-capture-metadata']
        if phase.get('attributionComplete') is not True or phase.get('combinedTimelineDiagnostic') is not True or phase.get('installedListeners')!=8 or phase.get('errors') or phase.get('incomplete') or any(phase.get('dropped',{}).values()) or phase.get('runtime',{}).get('errors') or any(phase.get('runtime',{}).get('dropped',{}).values()): raise ValueError('Complete original phase diagnostic required')
        if timeline.get('complete') is not True or timeline.get('eof') is not True or timeline.get('bytes',0)>20*1024*1024 or any(timeline.get(k) for k in ('truncated','dataLossOccurred','incompleteWorkload','captureError')): raise ValueError('Complete bounded timeline required')
        traces=[a for a in attachments if a.get('name')=='browser-timeline-trace']
        if len(traces)!=1 or type(traces[0].get('body')) is not str: raise ValueError('One retained complete inline trace required')
        trace_raw=base64.b64decode(traces[0]['body'],validate=True)
        if len(trace_raw)!=timeline.get('bytes') or len(trace_raw)>20*1024*1024: raise ValueError('Actual trace bytes do not match complete cap metadata')
        trace=json.loads(trace_raw)
        marks=[e.get('name') for e in trace['traceEvents'] if e.get('name','').startswith('biolens-operation:')]
        expected_marks=[f'biolens-operation:{op["id"]}:{suffix}' for op in values['event-timing-observations']['operations'] for suffix in ('begin','trusted-event','visible-verified')]
        if sorted(marks)!=sorted(expected_marks): raise ValueError('Exact original120 named operation marks required')
        from urllib.parse import urlsplit,unquote
        assets=values['event-timing-observations'].get('assets')
        if type(assets) is not list or not assets: raise ValueError('Actual loaded JavaScript asset evidence required')
        for asset in assets:
            address=urlsplit(asset);relative=unquote(address.path).lstrip('/')
            if address.hostname!='127.0.0.1' or address.port!=3114 or relative not in inventory['files']: raise ValueError('Browser loaded asset outside approved complete dist inventory')
        publish(capture/'diagnostic-validation.json',{'diagnosticOnly':True,'strictAcceptance':False,'originalOperations':40,'namedMarks':120,
                                                    'traceSha256':hashlib.sha256(trace_raw).hexdigest(),'reportSha256':sha(capture/'native-report.json'),
                                                    'actualDevice':values['event-timing-observations']['device'],'ownedJobActiveProcessesAfterCleanup':result['ownedJobActiveProcessesAfterCleanup'],
                                                    'limitation':'Wall/component spans are not exclusive CPU or physical presentation; root clock/phase attribution review still required'})
        print('DIAGNOSTIC TERMINAL validated original40; NOT strict acceptance; environment parent unchanged; owned job cleaned',flush=True)
    except Exception as error:
        publish(capture/'capture-rejected.json',{'diagnosticOnly':True,'strictAcceptance':False,'error':repr(error)[:20000]});raise

if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser(description=__doc__)
    mode=parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--prepare-only',action='store_true');mode.add_argument('--capture-once',action='store_true')
    parser.add_argument('--repository-path',default=str(REPO));parser.add_argument('--python-executable',default=str(DEFAULT_PYTHON))
    parser.add_argument('--dependency-root',default=str(DEFAULT_DEPENDENCY_ROOT))
    parser.add_argument('--root-plan',default=str(DEFAULT_METADATA_PATHS['rootPlan']))
    parser.add_argument('--build-inventory',default=str(DEFAULT_METADATA_PATHS['buildInventory']))
    parser.add_argument('--build-receipt',default=str(DEFAULT_METADATA_PATHS['buildReceipt']))
    parser.add_argument('--expected-discovery',default=str(DEFAULT_METADATA_PATHS['expectedDiscovery']))
    args=parser.parse_args()
    paths={'rootPlan':args.root_plan,'buildInventory':args.build_inventory,'buildReceipt':args.build_receipt,'expectedDiscovery':args.expected_discovery}
    if args.prepare_only: prepare(args.repository_path,args.python_executable,args.dependency_root,paths)
    else: capture_once(args.repository_path,args.python_executable,args.dependency_root,paths)
