"""Read-only identity/attempt/complete ZIP CRC audit of the original capture."""
import hashlib
import json
from pathlib import Path
import zipfile

ROOT = Path('D:/BioLens-Verification-Archive/captures/focused-ClRuUBLX-f8c2c30-v1')
PLAN_SHA = '2fdb1e89ead08a2454976ffcf6f2c0451b017c8f86b96e3d9765c4acd2d9d914'

def safe_file(path):
    path = path.absolute()
    assert path.is_relative_to(ROOT), str(path)
    for parent in [path, *path.parents]:
        assert not parent.is_symlink() and not parent.is_junction(), str(parent)
    assert path.is_file(), str(path)
    return path

def digest(path):
    with safe_file(path).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()

def load(name):
    return json.loads(safe_file(ROOT / name).read_text(encoding='utf-8-sig'))

def specs(suite):
    yield from suite.get('specs', [])
    for child in suite.get('suites', []):
        yield from specs(child)

assert digest(ROOT / 'plan.json') == PLAN_SHA
plan, report = load('plan.json'), load('report.json')
expected = {item['id'] for item in plan['selected']}
actual = list(specs(report))
assert len(expected) == len(actual) == 16
assert len({item['id'] for item in actual}) == 16
assert {item['id'] for item in actual} == expected
assert report['errors'] == []
traces = []
for spec in actual:
    assert len(spec['tests']) == 1
    case = spec['tests'][0]
    assert case['expectedStatus'] == 'passed' and case['status'] == 'expected'
    assert len(case['results']) == 1
    attempt = case['results'][0]
    assert attempt['retry'] == 0 and attempt['status'] == 'passed'
    assert not attempt.get('errors') and not attempt.get('error')
    attachments = [a for a in attempt['attachments'] if a['name'] == 'trace']
    assert len(attachments) == 1
    traces.append(safe_file(Path(attachments[0]['path'])))
assert len(set(traces)) == 16
assert set(ROOT.joinpath('part1').rglob('trace.zip')) == set(traces)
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
print(json.dumps({'identityAndAttempts': 'PASS', 'allTraceCRCs': 'PASS', 'cases': 16,
                  'entries': total_entries, 'expandedBytes': total_expanded,
                  'reportSha256': digest(ROOT / 'report.json'), 'stats': report['stats'],
                  'traces': receipts, 'cleanupCertified': False}, indent=2))
