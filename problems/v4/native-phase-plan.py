"""Pure prospective launcher policy. No process or filesystem work on import."""
import hashlib
import math
import pathlib
import re

LEGACY_BASELINE='fb65e12dc33d564d861892fcb1cc962893f38843'
NATIVE_FIXTURE_PATH='e2e/v4-event-timing.spec.js'
LEGACY_NATIVE_FIXTURE_BLOB='a75c25487cb8627a3fe98214074dbd4e7c5bc35e'
# Reviewed sole fixture delta: explicitly guest:false. Operations, first sample,
# thresholds and all other measurement sources remain the legacy contract.
CURRENT_NATIVE_FIXTURE_BLOB='927fc6c35770ef7037d1de6481e45dc6709efaa8'
EMBEDDED_BUILD='a9355a9fd80c71a1544a2b2575376789aceb5a79'
EMBEDDED_WASM={'path':'assets/editor-draft-hash-wasm-C3Z5Vkzd.js','sha256':'1f8353b82ae714457667619e2dea60a7a4d5c447097a7ee1cc92b30903b872dd','bytes':18196}
EMBEDDED_DIST_PATHS=frozenset(('index.html','third-party/hash-wasm.txt',*( 'assets/'+name for name in (
    'AlphaFoldPanel-DMq5wiPz.js','automatic-analysis.worker-CGH8shVf.js','ComputationPolicyControls-DK_f_NiK.js',
    'editor-draft-hash-wasm-C3Z5Vkzd.js','GenomeScene-BX5iI5sw.js','historical-tool-snapshot-Dc1hfuF3.js',
    'import-worker-CVr_ISi_.js','index-Bix04ou0.js','index-DUTIOwQG.css','jaspar-vertebrates-2026-data-DjgNOPvL.js',
    'LocalComputationPolicyControls-CaR4PnTb.js','OptimizationPanel-Bes4f2PV.js','ResearchPanel-D4CgAKGO.js',
    'TrainingPanel-nZZidU9T.js','use-submission-identity-DegO5Nqz.js'))))
TITLE='AUT42 trusted discrete interactions: Event Timing rendering-update observations'
RECOVERY_EMBEDDED_BUILD='3670f13a539d89575483073679cc47dd3fffe5d8'
# Read-only inventory of the already-built recovery candidate. This declaration
# grants no build/capture authority; independently pinned receipts remain required.
RECOVERY_DIST_FILES={name:{'bytes':size,'sha256':digest} for name,size,digest in (
 ('index.html',475,'844091713092e3805e2373734da2df54ffb058318a223c930f943cf423afdb1b'),
 ('assets/AlphaFoldPanel-DeuR84-o.js',43773,'e35ad82a3d157a6c9d4dd45dae8c45020c5a52634118a7442951da87c2ae91bd'),
 ('assets/automatic-analysis.worker-CGH8shVf.js',62528,'a2f5e6be38d87413f183d250005c502113b94a1f6cb4d012330c8aae2e76c45e'),
 ('assets/ComputationPolicyControls-ldtOJ4_W.js',5573,'98485ce9e344ff99e0727abaf0b8b348ea64fef620d41907cbafe8a568e27908'),
 ('assets/editor-draft-hash-wasm-C3Z5Vkzd.js',18196,'1f8353b82ae714457667619e2dea60a7a4d5c447097a7ee1cc92b30903b872dd'),
 ('assets/GenomeScene-D9PLXH-n.js',1063246,'730c5c6af71eb987e7bea544f222e9f582d036b3af0374b4add11561784f620c'),
 ('assets/historical-tool-snapshot-Dc1hfuF3.js',601,'e44b35af9b57dc737044c63726784c179ce45f08062ac2115f717b6589261914'),
 ('assets/import-worker-_CY4ygXw.js',127281,'81b385611c724f0c8b9dc3fe5cc157172a6fc1aa5746f2fac14953fc59be617c'),
 ('assets/index-8KQkhcIP.js',1097374,'ac0fa5aae4ccaa7e78b29b081bd03f2d1e08981676626509aa4156908dae4846'),
 ('assets/index-DUTIOwQG.css',75101,'88b37f488811c0f8dd66eaaff65d38c07907cfbe4c39585b5fdb7cd50da660c0'),
 ('assets/jaspar-vertebrates-2026-data-DjgNOPvL.js',128354,'194cbc6d37a9ab2c0a2cd51d716497f3df904aa3233dae044d21bc9a166a44b9'),
 ('assets/LocalComputationPolicyControls-e1_OSBY9.js',4228,'525a800046b4936d8038161af9c5d903eb2f580dfc9a8b872e8ffb46bd83bd5c'),
 ('assets/OptimizationPanel-CVJ1Ms27.js',53417,'578e950f9e0edafc76732333699b015617d95c737923aa6f08d24c4cbd13194a'),
 ('assets/ResearchPanel-BnmofyoR.js',20465,'2a0aa643f884c79db5b2a024e95f26b1b4861c18438060993bf49a183794e342'),
 ('assets/TrainingPanel-AaluPAnv.js',42822,'35592542030c5a6e0835d1fa9a8b384e79a77018c8a0386bad0cdac4591b62e3'),
 ('assets/use-submission-identity-DF9ydVe6.js',565,'1bb23e2f6202c9f671e5355a067cf4754e1e7eaeb728d7a67d9e8d6a54569365'),
 ('third-party/hash-wasm.txt',2658,'39475db0c7dd43df486fd905cdf1fb0a2238892e8a475560763157682d515c04'),
)}
CASE='v4-event-timing.spec.js'
HASH=re.compile('[0-9a-f]{64}')
COMMIT=re.compile('[0-9a-f]{40}')
SWITCHES=('BIOLENS_CPU_PROFILE','BIOLENS_TIMELINE_TRACE','BIOLENS_COMMIT_TRACE','BIOLENS_LONG_FRAME_TRACE',
          'BIOLENS_COMPOSITOR_TRACE','BIOLENS_COMPOSITOR_EXPLICIT','BIOLENS_PHASE_TRACE','BIOLENS_PHASE_TIMELINE')
TOUCHED=(*SWITCHES,'TEMP','TMP','BIOLENS_DATA','BIOLENS_PYTHON','BIOLENS_ACK_MODE','BIOLENS_E2E_ACK_MODE',
         'BIOLENS_BENCHMARK_STRAND','BIOLENS_E2E_PRODUCTION','BIOLENS_E2E_PORT','PLAYWRIGHT_JSON_OUTPUT_FILE',
         'BIOLENS_NATIVE_GPU','BIOLENS_MIXED_DURATION_MS','BIOLENS_MIXED_CYCLES','BIOLENS_MIXED_PACE_MS')

def authorized(value,label):
    if type(value) is not str or not HASH.fullmatch(value): raise ValueError(label+' has no explicit root authority')
    return value

def relative(value):
    if type(value) is not str or not value or '\\' in value or ':' in value: raise ValueError('Literal portable relative path required')
    path=pathlib.PurePosixPath(value)
    if path.is_absolute() or '..' in path.parts or '.' in path.parts or str(path)!=value: raise ValueError('Canonical relative path required')
    return value

def validate_plan(plan,build_commit,case_count,file_count):
    keys={'schema','approvedFor','commit','baseline','captureName','buildInventorySha256','buildReceiptSha256','fullDiscoverySha256','fullCaseCount','fullFileCount','launcherSourceSha256','nativeFixtureBlob'}
    if type(plan) is not dict or set(plan)!=keys or plan['schema']!='biolens-native-phase-root-plan/1' or plan['approvedFor']!='one-native40-phase-timeline-diagnostic-not-acceptance': raise ValueError('Exact diagnostic-only plan schema required')
    if type(build_commit) is not str or not COMMIT.fullmatch(build_commit) or type(plan['commit']) is not str or not COMMIT.fullmatch(plan['commit']) or plan['baseline']!=build_commit: raise ValueError('Exact frozen commit and separately verified build baseline required')
    name=plan['captureName']
    if type(name) is not str or not re.fullmatch('v4-phasetimeline-[A-Za-z0-9_-]{1,80}-'+plan['commit'][:7]+'-v1',name): raise ValueError('Single fixed owned capture basename required')
    for key in ('buildInventorySha256','buildReceiptSha256','fullDiscoverySha256'): authorized(plan[key],key)
    if plan['nativeFixtureBlob'] not in (LEGACY_NATIVE_FIXTURE_BLOB,CURRENT_NATIVE_FIXTURE_BLOB): raise ValueError('Explicit reviewed native fixture blob required')
    if type(case_count) is not int or case_count<1 or type(file_count) is not int or file_count<1 or type(plan['fullCaseCount']) is not int or plan['fullCaseCount']!=case_count or type(plan['fullFileCount']) is not int or plan['fullFileCount']!=file_count: raise ValueError('Separately root-frozen complete manifest dimensions required')
    closure={'run-native-phase-frozen.py','native-phase-plan.py','native-phase-windows-job.py'}
    if type(plan['launcherSourceSha256']) is not dict or set(plan['launcherSourceSha256'])!=closure: raise ValueError('Exact launcher source pins required')
    for value in plan['launcherSourceSha256'].values(): authorized(value,'launcher source')
    return plan

def validate_inventory(value,baseline,receipt_sha):
    keys={'schema','buildSourceCommit','buildReceiptSha256','files'}
    if type(value) is not dict or set(value) not in (keys,keys|{'embeddedWasmAsset'}) or value['schema']!='biolens-full-dist-inventory/1' or value['buildSourceCommit']!=baseline or value['buildReceiptSha256']!=receipt_sha or type(value['files']) is not dict or not value['files']: raise ValueError('Root-reviewed full baseline dist inventory and build receipt required')
    for name,item in value['files'].items():
        relative(name)
        if type(item) is not dict or set(item)!={'sha256','bytes'} or type(item['bytes']) is not int or item['bytes']<0: raise ValueError('Literal whole-asset inventory required')
        authorized(item['sha256'],'asset')
    if 'index.html' not in value['files']: raise ValueError('Full HTML/worker/WASM asset closure required')
    if baseline==RECOVERY_EMBEDDED_BUILD and 'embeddedWasmAsset' not in value: raise ValueError('Exact recovery embedded WASM declaration required')
    if 'embeddedWasmAsset' in value:
        valid_legacy=baseline==EMBEDDED_BUILD and set(value['files'])==EMBEDDED_DIST_PATHS
        valid_recovery=baseline==RECOVERY_EMBEDDED_BUILD and value['files']==RECOVERY_DIST_FILES
        if not (valid_legacy or valid_recovery) or value['embeddedWasmAsset']!=EMBEDDED_WASM or value['files'].get(EMBEDDED_WASM['path'])!={k:EMBEDDED_WASM[k] for k in ('sha256','bytes')}: raise ValueError('Exact current17 root-pinned embedded WASM asset closure required')
    elif not any(n.startswith('assets/') and n.endswith('.wasm') for n in value['files']): raise ValueError('Full HTML/worker/WASM asset closure required')
    return value

def validate_measurement_change(changed,legacy_blob,current_blob,approved_blob):
    if approved_blob not in (LEGACY_NATIVE_FIXTURE_BLOB,CURRENT_NATIVE_FIXTURE_BLOB) or legacy_blob!=LEGACY_NATIVE_FIXTURE_BLOB or current_blob!=approved_blob: raise ValueError('Original native workload requires explicit exact fixture blob authority')
    if changed==[] and current_blob==LEGACY_NATIVE_FIXTURE_BLOB: return True
    if changed==[NATIVE_FIXTURE_PATH] and current_blob==CURRENT_NATIVE_FIXTURE_BLOB: return True
    raise ValueError('Original native workload/threshold/configuration/instrumentation changed beyond reviewed guest:false fixture')

def manifest(value):
    if type(value) is not dict or value.get('errors'): raise ValueError('Discovery contains errors')
    found=[]
    def walk(suite):
        for spec in suite.get('specs',[]):
            tests=spec.get('tests')
            if type(spec.get('id')) is not str or type(spec.get('file')) is not str or type(tests) is not list or len(tests)!=1 or tests[0].get('expectedStatus')!='passed': raise ValueError('Exactly one enabled project attempt per spec required')
            found.append((spec['id'],spec['file'],spec['title']))
        for child in suite.get('suites',[]): walk(child)
    walk(value)
    if len({n[0] for n in found})!=len(found): raise ValueError('Duplicate test IDs')
    return sorted(found)

def validate_manifests(full,selected,expected,plan):
    actual,chosen,original=manifest(full),manifest(selected),manifest(expected)
    if actual!=original or len(actual)!=plan['fullCaseCount'] or len({n[1] for n in actual})!=plan['fullFileCount']: raise ValueError('Frozen full census drift')
    target=[n for n in original if n[1]==CASE and n[2]==TITLE]
    if len(target)!=1 or chosen!=target: raise ValueError('Exact original native case required')
    return target[0][0]

def environment(original,capture,python,report):
    result=dict(original)
    for name in TOUCHED: result.pop(name,None)
    result.update(TEMP=str(capture/'temp'),TMP=str(capture/'temp'),BIOLENS_DATA=str(capture/'data'),
                  BIOLENS_PYTHON=str(python),BIOLENS_ACK_MODE='production-compact',BIOLENS_BENCHMARK_STRAND='forward',
                  BIOLENS_E2E_PRODUCTION='1',BIOLENS_E2E_PORT='3114',BIOLENS_NATIVE_GPU='1',
                  BIOLENS_PHASE_TRACE='1',BIOLENS_TIMELINE_TRACE='1',BIOLENS_PHASE_TIMELINE='1',
                  PLAYWRIGHT_JSON_OUTPUT_FILE=str(report))
    return result

def validate_observations(report):
    if report.get('scientific')!=0 or type(report.get('scientific')) is not int or any(report.get(k)!=[] for k in ('errors','unexpected','protocolFailures')): raise ValueError('Original workload/protocol errors')
    if report.get('acknowledgmentProtocol',{}).get('mode')!='production-compact' or report['acknowledgmentProtocol'].get('postEventWorkspaceGets')!=0: raise ValueError('Compact ACK without fallback GET required')
    if not re.search('Intel.*Iris.*D3D11',report.get('device',{}).get('gpu','')): raise ValueError('Actual IrisXeD3D11 evidence required')
    if report['device'].get('viewport')!=[1440,1000] or report['device'].get('dpr')!=1 or report.get('orientation')!={'name':'forward','strand':'+'}: raise ValueError('Original viewport/dpr/forward orientation required')
    if report.get('instrumented') is not True or report.get('cpuInstrumentation',{}).get('enabled') or report.get('commitInstrumentation',{}).get('enabled') or report.get('diagnosticCombination',{}).get('mode')!='phase-and-timeline': raise ValueError('Only approved combined phase/timeline instrumentation required')
    if any(report.get('scope',{}).get(key)!=value for key,value in {'bases':100000,'genes':400,'signals':2000,'profiles':5,'externalScientificSubmissions':0}.items()): raise ValueError('Original scientific fixture scope required')
    if not all(report.get(k,{}).get('delivered') is True for k in ('calibrationBefore','calibrationAfter')): raise ValueError('Both calibration probes required')
    expected=[f'{layout}-{kind}-{i}' for layout in ('Studio','Immersive') for kind in ('key','click') for i in range(10)]
    operations=report.get('operations')
    if type(operations) is not list or [o.get('id') for o in operations]!=expected: raise ValueError('Original forty-operation identity/order required')
    for row in operations:
        if row.get('status')!='observed' or row.get('visibleVerified') is not True or len(row.get('events',[]))!=1 or row['events'][0].get('trusted') is not True or len(row.get('entries',[]))!=1: raise ValueError('All forty trusted uncensored operations required')
        value=row.get('duration')
        if type(value) not in (int,float) or not math.isfinite(value) or value<0 or value!=row['entries'][0].get('duration'): raise ValueError('Original finite EventTiming duration required')
        if '-key-' in row['id']:
            edit=row.get('editTarget',{})
            if edit.get('strand')!='+' or type(edit.get('start')) is not int or edit['start']<0 or edit.get('end')!=edit['start']+1 or edit.get('sequence') not in ('A','C','G','T'): raise ValueError('Exact original forward canonical replacement required')
    return True
