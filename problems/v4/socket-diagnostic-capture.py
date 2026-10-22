"""Separately typed socket diagnostic. No command launches by default."""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import shutil
import socket
import sys

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), HERE / (name + '.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


base = load('audit-focused-ui34')
contract = load('socket-diagnostic-contract')
TOOLS = (
    'audit-focused-ui34.py', 'socket-diagnostic-contract.py',
    'socket-diagnostic-capture.py', 'socket-diagnostic-driver.js',
    'socket-diagnostic-driver-flow.js', 'socket-diagnostic-owned-child.js',
    'socket-diagnostic-playwright.config.js', 'native-phase-windows-job.py',
    'private-socket-server-bootstrap.js', 'private-socket-stop-protocol.js',
    'private-socket-fixture-retention.js',
)


def publish(path,value):
    with path.open('x', encoding='utf-8', newline='\n') as stream:
        json.dump(value, stream, sort_keys=True, indent=2)
        stream.write('\n')


def read_pinned_stream(owner,path,pin,cap):
    path = owner.safe(path)
    before = path.stat()
    contract.require(
        type(pin['retainedBytes']) is int and 0 <= pin['retainedBytes'] == before.st_size <= cap,
        'Retained stream byte cap changed',
    )
    with path.open('rb') as stream:
        raw = stream.read(cap + 1)
    owner.consume(len(raw))
    after = path.stat()
    contract.require(
        len(raw) == before.st_size == after.st_size and
        (before.st_mtime_ns, before.st_dev, before.st_ino) ==
        (after.st_mtime_ns, after.st_dev, after.st_ino),
        'Stream changed during admission read',
    )
    contract.require(contract.sha(raw) == pin['retainedSha256'], 'Exact admitted buffer hash mismatch')
    return raw


def root_for(name):
    return base.CAPTURE_BASE / base.capture_name(name)


def read_base(name,pin):
    owner = base.Audit(root_for(name))
    require = contract.require
    require(owner.digest(owner.root / 'plan.json') == pin, 'Exact ordinary base plan required')
    plan = owner.load('plan.json')
    preflight, code = base.audit_capture(
        name, plan['runtimeCommit'], pin, 'af3-atlas-detail6-v1', preflight_only=True,
    )
    require(code == 0 and preflight['preflightOnly'] is True, 'Base preflight failed')
    receipt = owner.load('preparation-process-observations.json')
    require(
        receipt.get('phase') == 'preparation' and
        type(receipt.get('launcherExitCode')) is int and receipt['launcherExitCode'] == 0 and
        receipt.get('remainingOwned') == [] and
        type(receipt.get('remainingPortListeners')) is int and receipt['remainingPortListeners'] == 0 and
        receipt.get('executionFailed') is False and receipt.get('reportingFailureCount') == 0,
        'Base preparation cleanup unproven',
    )
    return owner, plan


def tools():
    owner = base.Audit(REPO)
    return {
        'problems/v4/' + name: {
            'bytes': (HERE / name).stat().st_size, 'sha256': owner.digest(HERE / name),
        } for name in TOOLS
    }


def prepare(args):
    owner,original=read_base(args.base_capture,args.base_sha)
    target = root_for(args.capture_name)
    contract.require(not target.exists(), 'Fresh typed capture only')
    capacity=None
    if args.capacity_file:
        capacity=contract.exact_json(Path(args.capacity_file).read_bytes().decode('utf-8-sig'))
        contract.capacity_admitted(capacity,shutil.disk_usage(base.CAPTURE_BASE).free)
        contract.require(Path(capacity['approvedArchive']).resolve()==base.CAPTURE_BASE.resolve(),'Different archive authority needs separate root review')
    node = Path(args.node).resolve(strict=True)
    contract.require(node.is_file() and node.name.lower() in ('node.exe', 'node'), 'Explicit actual Node required')
    node_owner = base.Audit(node.parent)
    plan = {
        'schema': contract.SCHEMA, 'baseCapture': args.base_capture,
        'basePlanSha256': args.base_sha,
        'basePreparationSha256': owner.digest(owner.root / 'preparation-process-observations.json'),
        'runtimeCommit': original['runtimeCommit'], 'captureName': args.capture_name,
        'diagnosticOnly': True, 'strictAcceptance': False, 'acceptance': False,
        'serverSocketDiagnostic': 'ON', 'originalDiagnostics': 'all8OFF',
        'attempts': 1, 'retries': 0, 'fullCases': 725, 'fullFiles': 187,
        'caseCounts': contract.COUNTS, 'selected': original['selected'],
        'toolPins': tools(), 'capacity': capacity,
        'node': {'path': str(node), 'bytes': node.stat().st_size, 'sha256': node_owner.digest(node)},
    }
    contract.validate_plan(plan,original,args.base_sha)
    # Base snapshot remains unchanged. Bootstrap is actual pinned snapshot source.
    for name in ('private-socket-server-bootstrap.js','private-socket-stop-protocol.js'):
        key='problems/v4/'+name;contract.require(key in original['sources'] and original['sources'][key]['sha256'].lower()==plan['toolPins'][key]['sha256'],'Base snapshot lacks exact reviewed bootstrap')
    target.mkdir()
    publish(target / 'diagnostic-plan.json', plan)
    return {'preparedOnly':True,'diagnosticOnly':True,'acceptance':False,'planSha256':base.Audit(target).digest(target/'diagnostic-plan.json'),'capacityHold':capacity is None}
def verified(name,pin):
    owner = base.Audit(root_for(name))
    contract.require(owner.digest(owner.root / 'diagnostic-plan.json') == pin, 'Typed reviewed exact plan SHA required')
    plan = owner.load('diagnostic-plan.json')
    original_owner, original = read_base(plan['baseCapture'], plan['basePlanSha256'])
    contract.validate_plan(plan, original, plan['basePlanSha256'])
    contract.require(plan['captureName'] == name, 'Typed capture identity changed')
    contract.require(original_owner.digest(original_owner.root/'preparation-process-observations.json')==plan['basePreparationSha256'],'Base preparation receipt changed')
    contract.require(plan['toolPins']==tools(),'Typed tool source changed')
    return owner,plan,original_owner,original
def port_clear():
    with socket.socket() as probe:
        contract.require(probe.connect_ex(('127.0.0.1', 3114)) != 0, 'Isolated port occupied')
def driver_request(owner,plan,original_owner,original):
    snapshot = original_owner.root / 'snapshot'
    cli = snapshot / 'node_modules/@playwright/test/cli.js'
    pins=[{'path':str(REPO/key),'sha256':value['sha256']}for key,value in plan['toolPins'].items()]
    return {'schema':'biolens-socket-driver-request/1','diagnosticOnly':True,'acceptance':False,'port':3114,'output':str(owner.root),'snapshot':str(snapshot),'bootstrap':str(snapshot/'problems/v4/private-socket-server-bootstrap.js'),'playwrightCLI':str(cli),'config':str(HERE/'socket-diagnostic-playwright.config.js'),'caseFiles':original['caseFiles'],'pins':pins}
def go(args):
    owner,plan,original_owner,original=verified(args.capture_name,args.plan_sha)
    contract.require(os.environ.get('BIOLENS_SERVER_SOCKET_DIAGNOSTIC')is None,'Do not inherit diagnostic flag')
    contract.capacity_admitted(plan['capacity'],shutil.disk_usage(owner.root).free)
    port_clear()
    contract.require(not owner.exists('attempt-started.json'),'One original typed attempt only')
    node = Path(plan['node']['path']).resolve(strict=True)
    contract.require(
        str(node) == plan['node']['path'] and
        base.Audit(node.parent).digest(node, plan['node']['bytes']) == plan['node']['sha256'],
        'Pinned Node changed',
    )
    snapshot = original_owner.root / 'snapshot'
    cli = snapshot / 'node_modules/@playwright/test/cli.js'
    contract.require(cli.is_file(), 'Actual snapshot Playwright CLI absent')
    request=driver_request(owner,plan,original_owner,original)
    publish(owner.root / 'driver-request.json', request)
    request_sha = owner.digest(owner.root / 'driver-request.json')
    publish(owner.root / 'attempt-started.json', {
        'schema': 'biolens-socket-attempt/1', 'planSha256': args.plan_sha,
        'requestSha256': request_sha, 'diagnosticOnly': True, 'acceptance': False,
    })
    env=dict(os.environ)
    for key in list(env):
        if key.startswith(('BIOLENS_', 'VITE_')):
            env.pop(key)
    # Entire driver/server/browser tree is assigned before resume, no fallback.
    try:
        job = load('native-phase-windows-job').run_owned(
            [node, HERE / 'socket-diagnostic-driver.js', owner.root / 'driver-request.json', request_sha],
            snapshot, env, owner.root / 'supervisor-stdout.log', 780,
        )
    except Exception:
        publish(owner.root / 'supervisor-error.json', {
            'diagnosticOnly': True, 'acceptance': False, 'uncertain': True,
        })
        raise
    finally:
        try:
            port_clear()
            publish(owner.root / 'port-cleanup.json', {'port': 3114, 'remainingListeners': 0})
        except Exception:
            publish(owner.root / 'port-cleanup-error.json', {'port': 3114, 'uncertain': True})
    publish(owner.root/'job-receipt.json',job)
    return {'diagnosticOnly':True,'acceptance':False,'job':job}
def audit(args):
    owner,plan,original_owner,original=verified(args.capture_name,args.plan_sha)
    selected = base.identities(plan['selected'], 6)
    report, failures, traces = base.audit_report_attempts(owner, selected, 6)
    driver = owner.load('driver-receipt.json')
    job = owner.load('job-receipt.json')
    cleanup = owner.load('port-cleanup.json')
    request = owner.load('driver-request.json')
    request_sha = owner.digest(owner.root / 'driver-request.json')
    attempt = owner.load('attempt-started.json')
    contract.require(request==driver_request(owner,plan,original_owner,original),'Driver request paths/source authority changed')
    contract.require(attempt=={'schema':'biolens-socket-attempt/1','planSha256':args.plan_sha,'requestSha256':request_sha,'diagnosticOnly':True,'acceptance':False}and driver.get('requestSha256')==request_sha,'Attempt/request/driver identity mismatch')
    contract.validate_execution_receipts(attempt,driver,job,cleanup,request_sha,args.plan_sha)
    contract.require(driver.get('schema')=='biolens-socket-driver/1' and driver.get('diagnosticOnly')is True and driver.get('acceptance')is False and driver.get('healthRead')is True,'Driver identity changed')
    control = driver.get('privateControl')
    contract.require(
        type(control) is dict and set(control) == {'installedPid', 'stoppingAcknowledged', 'ipcRecords'} and
        type(control['installedPid']) is int and control['installedPid'] > 0 and
        control['stoppingAcknowledged'] is True and
        type(control['ipcRecords']) is int and control['ipcRecords'] == 2,
        'Private control evidence incomplete',
    )
    server = driver['server']
    contract.require(
        server['admitted'] is True and server['failed'] is False and
        server['partial'] is False and server['pipeEOF'] is True and
        server['cleanupFailed'] is False, 'Server retained evidence incomplete',
    )
    streams={}
    for label,cap in [('stdout',65536),('stderr',2097152)]:
        pin = server[label]
        contract.require(
            pin['redacted'] is False and pin['observedPrefixSha256'] == pin['retainedSha256'] and
            pin['observedPrefixBytes'] == pin['retainedBytes'], 'Server stream transformation/identity changed',
        )
        streams[label] = read_pinned_stream(owner, owner.root / ('server-' + label + '.log'), pin, cap)
    raw=streams['stderr']
    socket_evidence=contract.admit_socket_stream(raw,server['exit'],server['pipeEOF'])
    contract.require(type(job.get('exitCode'))is int and type(job.get('ownedJobActiveProcessesAfterCleanup'))is int and job['ownedJobActiveProcessesAfterCleanup']==0 and job.get('timedOut')is False and job.get('supervisedDeadlineSeconds')==780 and job.get('ownedCleanupDeadlineSeconds')==5,'Owned Job cleanup incomplete')
    contract.require(cleanup=={'port':3114,'remainingListeners':0} and not owner.exists('port-cleanup-error.json')and not owner.exists('supervisor-error.json'),'Port/Job uncertainty retained')
    functional = not failures and not report['errors']
    driver_browser = driver['browser']
    contract.require(
        type(driver_browser['exitCode']) is int and driver_browser['signal'] is None and
        driver_browser.get('pipeEOF') is True, 'Browser actual exit/EOF unproven',
    )
    for label in ('stdout','stderr'):
        pin = driver_browser[label]
        contract.require(
            type(pin['bytes']) is int and 0 <= pin['bytes'] <= 4194304 and
            owner.digest(owner.root / ('browser-' + label + '.log'), pin['bytes']) == pin['sha256'],
            'Browser retained stream hash mismatch',
        )
    return {'diagnosticOnly':True,'strictAcceptance':False,'acceptance':False,'integrity':'PASS','functionalPassed':functional,'failures':failures,'reportErrors':report['errors'],'browserExitCode':driver_browser['exitCode'],'jobExitCode':job['exitCode'],'socket':socket_evidence,'traces':traces,'cleanupVerified':True,'limitation':'One instrumented six-case attempt; not reset cause, performance, full725 or provider/scientific certification.'}
def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='mode', required=True)
    first = sub.add_parser('prepare')
    first.add_argument('--base-capture', required=True)
    first.add_argument('--base-sha', required=True)
    first.add_argument('--capture-name', required=True)
    first.add_argument('--capacity-file')
    first.add_argument('--node', required=True)
    second = sub.add_parser('go')
    second.add_argument('--capture-name', required=True)
    second.add_argument('--plan-sha', required=True)
    third = sub.add_parser('audit')
    third.add_argument('--capture-name', required=True)
    third.add_argument('--plan-sha', required=True)
    args = parser.parse_args()
    result = {'prepare': prepare, 'go': go, 'audit': audit}[args.mode](args)
    print(json.dumps(result, indent=2))
    if args.mode == 'go':
        return 0 if result['job']['exitCode'] == 0 and result['job']['timedOut'] is False else 1
    if args.mode == 'audit':
        return 0 if result['functionalPassed'] and result['browserExitCode'] == 0 and result['jobExitCode'] == 0 else 1
    return 0
if __name__ == '__main__':
    sys.exit(main())
