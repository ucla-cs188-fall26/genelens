"""One fresh quiet native40 for an explicitly root-approved immutable candidate. Import grants no process authority."""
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
from html.parser import HTMLParser

HERE=pathlib.Path(__file__).resolve().parent
def load(name):
    spec=importlib.util.spec_from_file_location('quiet_generic_'+name.replace('-','_'),HERE/(name+'.py'))
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
base=load('run-native-phase-frozen');policy=base.policy
# Extend only this private imported launcher instance. The original phase
# launcher file/behavior/authority are never modified.
base.CLOSURE=(*base.CLOSURE,'public','index.html','problems/v4/check-event-timing-budget.mjs')
base.DIRECTORY_CLOSURE=base.DIRECTORY_CLOSURE|{'public'}
COMMIT=None
FULL_CASES=None
FULL_FILES=None
CAPTURE_NAME=None
CPU_DIAGNOSTIC=False
TIMELINE_DIAGNOSTIC=False
PHASE_DIAGNOSTIC=False
GOLDEN_GATE_BLOB='43e02740a21d0ae4adcc12c2cd20738a4ed6d5c0'
CLOSURE=('run-quiet-native-frozen.py','run-native-phase-frozen.py','native-phase-plan.py','native-phase-windows-job.py','native-phase-authority.py')
ROLE_NAMES=frozenset(('html','mainScript','sceneScript','importWorker','automaticWorker','embeddedWasm','stylesheet'))
MEASURED_PATHS=('src','shared','server','public','index.html','package.json','package-lock.json','vite.config.js','playwright.config.js',*base.ORIGINAL_MEASUREMENT,'problems/v4/check-event-timing-budget.mjs')
_measured_identities={}
HISTORICAL_ATTRIBUTION=None
LEGACY_QUIET_NAMES=frozenset(('v4-quiet-compact-D7EyCOF3-ea997cb','v4-quiet-D7EyCOF3-ea997cb','v4-quiet-m3ya8PpQ-bf31562'))
# Retained original44 receipt, independently read against its original launcher.
# This authenticates only historical content/commit attribution, not acceptance.
LEGACY_PREPARED44=('v4-quiet-native44-44d2f3e-v1','44d2f3ee0073211563e137cd8011843c822724b5','1da97d591e5f17742d9f8f2c4e61f4fdaf4d64ed31b87bc65533a6e10455e015')


def historical_attributions(path,pin):
    """Validate retrospective evidence; this is NOT historical launch metadata."""
    import io,re
    from urllib.parse import urlsplit,unquote
    policy.authorized(pin,'Root-reviewed retrospective attribution')
    path=pathlib.Path(path);base.safe(path)
    if not path.is_absolute():raise ValueError('Absolute retrospective attribution path required')
    raw=base.raw(path,1024*1024)
    if hashlib.sha256(raw).hexdigest()!=pin:raise ValueError('Retrospective attribution raw pin changed')
    def unique(pairs):
        value={}
        for key,item in pairs:
            if key in value:raise ValueError('Duplicate retrospective attribution key')
            value[key]=item
        return value
    value=json.loads(raw,object_pairs_hook=unique)
    if type(value)is not dict or set(value)!={'schema','reviewKind','records'}or value['schema']!='biolens-quiet-retrospective-attribution/1'or value['reviewKind']!='root-reviewed-retrospective-not-launch-metadata'or type(value['records'])is not list or len(value['records'])!=3:raise ValueError('Exact reviewed three-record retrospective attribution required')
    found={}
    def artifact(item,limit):
        if type(item)is not dict or set(item)!={'path','sha256'}:raise ValueError('Exact retained artifact descriptor required')
        policy.authorized(item['sha256'],'Retained historical artifact')
        target=pathlib.Path(item['path']);base.safe(target)
        if not target.is_absolute():raise ValueError('Absolute historical artifact path required')
        body=base.raw(target,limit)
        if hashlib.sha256(body).hexdigest()!=item['sha256']:raise ValueError('Historical retained artifact changed')
        return target,body
    for record in value['records']:
        if type(record)is not dict or set(record)!={'directory','commit','reports','sourceArchive','mainBundle','nativeAssetURL','sourceNotes'}:raise ValueError('Exact retrospective record fields required')
        name=record['directory'];commit=record['commit']
        if name not in LEGACY_QUIET_NAMES or name in found or type(commit)is not str or not policy.COMMIT.fullmatch(commit):raise ValueError('Unknown/duplicate historical directory or invalid full commit')
        directory=base.CAPTURES/name;base.safe(directory)
        reports=record['reports']
        if type(reports)is not dict or set(reports)!={'native-report.json','schema-report.json'}:raise ValueError('Both original historical reports required')
        report_values={}
        for filename,item in reports.items():
            target,body=artifact(item,64*1024*1024)
            if target.resolve(strict=True)!=(directory/filename).resolve(strict=True):raise ValueError('Historical report must be the original exact directory file')
            report_values[filename]=json.loads(body,object_pairs_hook=unique)
        _,archive_body=artifact(record['sourceArchive'],256*1024*1024)
        with tarfile.open(fileobj=io.BytesIO(archive_body),mode='r:')as source:
            if source.pax_headers.get('comment')!=commit:raise ValueError('Historical Git PAX commit contradicts attribution')
            for index,member in enumerate(source):
                if index>=20000 or member.issym()or member.islnk()or member.isdev()or member.name.startswith('/')or '..'in pathlib.PurePosixPath(member.name).parts:raise ValueError('Unsafe/bounded historical source archive required')
        bundle,bundle_body=artifact(record['mainBundle'],8*1024*1024)
        text=bundle_body.decode('utf-8')
        lineage=r'\{\s*name:\s*"BioLens",\s*version:\s*"1\.0\.0",\s*revision:\s*"'+re.escape(commit)+r'",\s*sourceDirty:\s*(?:!1|false),\s*sourceTreeSha256:\s*"[0-9a-f]{64}"(?:,\s*sourceFiles:\s*[1-9][0-9]{0,5},\s*identityScope:\s*"application source and dependency lock; excludes datasets, weights, environment and external providers")?\s*\}'
        if len(re.findall(lineage,text))!=1:raise ValueError('Retained bundle must embed one exact clean BioLens build-lineage revision')
        address=urlsplit(record['nativeAssetURL'])
        if address.scheme!='http'or address.hostname!='127.0.0.1'or address.username is not None or address.password is not None or address.port is None or not 1<=address.port<=65535 or address.query or address.fragment or unquote(address.path)!='/assets/'+bundle.name or not bundle.name.startswith('index-')or not bundle.name.endswith('.js'):raise ValueError('Exact original declared loopback main asset URL required')
        observations=[]
        def walk(suite,depth=0):
            if depth>32 or type(suite)is not dict:raise ValueError('Bounded historical report suites required')
            for spec in suite.get('specs',[]):
                for test in spec.get('tests',[]):
                    for result in test.get('results',[]):
                        for attachment in result.get('attachments',[]):
                            if attachment.get('name')=='event-timing-observations':
                                body=attachment.get('body')
                                if type(body)is not str or len(body)>8*1024*1024:raise ValueError('Bounded inline original native observation required')
                                observations.append(json.loads(base64.b64decode(body,validate=True),object_pairs_hook=unique))
            for child in suite.get('suites',[]):walk(child,depth+1)
        walk(report_values['native-report.json'])
        if len(observations)!=1 or record['nativeAssetURL']not in observations[0].get('assets',[]):raise ValueError('Retained native attachment does not observe the declared main asset')
        notes=record['sourceNotes']
        if type(notes)is not list or not 1<=len(notes)<=4:raise ValueError('Bounded immutable source-note references required')
        seen=set()
        for note in notes:
            if type(note)is not dict or set(note)!={'commit','path','blob'}or type(note['commit'])is not str or type(note['blob'])is not str or not policy.COMMIT.fullmatch(note['commit'])or not policy.COMMIT.fullmatch(note['blob']):raise ValueError('Exact immutable note commit/path/blob required')
            policy.relative(note['path'])
            key=(note['commit'],note['path'])
            if key in seen or not note['path'].startswith('problems/v4/')or base.git('rev-parse',note['commit']+':'+note['path'])!=note['blob']:raise ValueError('Historical source-note reference changed/duplicated')
            seen.add(key)
        found[name]={'commit':commit,'measuredSourceIdentity':measured_source_identity(commit)}
    if set(found)!=LEGACY_QUIET_NAMES:raise ValueError('Missing historical retrospective record')
    return found

def measured_source_identity(commit):
    """Committed measured inputs, not docs/tests/commit IDs/build stamps."""
    if type(commit)is not str or not policy.COMMIT.fullmatch(commit):raise ValueError('Quiet history has no exact resolvable runtime commit')
    cache_key=(str(base.REPO),commit)
    if cache_key in _measured_identities:return dict(_measured_identities[cache_key])
    # Exactly one tree read per unique immutable commit (within this invocation).
    tree=base.git('ls-tree','-r','-z','--full-tree',commit,'--',*MEASURED_PATHS)
    entries=[];seen=set()
    for row in tree.split('\0'):
        if not row:continue
        try:header,path=row.split('\t',1);mode,kind,blob=header.split(' ')
        except ValueError:raise ValueError('Unresolvable measured-source tree metadata')from None
        policy.relative(path)
        if mode not in ('100644','100755')or kind!='blob'or not policy.COMMIT.fullmatch(blob)or path in seen:raise ValueError('Measured-source tree must contain unique literal blob files')
        seen.add(path);entries.append((path,mode,blob))
    required={'index.html','package.json','package-lock.json','vite.config.js','playwright.config.js',*base.ORIGINAL_MEASUREMENT,'problems/v4/check-event-timing-budget.mjs'}
    if not required.issubset(seen)or any(not any(path.startswith(prefix+'/')for path in seen)for prefix in ('src','shared','server','public')):raise ValueError('Incomplete measured-source closure in quiet history')
    payload=json.dumps({'schema':'biolens-quiet-measured-source/1','files':sorted(entries)},separators=(',',':'),ensure_ascii=True).encode('ascii')
    identity={'schema':'biolens-quiet-measured-source/1','sha256':hashlib.sha256(payload).hexdigest(),'files':len(entries)}
    _measured_identities[cache_key]=identity
    return dict(identity)

def configure_expectations(args):
    global COMMIT,FULL_CASES,FULL_FILES,CAPTURE_NAME,CPU_DIAGNOSTIC,TIMELINE_DIAGNOSTIC,PHASE_DIAGNOSTIC
    mode=getattr(args,'cpu_diagnostic',False)
    timeline=getattr(args,'timeline_diagnostic',False)
    phase=getattr(args,'phase_diagnostic',False)
    if any(type(value)is not bool for value in (mode,timeline,phase))or sum((mode,timeline,phase))>1:raise ValueError('Exclusive explicit boolean CPU/timeline/phase diagnostic mode required')
    if type(args.expected_commit)is not str or not policy.COMMIT.fullmatch(args.expected_commit):raise ValueError('Explicit immutable expected commit required')
    if type(args.expected_full_cases)is not int or args.expected_full_cases<1 or type(args.expected_full_files)is not int or args.expected_full_files<1 or args.expected_full_files>args.expected_full_cases:raise ValueError('Explicit positive full manifest dimensions required')
    COMMIT=args.expected_commit;FULL_CASES=args.expected_full_cases;FULL_FILES=args.expected_full_files
    CPU_DIAGNOSTIC=mode;TIMELINE_DIAGNOSTIC=timeline;PHASE_DIAGNOSTIC=phase
    CAPTURE_NAME=('v4-phase-diagnostic-'if PHASE_DIAGNOSTIC else 'v4-timeline-diagnostic-'if TIMELINE_DIAGNOSTIC else 'v4-cpu-diagnostic-'if CPU_DIAGNOSTIC else 'v4-quiet-native-')+COMMIT[:7]+'-v1'

def diagnostic_mode():return CPU_DIAGNOSTIC or TIMELINE_DIAGNOSTIC or PHASE_DIAGNOSTIC

def mode_contract():
    if PHASE_DIAGNOSTIC:return {'schema':'biolens-native-phase-only-root-plan/1','approvedFor':'one-original-native40-phase-only-diagnostic-not-acceptance','preparedSchema':'biolens-native-phase-only-prepared/1'}
    if TIMELINE_DIAGNOSTIC:return {'schema':'biolens-native-timeline-diagnostic-root-plan/1','approvedFor':'one-original-native40-timeline-diagnostic-not-acceptance','preparedSchema':'biolens-native-timeline-diagnostic-prepared/1'}
    return {'schema':'biolens-native-cpu-diagnostic-root-plan/1','approvedFor':'one-original-native40-cpu-diagnostic-not-acceptance','preparedSchema':'biolens-native-cpu-diagnostic-prepared/1'}if CPU_DIAGNOSTIC else {'schema':'biolens-quiet-native-root-plan/1','approvedFor':'one-original-native40-quiet-strict-gate','preparedSchema':'biolens-quiet-native-prepared/1'}

def mode_fields():
    if PHASE_DIAGNOSTIC:return {'phaseDiagnosticOnly':True,'diagnosticOnly':True,'quietNativeOnly':False,'strictAcceptance':False}
    if TIMELINE_DIAGNOSTIC:return {'timelineDiagnosticOnly':True,'diagnosticOnly':True,'quietNativeOnly':False,'strictAcceptance':False}
    return {'cpuDiagnosticOnly':True,'diagnosticOnly':True,'quietNativeOnly':False,'strictAcceptance':False}if CPU_DIAGNOSTIC else {'quietNativeOnly':True}

def validate_mode_record(value):
    if type(value)is not dict or any(type(value.get(key))is not bool or value[key]is not expected for key,expected in mode_fields().items()):raise ValueError('Capture diagnostic/quiet mode changed')
    forbidden=tuple(key for key,selected in (('cpuDiagnosticOnly',CPU_DIAGNOSTIC),('timelineDiagnosticOnly',TIMELINE_DIAGNOSTIC),('phaseDiagnosticOnly',PHASE_DIAGNOSTIC))if not selected)
    if not diagnostic_mode():forbidden+=('diagnosticOnly','strictAcceptance')
    if any(key in value for key in forbidden):raise ValueError('Cross-mode diagnostic record cannot enter selected mode')

def validate_owned_result_mode(value):
    if diagnostic_mode():validate_mode_record(value)
    elif any(key in value for key in ('cpuDiagnosticOnly','timelineDiagnosticOnly','phaseDiagnosticOnly','diagnosticOnly','strictAcceptance'))or value.get('quietNativeOnly',True)is not True:raise ValueError('Diagnostic terminal cannot enter quiet mode')

def validate_plan(value):
    if type(COMMIT)is not str or not policy.COMMIT.fullmatch(COMMIT)or type(FULL_CASES)is not int or type(FULL_FILES)is not int:raise ValueError('Independent explicit candidate/census expectations required before plan validation')
    keys={'schema','approvedFor','commit','baseline','captureName','buildInventorySha256','buildReceiptSha256','fullDiscoverySha256','fullCaseCount','fullFileCount','launcherSourceSha256','nativeFixtureBlob'}
    contract=mode_contract()
    if type(value)is not dict or set(value)!=keys or value['schema']!=contract['schema'] or value['approvedFor']!=contract['approvedFor'] or value['commit']!=COMMIT or value['baseline']!=COMMIT or value['captureName']!=CAPTURE_NAME: raise ValueError('Exact one-shot typed quiet/CPU candidate plan required')
    if type(value['fullCaseCount'])is not int or value['fullCaseCount']!=FULL_CASES or type(value['fullFileCount'])is not int or value['fullFileCount']!=FULL_FILES or value['nativeFixtureBlob']!=policy.CURRENT_NATIVE_FIXTURE_BLOB: raise ValueError('Original native fixture and explicit full manifest dimensions required')
    if type(value['launcherSourceSha256'])is not dict or set(value['launcherSourceSha256'])!=set(CLOSURE): raise ValueError('Complete quiet launcher source closure required')
    for pin in [value[k] for k in ('buildInventorySha256','buildReceiptSha256','fullDiscoverySha256')]+list(value['launcherSourceSha256'].values()):policy.authorized(pin,'Metadata')
    return value

def validate_inventory(value,receipt):
    keys={'schema','buildSourceCommit','buildReceiptSha256','files','embeddedWasmAsset','assetRoles'}
    if type(value)is not dict or set(value)!=keys or value['schema']!='biolens-full-dist-inventory/1' or value['buildSourceCommit']!=COMMIT or value['buildReceiptSha256']!=receipt or type(value['files'])is not dict or len(value['files'])!=17 or value['embeddedWasmAsset']!=policy.EMBEDDED_WASM:raise ValueError('Exact root-reviewed complete17 build inventory required')
    for name,item in value['files'].items():
        policy.relative(name)
        if type(item)is not dict or set(item)!={'sha256','bytes'} or type(item['bytes'])is not int or item['bytes']<0:raise ValueError('Literal whole asset inventory required')
        policy.authorized(item['sha256'],'Asset')
    roles=value['assetRoles']
    if type(roles)is not dict or set(roles)!=ROLE_NAMES or any(type(path)is not str or path not in value['files'] for path in roles.values()) or len(set(roles.values()))!=len(roles):raise ValueError('Exact unique required asset roles must belong to complete inventory')
    if roles['html']!='index.html' or roles['embeddedWasm']!=policy.EMBEDDED_WASM['path'] or 'third-party/hash-wasm.txt'not in value['files']:raise ValueError('HTML, embedded WASM and license closure required')
    for role,prefix,suffix in (('mainScript','assets/index-','.js'),('sceneScript','assets/GenomeScene-','.js'),('importWorker','assets/import-worker-','.js'),('automaticWorker','assets/automatic-analysis.worker-','.js'),('stylesheet','assets/index-','.css')):
        if not roles[role].startswith(prefix) or not roles[role].endswith(suffix):raise ValueError('Required asset role has wrong type')
    if value['files'][policy.EMBEDDED_WASM['path']]!={key:policy.EMBEDDED_WASM[key] for key in ('bytes','sha256')}:raise ValueError('Exact embedded WASM bytes/hash required')
    return value

def verify_asset_roles(directory,inventory):
    # Validate declared entry roles against actual pinned HTML, not just names.
    html=base.raw(directory/'index.html',1024*1024).decode('utf-8')
    class BuildModeMarker(HTMLParser):
        def handle_starttag(self,tag,attrs):
            if tag=='meta' and any(key=='name' and (value or '').strip().lower()=='biolens-build-mode' for key,value in attrs):
                raise ValueError('Explicit diagnostic build mode cannot enter the quiet/native launcher')
    # A profiling renderer is a separately identified diagnostic, even if no
    # runtime collector was enabled. Never treat its overhead as quiet evidence.
    BuildModeMarker(convert_charrefs=True).feed(html)
    for role in ('mainScript','stylesheet'):
        if '"/'+inventory['assetRoles'][role]+'"'not in html:raise ValueError('Actual pinned HTML does not reference declared entry role')

def assert_socket_diagnostic_off(value):
    if value is not None:raise ValueError('Server socket diagnostic must be unset for existing native modes')

def environment(original,capture,python,report):
    assert_socket_diagnostic_off(original.get('BIOLENS_SERVER_SOCKET_DIAGNOSTIC'))
    env=dict(original)
    for name in policy.TOUCHED:env.pop(name,None)
    env.update(TEMP=str(capture/'temp'),TMP=str(capture/'temp'),BIOLENS_DATA=str(capture/'data'),BIOLENS_PYTHON=str(python),BIOLENS_ACK_MODE='production-compact',BIOLENS_BENCHMARK_STRAND='forward',BIOLENS_E2E_PRODUCTION='1',BIOLENS_E2E_PORT='3114',BIOLENS_NATIVE_GPU='1',PLAYWRIGHT_JSON_OUTPUT_FILE=str(report))
    if CPU_DIAGNOSTIC:env['BIOLENS_CPU_PROFILE']='1'
    if TIMELINE_DIAGNOSTIC:env['BIOLENS_TIMELINE_TRACE']='1'
    if PHASE_DIAGNOSTIC:env['BIOLENS_PHASE_TRACE']='1'
    validate_mode_environment(env)
    return env

def validate_mode_environment(env):
    assert_socket_diagnostic_off(env.get('BIOLENS_SERVER_SOCKET_DIAGNOSTIC'))
    for key in policy.SWITCHES:
        if env.get(key)!=('1'if CPU_DIAGNOSTIC and key=='BIOLENS_CPU_PROFILE'or TIMELINE_DIAGNOSTIC and key=='BIOLENS_TIMELINE_TRACE'or PHASE_DIAGNOSTIC and key=='BIOLENS_PHASE_TRACE'else None):raise ValueError('Diagnostic environment mode changed')
    for key,value in {'BIOLENS_ACK_MODE':'production-compact','BIOLENS_BENCHMARK_STRAND':'forward','BIOLENS_NATIVE_GPU':'1','BIOLENS_E2E_PRODUCTION':'1','BIOLENS_E2E_PORT':'3114','BIOLENS_E2E_ACK_MODE':None}.items():
        if env.get(key)!=value:raise ValueError('Native/ACK/orientation environment changed')

def validate_prepared_mode(prepared):
    if prepared.get('serverSocketDiagnostic','OFF')!='OFF':raise ValueError('Server socket diagnostic prepared mode changed')
    validate_mode_record(prepared)
    if prepared.get('schema')!=mode_contract()['preparedSchema']or prepared.get('captureStarted')is not False:raise ValueError('Prepared diagnostic/quiet schema changed')
    validate_mode_environment(prepared.get('environment',{}))

def verify(plan_sha):
    policy.authorized(plan_sha,'Explicit quiet preparation plan')
    raw=base.raw(base.ROOT_PLAN)
    if hashlib.sha256(raw).hexdigest()!=plan_sha:raise ValueError('Quiet root plan changed')
    plan=validate_plan(json.loads(raw))
    for name,pin in plan['launcherSourceSha256'].items():
        if base.sha(HERE/name)!=pin:raise ValueError('Quiet launcher source changed')
    for path,key in ((base.BUILD_INVENTORY,'buildInventorySha256'),(base.BUILD_RECEIPT,'buildReceiptSha256'),(base.EXPECTED_DISCOVERY,'fullDiscoverySha256')):
        if base.sha(path)!=plan[key]:raise ValueError('Quiet original metadata changed')
    inventory=validate_inventory(json.loads(base.raw(base.BUILD_INVENTORY)),plan['buildReceiptSha256'])
    capture=base.CAPTURES/CAPTURE_NAME;base.safe(base.CAPTURES);base.safe(capture)
    return plan,capture,inventory,json.loads(base.raw(base.EXPECTED_DISCOVERY))

def configure(args):
    global HISTORICAL_ATTRIBUTION
    attribution_path=getattr(args,'historical_attribution',None);attribution_pin=getattr(args,'historical_attribution_sha256',None)
    if bool(attribution_path)!=bool(attribution_pin):raise ValueError('Retrospective attribution path and explicit raw pin required together')
    if attribution_pin is not None:policy.authorized(attribution_pin,'Root-reviewed retrospective attribution')
    HISTORICAL_ATTRIBUTION=None if not attribution_path else {'path':str(attribution_path),'sha256':attribution_pin}
    configure_expectations(args)
    base.configure_runtime(args.repository_path,args.python_executable,args.dependency_root)
    base.configure_metadata({'rootPlan':args.root_plan,'buildInventory':args.build_inventory,'buildReceipt':args.build_receipt,'expectedDiscovery':args.expected_discovery})
    if base.git('rev-parse','HEAD')!=COMMIT:raise ValueError('Exact expected checkout HEAD required')
    if base.git('rev-parse',COMMIT+':problems/v4/check-event-timing-budget.mjs')!=GOLDEN_GATE_BLOB:raise ValueError('Original strict native budget gate changed')

def reject_prior_quiet_attempt(exclude=None):
    # Bridge historical quiet capture naming too. A fresh wrapper/name must not
    # authorize a second measurement of unchanged measured source. Functional
    # full-census captures are intentionally not scanned as quiet attempts.
    candidate=measured_source_identity(COMMIT)
    retrospective={}if HISTORICAL_ATTRIBUTION is None else historical_attributions(HISTORICAL_ATTRIBUTION['path'],HISTORICAL_ATTRIBUTION['sha256'])
    directories=list(base.CAPTURES.glob('v4-quiet*'))
    if len(directories)>512:raise ValueError('Quiet evidence inventory exceeds bounded review limit')
    for directory in directories:
        base.safe(directory)
        if directory==exclude:continue
        pinned_commit=None
        for name in ('capture-start.json','preflight.json','prepared.json'):
            path=directory/name
            if path.exists():
                receipt_raw=base.raw(path)
                value=json.loads(receipt_raw)
                if type(value)is not dict:raise ValueError('Malformed historical quiet metadata requires review')
                commit=value.get('commit',value.get('runtimeCommit'))
                if type(commit)is not str or not policy.COMMIT.fullmatch(commit):raise ValueError('Historical quiet metadata requires a full runtime commit')
                if name=='prepared.json':
                    legacy44=(directory.name,commit,hashlib.sha256(receipt_raw).hexdigest())==LEGACY_PREPARED44
                    if legacy44:
                        if value.get('schema')!='biolens-quiet-native44-prepared/1' or value.get('quietNativeOnly')is not True or value.get('captureStarted')is not False:raise ValueError('Original44 prepared receipt contract changed')
                    elif value.get('schema')!='biolens-quiet-native-prepared/1' or 'measuredSourceIdentity'not in value:raise ValueError('Historical prepared evidence requires its exact schema and measured-source identity')
                if pinned_commit is not None and pinned_commit!=commit:raise ValueError('Historical quiet runtime pins contradict each other')
                pinned_commit=commit
                previous=measured_source_identity(commit)
                if 'measuredSourceIdentity'in value and value['measuredSourceIdentity']!=previous:raise ValueError('Historical quiet measured-source receipt contradicts its pinned commit')
                if previous==candidate:raise ValueError('This measured source already has a quiet attempt; no docs-only reroll')
        attributed=retrospective.get(directory.name)
        if attributed and pinned_commit is not None and attributed['commit']!=pinned_commit:raise ValueError('Retrospective attribution contradicts historical runtime metadata')
        if pinned_commit is None:
            if not attributed:raise ValueError('Historical quiet directory lacks resolvable runtime metadata; review required')
            if attributed['measuredSourceIdentity']==candidate:raise ValueError('This measured source already has a historical quiet attempt; no docs-only reroll')
    return candidate

def owned(arguments,snapshot,env,stdout,receipt,seconds):
    if diagnostic_mode():validate_mode_environment(env)
    before=(os.environ.get('TEMP'),os.environ.get('TMP'))
    try:
        result=base.load('native-phase-windows-job').run_owned(arguments,snapshot,env,stdout,seconds)
    except Exception as error:
        base.publish(receipt,{'error':repr(error),'callerTempTmpUnchanged':before==(os.environ.get('TEMP'),os.environ.get('TMP')),'ownershipAbsenceProven':False,**(mode_fields()if diagnostic_mode() else {})});raise
    result={**result,'callerTempTmpUnchanged':before==(os.environ.get('TEMP'),os.environ.get('TMP'))}
    if diagnostic_mode():
        if any(key in result and result[key]is not expected for key,expected in mode_fields().items()):
            base.publish(receipt,{**result,'modeMismatch':True});raise ValueError('Owned diagnostic result mode mismatch')
        result.update(mode_fields());validate_mode_record(result)
    validate_owned_result_mode(result)
    base.publish(receipt,result)
    if not result['callerTempTmpUnchanged']or result.get('ownedJobActiveProcessesAfterCleanup')!=0:raise ValueError('Owned cleanup or caller environment restoration failed')
    base.port_clear()
    return result

def prepare(args):
    policy.authorized(args.plan_sha256,'Explicit quiet preparation plan') # Before IO.
    assert_socket_diagnostic_off(os.environ.get('BIOLENS_SERVER_SOCKET_DIAGNOSTIC'))
    configure(args);plan,capture,inventory,expected=verify(args.plan_sha256);base.port_clear()
    if capture.exists():raise ValueError('Fresh one-shot capture only; no reroll/overwrite')
    measured_identity=measured_source_identity(COMMIT)if diagnostic_mode() else reject_prior_quiet_attempt()
    base.verify_source(COMMIT,COMMIT,native_fixture_blob=policy.CURRENT_NATIVE_FIXTURE_BLOB);base.verify_dist(base.REPO/'dist',inventory);verify_asset_roles(base.REPO/'dist',inventory)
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
        sources=base.verify_source(COMMIT,COMMIT,snapshot,native_fixture_blob=policy.CURRENT_NATIVE_FIXTURE_BLOB);base.verify_dist(snapshot/'dist',inventory);verify_asset_roles(snapshot/'dist',inventory)
        env=environment(os.environ,capture,python,capture/'full-discovery.json');cli=snapshot/'node_modules/@playwright/test/cli.js'
        full_job=owned([node,cli,'test','--list','--reporter=json'],snapshot,env,capture/'full-discovery-stdout.txt',capture/'full-discovery-job.json',120)
        if full_job['timedOut']or full_job['exitCode']!=0:raise ValueError('Actual full discovery failed')
        env['PLAYWRIGHT_JSON_OUTPUT_FILE']=str(capture/'native-discovery.json')
        native_job=owned([node,cli,'test','e2e/v4-event-timing.spec.js','--list','--reporter=json'],snapshot,env,capture/'native-discovery-stdout.txt',capture/'native-discovery-job.json',120)
        if native_job['timedOut']or native_job['exitCode']!=0:raise ValueError('Actual selected discovery failed')
        selected=policy.validate_manifests(json.loads(base.raw(capture/'full-discovery.json')),json.loads(base.raw(capture/'native-discovery.json')),expected,plan)
        receipt={'schema':mode_contract()['preparedSchema'],'rootPlanSha256':args.plan_sha256,'commit':COMMIT,'measuredSourceIdentity':measured_identity,'source':sources,'dependencies':dependencies,'selectedId':selected,'fullDiscoverySha256':base.sha(capture/'full-discovery.json'),'nativeDiscoverySha256':base.sha(capture/'native-discovery.json'),'repository':str(base.REPO),'pythonExecutable':str(python),'dependencyRoot':str(base.DEPENDENCY_ROOT),'metadataPaths':base.metadata_identity(),'captureStarted':False,'serverSocketDiagnostic':'OFF',**mode_fields(),'environment':{key:env.get(key)for key in (*policy.TOUCHED,'BIOLENS_SERVER_SOCKET_DIAGNOSTIC')}}
        receipt['historicalAttribution']=HISTORICAL_ATTRIBUTION
        print('PREPARED ONLY SHA256='+base.publish(capture/'prepared.json',receipt),flush=True)
    except Exception as error:
        base.publish(capture/'prepare-rejected.json',{'error':repr(error),'captureStarted':False,**(mode_fields()if diagnostic_mode() else {})});raise

def validate_observation(value,cpu_diagnostic=False,timeline_diagnostic=False,phase_diagnostic=False):
    import math,re
    if any(type(mode)is not bool for mode in (cpu_diagnostic,timeline_diagnostic,phase_diagnostic))or sum((cpu_diagnostic,timeline_diagnostic,phase_diagnostic))>1:raise ValueError('Exclusive typed observation mode required')
    if phase_diagnostic:
        if value.get('instrumented')is not True or value.get('phaseInstrumentation',{}).get('enabled')is not True or any(value.get(key,{}).get('enabled')for key in ('cpuInstrumentation','timelineInstrumentation','commitInstrumentation'))or 'diagnosticCombination'in value:raise ValueError('Phase-only evidence required')
    elif timeline_diagnostic:
        if value.get('instrumented')is True or value.get('timelineInstrumentation',{}).get('enabled')is not True or any(value.get(key,{}).get('enabled')for key in ('cpuInstrumentation','commitInstrumentation','phaseInstrumentation')):raise ValueError('Timeline-only evidence required')
    elif cpu_diagnostic:
        if value.get('instrumented')is True or value.get('cpuInstrumentation',{}).get('enabled')is not True or any(value.get(key,{}).get('enabled')for key in ('timelineInstrumentation','commitInstrumentation','phaseInstrumentation')):raise ValueError('CPU-only evidence required')
    elif value.get('instrumented')is True or any(value.get(key,{}).get('enabled')for key in ('cpuInstrumentation','timelineInstrumentation','commitInstrumentation','phaseInstrumentation')):raise ValueError('Quiet evidence must not be instrumented')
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
        if cpu_diagnostic or timeline_diagnostic or phase_diagnostic:
            entry=op['entries'][0]
            if not all(type(entry.get(key))in(int,float)and math.isfinite(entry[key])for key in ('startTime','processingStart','processingEnd'))or not 0<=entry['startTime']<=entry['processingStart']<=entry['processingEnd']:raise ValueError('Finite original Event Timing attribution fields required')
        if '-key-'in op['id']:
            edit=op.get('editTarget',{})
            if edit.get('strand')!='+'or type(edit.get('start'))is not int or edit['start']<0 or edit.get('end')!=edit['start']+1 or edit.get('sequence')not in ('A','C','G','T'):raise ValueError('Original one-base key replacement required')

def validate_phase(attachments,observation):
    """Original collector only, complete retained rows, unchanged per-type1000 cap."""
    import math
    finite=lambda value:type(value)in(int,float)and math.isfinite(value)
    integer=lambda value:type(value)is int and value>=0
    allowed={'event-timing-observations','input-phase-observations'}
    if type(attachments)is not list or any(type(item)is not dict or item.get('name')not in allowed for item in attachments):raise ValueError('Extra/unknown attachment in phase-only capture')
    found=[item for item in attachments if item.get('name')=='input-phase-observations']
    if len(found)!=1 or found[0].get('contentType')!='application/json'or type(found[0].get('body'))is not str or len(found[0]['body'])>4*((8*1024*1024+2)//3):raise ValueError('One bounded inline phase attachment required')
    raw=base64.b64decode(found[0]['body'],validate=True)
    if len(raw)>8*1024*1024:raise ValueError('Phase attachment byte cap exceeded')
    def unique(pairs):
        value={}
        for key,item in pairs:
            if key in value:raise ValueError('Duplicate phase JSON key')
            value[key]=item
        return value
    phase=json.loads(raw.decode('utf-8'),object_pairs_hook=unique,parse_constant=lambda value:(_ for _ in ()).throw(ValueError('Nonfinite phase JSON')))
    if type(phase)is not dict or phase!=observation.get('phaseInstrumentation'):raise ValueError('Phase attachment/observation mismatch')
    expected={'enabled':True,'attributionComplete':True,'combinedTimelineDiagnostic':False,'targetCertification':False,'incomplete':False,'installedListeners':8,'limitPerType':1000,'droppedErrors':0}
    if any(type(phase.get(key))is not type(value)or phase[key]!=value for key,value in expected.items())or phase.get('errors')!=[]:raise ValueError('Incomplete/combined/error phase capture')
    if not all(finite(phase.get(key))for key in ('startedAt','workloadStartedAt','endedAt','timeOrigin','listenerTimeMs'))or not 0<=phase['startedAt']<=phase['workloadStartedAt']<=phase['endedAt']or phase['timeOrigin']<0 or phase['listenerTimeMs']<0 or not integer(phase.get('listenersCalled')):raise ValueError('Invalid phase clock/count metadata')
    setup=phase.get('setupSummary')
    if type(setup)is not dict or setup.get('startedAt')!=phase['startedAt']or setup.get('endedAt')!=phase['workloadStartedAt']:raise ValueError('Original one-time startup reset summary required')
    operations=observation['operations'];ids={op['id']for op in operations};windows={};previous_end=phase['workloadStartedAt']
    for op in operations:
        began,verified=op.get('began'),op.get('verifiedAt');native=op.get('events',[])
        if len(native)!=1 or not all(finite(value)for value in (began,verified,native[0].get('startTime')))or not previous_end<=began<=native[0]['startTime']<=verified<=phase['endedAt']:raise ValueError('Finite ordered original operation/native event windows required')
        windows[op['id']]=(began,verified,native[0]['startTime']);previous_end=verified
    def tagged_time(operation_id,*times):
        if operation_id is not None:
            began,verified,_=windows[operation_id]
            if any(not began<=time<=verified for time in times):raise ValueError('Tagged main-thread record outside its original operation')
    event_types=('keydown','beforeinput','input','keyup')
    events,dropped=phase.get('events'),phase.get('dropped')
    if type(events)is not dict or set(events)!=set(event_types)or type(dropped)is not dict or set(dropped)!=set(event_types)or any(type(value)is not int or value!=0 for value in dropped.values()):raise ValueError('Input event cap/drop contract changed')
    event_count=0;unpaired=0;key_captures={op['id']:0 for op in operations if '-key-'in op['id']}
    for kind,rows in events.items():
        if type(rows)is not list or len(rows)>1000:raise ValueError('Input event1000 cap exceeded')
        pairs={}
        for row in rows:
            if type(row)is not dict or type(row.get('id'))is not int or row['id']<=0 or row.get('type')!=kind or row.get('phase')not in ('capture','bubble')or type(row.get('eventPhase'))is not int or row['eventPhase']not in (1,2,3)or not finite(row.get('at'))or not phase['workloadStartedAt']<=row['at']<=phase['endedAt']or not finite(row.get('eventTime'))or row['eventTime']<0 or row['eventTime']>row['at']or any(type(row.get(key))is not bool for key in ('trusted','editorTarget','defaultPrevented'))or row.get('operationId')not in ids|{None}:raise ValueError('Malformed phase input event')
            tagged_time(row.get('operationId'),row['at'])
            expected_phase=1 if row['phase']=='capture'else 3
            if row['eventPhase']!=expected_phase and not(row['eventPhase']==2 and row.get('operationId')is None and row['editorTarget']is False):raise ValueError('Unexpected document native event phase')
            if kind=='keydown'and row['phase']=='capture'and row.get('operationId')in key_captures and row['trusted']and row['editorTarget']and row['eventTime']==windows[row['operationId']][2]:key_captures[row['operationId']]+=1
            pair=pairs.setdefault(row['id'],{})
            if row['phase']in pair:raise ValueError('Duplicate native event phase')
            pair[row['phase']]=row
        for pair in pairs.values():
            if len(pair)!=2:unpaired+=1;continue
            first,last=pair['capture'],pair['bubble']
            if first['at']>last['at']or any(first[key]!=last[key]for key in ('eventTime','trusted','operationId','editorTarget')):raise ValueError('Inconsistent native event identity/order')
        event_count+=len(rows)
    if event_count!=phase['listenersCalled']:raise ValueError('Input listener count/retained rows mismatch')
    if any(count!=1 for count in key_captures.values()):raise ValueError('One matching trusted editor keydown capture per original key operation required')
    runtime=phase.get('runtime');types=('render','commit','worker','trigger','publication')
    if type(runtime)is not dict or runtime.get('enabled')is not False or runtime.get('errors')!=[]or type(runtime.get('errorsDropped',0))is not int or runtime.get('errorsDropped',0)!=0 or runtime.get('retention')!='first 1000 records per type; later records counted as dropped':raise ValueError('Runtime incomplete/error/retention contract changed')
    records,counts,lost=runtime.get('records'),runtime.get('counts'),runtime.get('dropped')
    if type(records)is not list or len(records)>5000 or type(counts)is not dict or not set(counts)<=set(types)or any(not integer(value)or value>1000 for value in counts.values())or type(lost)is not dict or not set(lost)<=set(types)or any(type(value)is not int or value!=0 for value in lost.values()):raise ValueError('Runtime cap/drop contract changed')
    seen={kind:0 for kind in types};components={};untagged=0
    for row in records:
        if type(row)is not dict or row.get('type')not in types or row.get('operationId')not in ids|{None}:raise ValueError('Malformed runtime record identity')
        kind=row['type'];seen[kind]+=1
        if type(row.get('index'))is not int or row['index']!=seen[kind]:raise ValueError('Runtime record ordinal gap/duplicate')
        if row.get('operationId')is None:untagged+=1
        if kind=='render':
            if not all(finite(row.get(key))for key in ('start','end','duration'))or not phase['workloadStartedAt']<=row['start']<=row['end']<=phase['endedAt']or row['duration']!=row['end']-row['start']:raise ValueError('Invalid component render span')
            tagged_time(row.get('operationId'),row['start'],row['end'])
        elif kind=='worker':
            if type(row.get('requestId'))is not int or row['requestId']<0 or not all(finite(row.get(key))for key in ('mainReceive','workerTimeOrigin','received','computeStart','computeEnd','postStart','duration'))or not phase['workloadStartedAt']<=row['mainReceive']<=phase['endedAt']or not 0<=row['received']<=row['computeStart']<=row['computeEnd']<=row['postStart']or row['duration']!=row['computeEnd']-row['computeStart']:raise ValueError('Invalid worker phase clock (not main-thread time)')
            if row.get('operationId')is not None and row['mainReceive']<windows[row['operationId']][0]:raise ValueError('Worker response precedes its originating operation')
        elif not finite(row.get('time'))or not phase['workloadStartedAt']<=row['time']<=phase['endedAt']:raise ValueError('Invalid runtime browser timestamp')
        else:tagged_time(row.get('operationId'),row['time'])
        if kind in ('render','commit'):
            if row.get('component')not in ('App','GenomeScene','Molecule','BasePairs','InlineSequenceEditor','AutomaticAnalysis')or row.get('instance')not in ('main','lens','dock'):raise ValueError('Unknown component/instance label')
            key=row['component']+':'+kind;components[key]=components.get(key,0)+1
        if kind=='trigger'and(type(row.get('label'))is not str or not 1<=len(row['label'])<=128):raise ValueError('Invalid fixed trigger label')
        if kind=='publication'and row.get('stage')not in ('enqueue','updater','commit','worker','bind'):raise ValueError('Invalid publication stage')
    if any(seen[kind]!=counts.get(kind,0)for kind in types):raise ValueError('Runtime count/retained rows mismatch')
    if not all(components.get(component+':render',0)>0 for component in ('App','GenomeScene')):raise ValueError('Actual App and scene component spans required')
    return {'phaseBytes':len(raw),'phaseSha256':hashlib.sha256(raw).hexdigest(),'inputEventRows':event_count,'unpairedNativeEventIds':unpaired,'runtimeCounts':seen,'runtimeComponentCounts':components,'untaggedRuntimeRows':untagged,'retentionPerType':1000,'clockMeaning':'Browser event/component timestamps share performance.now clock; worker timestamps retain separate origin. Capture/bubble gaps are unknown, not zero. Function-body spans include called work/interruption but exclude subsequent React child execution; nested spans must not be summed. Layout-effect commits are timestamps, not whole commit durations.'}


def validate_timeline(attachments,observation):
    """Complete original-workload trace; ordering bounds, never exact clock equality."""
    import math
    limit=20*1024*1024
    allowed={'event-timing-observations','browser-timeline-trace','browser-timeline-capture-metadata'}
    if type(attachments)is not list or any(type(item)is not dict or item.get('name')not in allowed for item in attachments):raise ValueError('Unknown/extra attachment in timeline-only capture')
    def attachment(name,cap):
        found=[item for item in attachments if item.get('name')==name]
        if len(found)!=1 or found[0].get('contentType')!='application/json' or type(found[0].get('body'))is not str or len(found[0]['body'])>4*((cap+2)//3):raise ValueError('One bounded complete inline timeline attachment required: '+name)
        raw=base64.b64decode(found[0]['body'],validate=True)
        if len(raw)>cap:raise ValueError('Timeline attachment byte cap exceeded')
        def unique(pairs):
            value={}
            for key,item in pairs:
                if key in value:raise ValueError('Duplicate timeline JSON key')
                value[key]=item
            return value
        return raw,json.loads(raw.decode('utf-8'),object_pairs_hook=unique,parse_constant=lambda value:(_ for _ in ()).throw(ValueError('Nonfinite timeline JSON')))
    raw,trace=attachment('browser-timeline-trace',limit)
    _,metadata=attachment('browser-timeline-capture-metadata',65536)
    if type(metadata)is not dict or metadata!=observation.get('timelineInstrumentation'):raise ValueError('Timeline metadata/observation mismatch')
    required={'enabled':True,'targetCertification':False,'combinedPhaseDiagnostic':False,'maxBytes':limit,'bytes':len(raw),'truncated':False,'eof':True,'incompleteWorkload':False,'captureError':None,'complete':True,'dataLossOccurred':False}
    if any(type(metadata.get(key))is not type(value)or metadata[key]!=value for key,value in required.items())or 'compositor'in metadata:raise ValueError('Incomplete/combined/compositor timeline metadata')
    categories=['devtools.timeline','blink.user_timing','input','latencyInfo','disabled-by-default-devtools.timeline','disabled-by-default-devtools.timeline.frame']
    if metadata.get('categories')!=categories:raise ValueError('Original timeline-only categories required')
    if type(trace)is not dict or type(trace.get('traceEvents'))is not list or any(trace.get(key)for key in ('incomplete','truncated','dataLossOccurred','error')):raise ValueError('Complete timeline trace JSON required')
    finite=lambda value:type(value)in(int,float)and math.isfinite(value)
    operations=observation.get('operations',[])
    expected=[f'{layout}-{kind}-{i}'for layout in ('Studio','Immersive')for kind in ('key','click')for i in range(10)]
    if type(operations)is not list or [op.get('id')for op in operations]!=expected:raise ValueError('All40 exact original operation IDs required')
    names=['biolens-workload:begin']+[f'biolens-operation:{identity}:{phase}'for identity in expected for phase in ('begin','trusted-event','visible-verified')]+['biolens-workload:end']
    marks={}
    for event in trace['traceEvents']:
        if type(event)is not dict:raise ValueError('Malformed timeline event')
        name=event.get('name','')
        if type(name)is not str:raise ValueError('Invalid timeline event name')
        if not name.startswith(('biolens-operation:','biolens-workload:')):continue
        if name not in names or name in marks or not finite(event.get('ts'))or event['ts']<0 or event.get('ph')not in ('R','I','i')or 'blink.user_timing'not in event.get('cat','').split(',')or type(event.get('pid'))is not int or type(event.get('tid'))is not int:raise ValueError('Missing/duplicate/unknown or malformed original User Timing mark')
        marks[name]=event
    if set(marks)!=set(names):raise ValueError('Incomplete original timeline workload marks')
    thread={(event['pid'],event['tid'])for event in marks.values()}
    timestamps=[marks[name]['ts']/1000 for name in names]
    if len(thread)!=1 or timestamps!=sorted(timestamps):raise ValueError('Timeline workload marks out of order/thread')
    before=observation.get('calibrationBefore',{}).get('entries',[])
    after=observation.get('calibrationAfter',{}).get('entries',[])
    if not before or not after or not all(type(entry)is dict and finite(entry.get('processingEnd'))for entry in before)or not all(type(entry)is dict and finite(entry.get('startTime'))for entry in after):raise ValueError('Real calibration clock bounds required')
    before_end=max(entry['processingEnd']for entry in before);after_start=min(entry['startTime']for entry in after)
    low,high=-math.inf,math.inf
    def constrain(name,browser_low,browser_high):
        nonlocal low,high
        if not finite(browser_low)or not finite(browser_high)or not 0<=browser_low<=browser_high:raise ValueError('Invalid browser ordering interval')
        timestamp=marks[name]['ts']/1000
        low=max(low,timestamp-browser_high);high=min(high,timestamp-browser_low)
        if low>high:raise ValueError('Timeline/browser ordering clock constraints do not intersect')
    for index,operation in enumerate(operations):
        began,verified=operation.get('began'),operation.get('verifiedAt')
        events=operation.get('events',[]);entries=operation.get('entries',[])
        if len(events)!=1 or events[0].get('trusted')is not True or not finite(events[0].get('startTime'))or len(entries)!=1:raise ValueError('Original trusted native event and Event Timing required')
        event_time=events[0]['startTime'];entry=entries[0]
        if not finite(began)or not finite(verified)or not before_end<=began<=event_time<=verified<=after_start:raise ValueError('Operation outside real workload/calibration bounds')
        if not all(finite(entry.get(key))for key in ('startTime','processingStart','processingEnd'))or not began<=entry['startTime']<=entry['processingStart']<=entry['processingEnd']<=verified:raise ValueError('Event Timing outside original operation interval')
        next_begin=operations[index+1].get('began')if index+1<len(operations)else after_start
        if not finite(next_begin)or verified>next_begin:raise ValueError('Overlapping original operation intervals')
        duration=operation.get('duration')
        if not finite(duration)or duration<0 or entry.get('duration')!=duration or entry['startTime']+duration-4>next_begin or entry['startTime']+duration+4<entry['processingEnd']:raise ValueError('Quantized Event Timing completion outside workload coverage')
        prefix='biolens-operation:'+operation['id']+':'
        constrain(prefix+'begin',began,event_time)
        constrain(prefix+'trusted-event',event_time,verified)
        constrain(prefix+'visible-verified',verified,next_begin)
    constrain('biolens-workload:begin',before_end,operations[0]['began'])
    constrain('biolens-workload:end',operations[-1]['verifiedAt'],after_start)
    return {'traceBytes':len(raw),'traceSha256':hashlib.sha256(raw).hexdigest(),'traceEvents':len(trace['traceEvents']),'originalMarks':len(marks),'traceMainThread':list(next(iter(thread))),'inferredTraceClockOffsetMs':[low,high],'clockMapping':'Conservative intersection from actual fixture ordering: begin before trusted event; trusted before visible verification; verification before next begin, or post-trace calibration. No simultaneous detail.now/mark assumption, symmetric padding, exact offset or exclusive CPU claim.','operationCompletionQuantizationMs':4}


def validate_cpu_profile(attachments,observation):
    import math
    for item in attachments:
        name=item.get('name','')
        if name.startswith(('main-thread-cpu-profile','cpu-profile-capture'))and name!='main-thread-cpu-profile':raise ValueError('Incomplete/unknown CPU profile attachment')
        if name.startswith(('input-phase-','browser-timeline-','component-commit-','long-animation-frame-','compositor-')):raise ValueError('Unexpected additional diagnostic attachment in CPU-only capture')
    matches=[item for item in attachments if item.get('name')=='main-thread-cpu-profile']
    if len(matches)!=1 or type(matches[0].get('body'))is not str or len(matches[0]['body'])>24*1024*1024:raise ValueError('One bounded complete inline CPU profile required')
    raw=base64.b64decode(matches[0]['body'],validate=True)
    if len(raw)>16*1024*1024:raise ValueError('CPU profile byte cap exceeded')
    profile=json.loads(raw)
    finite=lambda value:type(value)in(int,float)and math.isfinite(value)
    if type(profile)is not dict or any(profile.get(key)for key in ('incomplete','truncated','dataLossOccurred'))or not all(finite(profile.get(key))for key in ('startTime','endTime'))or not 0<=profile['startTime']<profile['endTime']:raise ValueError('Invalid/incomplete CPU profile clock bounds')
    nodes,samples,deltas=(profile.get(key)for key in ('nodes','samples','timeDeltas'))
    if type(nodes)is not list or not 1<=len(nodes)<=100000 or type(samples)is not list or not 1<=len(samples)<=1000000 or type(deltas)is not list or len(samples)!=len(deltas):raise ValueError('Incomplete/oversized CPU nodes/samples/deltas')
    ids=set()
    for node in nodes:
        if type(node)is not dict or type(node.get('id'))is not int or node['id']<=0 or node['id']in ids or type(node.get('callFrame'))is not dict:raise ValueError('Invalid/duplicate CPU node')
        ids.add(node['id'])
    if any(type(sample)is not int or sample not in ids for sample in samples)or any(not finite(delta)for delta in deltas):raise ValueError('Unknown sample node or invalid signed CPU delta')
    timestamp=profile['startTime']
    for delta in deltas:
        timestamp+=delta
        if not finite(timestamp)or not profile['startTime']<=timestamp<=profile['endTime']:raise ValueError('Signed CPU sample timestamp outside capture bounds')
    parents={};edges=0
    for node in nodes:
        children=node.get('children',[])
        if type(children)is not list or any(type(child)is not int or child not in ids for child in children):raise ValueError('Unknown CPU child node')
        edges+=len(children)
        if edges>1000000:raise ValueError('CPU tree edge cap exceeded')
        for child in children:
            if child in parents:raise ValueError('CPU child has duplicate parents')
            parents[child]=node['id']
    settled=set()
    for identity in ids:
        pending=set();current=identity
        while current in parents and current not in settled:
            if current in pending:raise ValueError('Cyclic CPU profile tree')
            pending.add(current);current=parents[current]
        settled.update(pending)
    instrumentation=observation.get('cpuInstrumentation',{});anchor=instrumentation.get('clockAnchor',{})
    if instrumentation.get('enabled')is not True or instrumentation.get('samplingIntervalUs')!=1000 or instrumentation.get('targetCertification')is not False:raise ValueError('Original CPU diagnostic contract required')
    keys=('browserBeforeStartMs','browserAfterStartMs','browserBeforeStopMs','browserAfterStopMs','profileStartUs','profileEndUs')
    if not all(finite(anchor.get(key))for key in keys)or not anchor['browserBeforeStartMs']<=anchor['browserAfterStartMs']<=anchor['browserBeforeStopMs']<=anchor['browserAfterStopMs']or anchor['profileStartUs']!=profile['startTime']or anchor['profileEndUs']!=profile['endTime']:raise ValueError('Incomplete CPU clock anchor')
    low=max(profile['startTime']/1000-anchor['browserAfterStartMs'],profile['endTime']/1000-anchor['browserAfterStopMs']);high=min(profile['startTime']/1000-anchor['browserBeforeStartMs'],profile['endTime']/1000-anchor['browserBeforeStopMs'])
    if low>high:raise ValueError('CPU CDP clock brackets do not intersect')
    markers=anchor.get('markers')
    if type(markers)is not list or len(markers)!=2:raise ValueError('Original before/after CPU clock-marker metadata required')
    for marker,phase,name in zip(markers,('before','after'),('biolensCpuClockBeforeWorkload','biolensCpuClockAfterWorkload')):
        if type(marker)is not dict or marker.get('phase')!=phase or marker.get('functionName')!=name or not all(finite(marker.get(key))for key in ('browserBeforeMs','browserAfterMs'))or marker['browserBeforeMs']>marker['browserAfterMs']:raise ValueError('Invalid CPU clock-marker metadata')
    before,after=markers
    if not anchor['browserAfterStartMs']<=before['browserBeforeMs']<=before['browserAfterMs']<=after['browserBeforeMs']<=after['browserAfterMs']<=anchor['browserBeforeStopMs']:raise ValueError('CPU markers do not bracket the profiled workload')
    workload_start,workload_end=before['browserAfterMs'],after['browserBeforeMs']
    operations=observation.get('operations')
    if type(operations)is not list or len(operations)!=40:raise ValueError('All40 original operations required for CPU coverage')
    for operation in operations:
        entries=operation.get('entries',[]);duration=operation.get('duration')
        if len(entries)!=1 or not finite(duration)or duration<0:raise ValueError('One finite original Event Timing entry required for CPU coverage')
        entry=entries[0]
        if not all(finite(entry.get(key))for key in ('startTime','processingStart','processingEnd'))or not workload_start<=entry['startTime']<=entry['processingStart']<=entry['processingEnd']<=workload_end:raise ValueError('Original operation lies outside CPU workload markers')
        # Event Timing duration is quantized to 8 ms. Its completion interval
        # [duration-4,duration+4] must intersect the honest workload window and
        # not finish wholly before native processing. Do not treat +/-4 as CPU
        # clock alignment, trim operations, or require the uncertain upper edge
        # to precede the after-marker when the true finish may still be inside.
        finish_low=entry['startTime']+max(0,duration-4)
        finish_high=entry['startTime']+duration+4
        if finish_low>workload_end or finish_high<entry['processingEnd']:raise ValueError('Quantized operation completion is outside CPU workload coverage')
    # Signed deltas remain verbatim; absent/inconsistent named STACK samples are
    # handled by the existing attributor's conservative CDP-bracket fallback.
    return {'profileBytes':len(raw),'profileSha256':hashlib.sha256(raw).hexdigest(),'nodes':len(nodes),'samples':len(samples),'signedDeltasPreserved':True,'cdpClockOffsetMs':[low,high],'namedStackSamplesRequired':False,'browserWorkloadWindowMs':[workload_start,workload_end],'operationCompletionQuantizationMs':4}

def capture_once(args):
    policy.authorized(args.plan_sha256,'Explicit quiet preparation plan');policy.authorized(args.prepared_sha256,'Explicit quiet GO prepared receipt') # Before IO.
    assert_socket_diagnostic_off(os.environ.get('BIOLENS_SERVER_SOCKET_DIAGNOSTIC'))
    configure(args);plan,capture,inventory,expected=verify(args.plan_sha256);snapshot=capture/'snapshot'
    if base.sha(capture/'prepared.json')!=args.prepared_sha256:raise ValueError('Exact reviewed quiet prepared receipt required')
    prepared=json.loads(base.raw(capture/'prepared.json'));validate_prepared_mode(prepared);base.validate_prepared_runtime(prepared);base.validate_snapshot_dependencies(snapshot)
    validate_prepared_attribution(prepared)
    measured_identity=measured_source_identity(COMMIT)if diagnostic_mode() else reject_prior_quiet_attempt(exclude=capture)
    if prepared.get('measuredSourceIdentity')!=measured_identity:raise ValueError('Prepared measured-source identity changed; fresh review required')
    if prepared.get('rootPlanSha256')!=args.plan_sha256 or prepared.get('commit')!=COMMIT or (capture/'prepare-rejected.json').exists():raise ValueError('Prepared quiet/CPU identity invalid')
    if prepared['source']!=base.verify_source(COMMIT,COMMIT,snapshot,native_fixture_blob=policy.CURRENT_NATIVE_FIXTURE_BLOB):raise ValueError('Prepared source closure changed')
    base.verify_dist(base.REPO/'dist',inventory);base.verify_dist(snapshot/'dist',inventory);node,python,dependencies=base.dependency_identity()
    if dependencies!=prepared['dependencies']or any(base.sha(capture/name)!=prepared[key]for name,key in (('full-discovery.json','fullDiscoverySha256'),('native-discovery.json','nativeDiscoverySha256'))):raise ValueError('Dependencies/discovery changed')
    policy.validate_manifests(json.loads(base.raw(capture/'full-discovery.json')),json.loads(base.raw(capture/'native-discovery.json')),expected,plan);base.port_clear()
    for name in ('capture-start.json','native-report.json','native-output','native-stdout.txt','capture-terminal.json','capture-rejected.json','strict-gate-stdout.txt','strict-gate-result.json','cpu-diagnostic-validation.json','timeline-diagnostic-validation.json','phase-only-diagnostic-validation.json','quiet-validation.json'):
        if(capture/name).exists():raise ValueError('Single-use evidence exists; no reroll')
    env=environment(os.environ,capture,python,capture/'native-report.json');cli=snapshot/'node_modules/@playwright/test/cli.js'
    start={'preparedSha256':args.prepared_sha256,'commit':COMMIT,'measuredSourceIdentity':measured_identity,**mode_fields(),'originalOperations':40};validate_mode_record(start);base.publish(capture/'capture-start.json',start)
    try:
        result=owned([node,cli,'test','e2e/v4-event-timing.spec.js','--retries=0','--trace=off','--reporter=line,json','--output='+str(capture/'native-output')],snapshot,env,capture/'native-stdout.txt',capture/'capture-terminal.json',360)
        validate_owned_result_mode(result)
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
        observation=json.loads(base64.b64decode(attachments[0]['body'],validate=True));validate_observation(observation,cpu_diagnostic=CPU_DIAGNOSTIC,timeline_diagnostic=TIMELINE_DIAGNOSTIC,phase_diagnostic=PHASE_DIAGNOSTIC)
        from urllib.parse import urlsplit,unquote
        if not observation.get('assets'):raise ValueError('Actual loaded assets missing')
        for asset in observation['assets']:
            address=urlsplit(asset)
            if address.hostname!='127.0.0.1'or address.port!=3114 or unquote(address.path).lstrip('/')not in inventory['files']:raise ValueError('Loaded asset outside pinned dist')
        if PHASE_DIAGNOSTIC:
            details=validate_phase(results[0].get('attachments',[]),observation)
            base.publish(capture/'phase-only-diagnostic-validation.json',{**mode_fields(),'originalOperations':40,'reportSha256':base.sha(capture/'native-report.json'),'device':observation['device'],**details,'limitation':'Actual component-body elapsed spans and layout-effect timestamps only; nested spans cannot be summed, no exclusive CPU, host-commit duration, quiet latency acceptance or physical presentation claim.'})
            return
        if TIMELINE_DIAGNOSTIC:
            details=validate_timeline(results[0].get('attachments',[]),observation)
            base.publish(capture/'timeline-diagnostic-validation.json',{**mode_fields(),'originalOperations':40,'reportSha256':base.sha(capture/'native-report.json'),'device':observation['device'],**details,'limitation':'Instrumented browser trace only; no quiet latency acceptance, exclusive CPU, physical presentation or compositor certification.'})
            return
        if CPU_DIAGNOSTIC:
            details=validate_cpu_profile(results[0].get('attachments',[]),observation)
            base.publish(capture/'cpu-diagnostic-validation.json',{**mode_fields(),'originalOperations':40,'reportSha256':base.sha(capture/'native-report.json'),'device':observation['device'],**details,'limitation':'Instrumented sampling only; no quiet latency acceptance, exclusive CPU or physical presentation claim. Use existing uncertainty-aware per-operation attributor.'})
            return
        # The unchanged gate is captured separately; functional PASS never masks
        # its failure. No automatic schema100 or second browser attempt follows.
        gate=owned([node,snapshot/'problems/v4/check-event-timing-budget.mjs',capture/'native-report.json'],snapshot,env,capture/'strict-gate-stdout.txt',capture/'strict-gate-result.json',30)
        if gate['timedOut']or gate['exitCode']!=0 or gate.get('ownedJobActiveProcessesAfterCleanup')!=0:raise ValueError('Original strict native<50 gate FAILED; retained, never retried')
        base.publish(capture/'quiet-validation.json',{'strictDiscreteGatePassed':True,'originalOperations':40,'reportSha256':base.sha(capture/'native-report.json'),'device':observation['device'],'physicalPresentationCertified':False,'minimumHardwareCertified':False})
    except Exception as error:
        base.publish(capture/'capture-rejected.json',{'error':repr(error),**mode_fields()});raise

def validate_prepared_attribution(prepared):
    if prepared.get('historicalAttribution')!=HISTORICAL_ATTRIBUTION:raise ValueError('Prepared retrospective attribution path/raw pin changed')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);mode=parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--prepare-only',action='store_true');mode.add_argument('--capture-once',action='store_true')
    parser.add_argument('--plan-sha256',required=True);parser.add_argument('--prepared-sha256')
    diagnostics=parser.add_mutually_exclusive_group()
    diagnostics.add_argument('--cpu-diagnostic',action='store_true',help='Explicit separately approved CPU-only diagnostic; never quiet acceptance.')
    diagnostics.add_argument('--timeline-diagnostic',action='store_true',help='Explicit separately approved timeline-only diagnostic; never quiet acceptance.')
    diagnostics.add_argument('--phase-diagnostic',action='store_true',help='Explicit separately approved existing phase hooks only; never combined tracing or quiet acceptance.')
    parser.add_argument('--repository-path',required=True);parser.add_argument('--python-executable',default=str(base.DEFAULT_PYTHON));parser.add_argument('--dependency-root',default=str(base.DEFAULT_DEPENDENCY_ROOT))
    for name in ('root-plan','build-inventory','expected-discovery'):parser.add_argument('--'+name,required=True)
    parser.add_argument('--build-receipt',required=True)
    parser.add_argument('--historical-attribution');parser.add_argument('--historical-attribution-sha256')
    parser.add_argument('--expected-commit',required=True);parser.add_argument('--expected-full-cases',required=True,type=int);parser.add_argument('--expected-full-files',required=True,type=int);args=parser.parse_args()
    if args.prepare_only:prepare(args)
    else:capture_once(args)
