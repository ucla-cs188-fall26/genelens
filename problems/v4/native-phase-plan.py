"""Pure prospective launcher policy. No process or filesystem work on import."""
import hashlib
import math
import pathlib
import re

LEGACY_BASELINE='fb65e12dc33d564d861892fcb1cc962893f38843'
TITLE='AUT42 trusted discrete interactions: Event Timing rendering-update observations'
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
    keys={'schema','approvedFor','commit','baseline','captureName','buildInventorySha256','buildReceiptSha256','fullDiscoverySha256','fullCaseCount','fullFileCount','launcherSourceSha256'}
    if type(plan) is not dict or set(plan)!=keys or plan['schema']!='biolens-native-phase-root-plan/1' or plan['approvedFor']!='one-native40-phase-timeline-diagnostic-not-acceptance': raise ValueError('Exact diagnostic-only plan schema required')
    if type(build_commit) is not str or not COMMIT.fullmatch(build_commit) or type(plan['commit']) is not str or not COMMIT.fullmatch(plan['commit']) or plan['baseline']!=build_commit: raise ValueError('Exact frozen commit and separately verified build baseline required')
    name=plan['captureName']
    if type(name) is not str or not re.fullmatch('v4-phasetimeline-[A-Za-z0-9_-]{1,80}-'+plan['commit'][:7]+'-v1',name): raise ValueError('Single fixed owned capture basename required')
    for key in ('buildInventorySha256','buildReceiptSha256','fullDiscoverySha256'): authorized(plan[key],key)
    if type(case_count) is not int or case_count<1 or type(file_count) is not int or file_count<1 or type(plan['fullCaseCount']) is not int or plan['fullCaseCount']!=case_count or type(plan['fullFileCount']) is not int or plan['fullFileCount']!=file_count: raise ValueError('Separately root-frozen complete manifest dimensions required')
    closure={'run-native-phase-frozen.py','native-phase-plan.py','native-phase-windows-job.py'}
    if type(plan['launcherSourceSha256']) is not dict or set(plan['launcherSourceSha256'])!=closure: raise ValueError('Exact launcher source pins required')
    for value in plan['launcherSourceSha256'].values(): authorized(value,'launcher source')
    return plan

def validate_inventory(value,baseline,receipt_sha):
    if type(value) is not dict or set(value)!={'schema','buildSourceCommit','buildReceiptSha256','files'} or value['schema']!='biolens-full-dist-inventory/1' or value['buildSourceCommit']!=baseline or value['buildReceiptSha256']!=receipt_sha or type(value['files']) is not dict or not value['files']: raise ValueError('Root-reviewed full baseline dist inventory and build receipt required')
    for name,item in value['files'].items():
        relative(name)
        if type(item) is not dict or set(item)!={'sha256','bytes'} or type(item['bytes']) is not int or item['bytes']<0: raise ValueError('Literal whole-asset inventory required')
        authorized(item['sha256'],'asset')
    if 'index.html' not in value['files'] or not any(n.startswith('assets/') and n.endswith('.wasm') for n in value['files']): raise ValueError('Full HTML/worker/WASM asset closure required')
    return value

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
