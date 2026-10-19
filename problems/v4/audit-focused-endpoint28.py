"""Read-only audit; original failed cases are retained and all traces CRC-checked."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import zipfile

if not __debug__:
    raise RuntimeError('Optimized Python cannot execute this assertion-based audit')

ROOT = Path('D:/BioLens-Verification-Archive/captures/focused-CqJF3H5E-bc91401-v1')
parser = argparse.ArgumentParser()
parser.add_argument('--plan-sha', required=True)
args = parser.parse_args()
assert re.fullmatch('[0-9a-f]{64}', args.plan_sha)

def safe_file(path):
    path = Path(os.path.abspath(path))
    assert path.is_relative_to(ROOT), str(path)
    for parent in [path, *path.parents]:
        assert not parent.is_symlink() and not parent.is_junction(), str(parent)
        assert not getattr(parent.lstat(), 'st_file_attributes', 0) & 0x400, str(parent)
    assert path.is_file(), str(path)
    return path

def digest(path):
    with safe_file(path).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()

def load(name):
    path = safe_file(ROOT / name)
    assert path.stat().st_size <= 64 * 1024**2
    return json.loads(path.read_text(encoding='utf-8-sig'))

def specs(suite):
    yield from suite.get('specs', [])
    for child in suite.get('suites', []):
        yield from specs(child)

def trace_files():
    pending, found, visited = [ROOT / 'part1'], set(), 0
    while pending:
        directory = pending.pop()
        for parent in [directory, *directory.parents]:
            assert not getattr(parent.lstat(), 'st_file_attributes', 0) & 0x400, str(parent)
            assert not parent.is_symlink() and not parent.is_junction(), str(parent)
        for item in directory.iterdir():
            visited += 1
            assert visited <= 100000, 'Trace enumeration cap exceeded'
            assert not getattr(item.lstat(), 'st_file_attributes', 0) & 0x400, str(item)
            assert not item.is_symlink() and not item.is_junction(), str(item)
            if item.is_dir():
                pending.append(item)
            elif item.name == 'trace.zip':
                found.add(safe_file(item))
    return found

assert digest(ROOT / 'plan.json') == args.plan_sha
plan, report = load('plan.json'), load('report.json')
assert plan['selectionProfile'] == 'endpoint28-v1'
assert plan['fullCases'] == 544 and plan['fullFiles'] == 130
assert plan['runtimeCommit'] == 'bc914012299fa5a5ab45937fbf23df5ef8e56070'
expected = {item['id'] for item in plan['selected']}
actual = list(specs(report))
assert len(expected) == len(actual) == 28
assert len({item['id'] for item in actual}) == 28
assert {item['id'] for item in actual} == expected
for scope, base in [(plan['sources'], 'snapshot'), (plan['dist'], 'snapshot/dist')]:
    for name, pin in scope.items():
        path = safe_file(ROOT / base / name)
        assert path.stat().st_size == pin['bytes']
        assert digest(path).lower() == pin['sha256'].lower(), name
for key, name in [('full', 'full-discovery.json'), ('selected', 'selected-discovery.json')]:
    assert digest(ROOT / name).lower() == plan['manifests'][key].lower()
traces, failures = [], []
for spec in actual:
    assert len(spec['tests']) == 1
    case = spec['tests'][0]
    assert case['expectedStatus'] == 'passed'
    assert len(case['results']) == 1
    attempt = case['results'][0]
    assert attempt['retry'] == 0
    if case['status'] != 'expected' or attempt['status'] != 'passed' or attempt.get('errors') or attempt.get('error'):
        failures.append({'id': spec['id'], 'file': spec['file'], 'title': spec['title'],
                         'status': attempt['status'], 'error': attempt.get('error'), 'errors': attempt.get('errors', [])})
    attachments = [a for a in attempt['attachments'] if a['name'] == 'trace']
    assert len(attachments) == 1
    traces.append(safe_file(Path(attachments[0]['path'])))
assert len(set(traces)) == 28
assert trace_files() == set(traces)
total_entries = total_expanded = 0
receipts = []
for trace in traces:
    with zipfile.ZipFile(trace) as archive:
        entries = archive.infolist()
        total_entries += len(entries)
        total_expanded += sum(entry.file_size for entry in entries)
        assert total_expanded <= 2 * 1024**3, 'Prospective decompression cap exceeded'
        assert archive.testzip() is None, str(trace)
    receipts.append({'path': str(trace.relative_to(ROOT)), 'bytes': trace.stat().st_size, 'sha256': digest(trace)})
cleanup_recorded = False
launcher_passed = False
if (ROOT / 'owned-process-observations.json').exists():
    cleanup = load('owned-process-observations.json')
    cleanup_recorded = cleanup.get('phase') == 'browser' and cleanup['remainingPortListeners'] == 0 and cleanup['samples'] > 0
    launcher_passed = cleanup.get('launcherExitCode') == 0
cleanup_recorded = cleanup_recorded and not (ROOT / 'browser-cleanup-error.json').exists()
passed = not failures and not report['errors']
print(json.dumps({'sourceAndAssetPins': 'PASS', 'identityAndAttempts': 'PASS',
                  'allTraceCRCs': 'PASS', 'cases': 28, 'functionalPassed': passed,
                  'failures': failures, 'reportErrors': report['errors'], 'stats': report['stats'],
                  'entries': total_entries, 'expandedBytes': total_expanded,
                  'reportSha256': digest(ROOT / 'report.json'), 'traces': receipts,
                  'cleanupRecorded': cleanup_recorded,
                  'launcherPassed': launcher_passed,
                  'preparationFailureRetained': (ROOT / 'cleanup-error.json').exists(),
                  'cleanupLimit': 'Periodic ancestry sampling cannot prove absence of every short-lived orphan.'}, indent=2))
raise SystemExit(0 if passed and cleanup_recorded and launcher_passed else 1)
