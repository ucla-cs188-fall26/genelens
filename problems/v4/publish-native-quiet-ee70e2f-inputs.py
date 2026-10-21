"""Fixed ee70e2f metadata publication only. Never launches verification or grants GO."""
import importlib.util
import json
import pathlib
import types

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('ee70_metadata_publisher', HERE / 'publish-quiet-native-inputs.py')
publisher = importlib.util.module_from_spec(spec)
spec.loader.exec_module(publisher)
runner, base = publisher.runner, publisher.base
COMMIT = 'ee70e2fb515dbb28bd35b59d3b6a6f419cc36cf0'
ROOT = HERE.parents[1]
REPOSITORY = ROOT / 'problems/v4/disclosure-browser'
ARCHIVE = pathlib.Path('D:/BioLens-Verification-Archive')
FOCUSED = ARCHIVE / 'captures/disclosure73-ee70e2f-v1'
BUILD = ARCHIVE / 'audits/disclosure-browser-build-f063815c895c4d9e94ed342816fd9932/build.log'
BUILD_SHA = '0cce30fc6531e7b57c9c5a0568f9dd9eb2e97d28b474e5ccd14b6d7cf3638f7e'
DISCOVERY_SHA = 'd1d407c8f175109be60d9568d0de6ffb24c05bacc311a73e1b55f045c7c82236'
FOCUSED_SHA = 'b1c0dd04671db0789951f1c4391090cad05618d1bf042a485ef8617bea213b8d'
OUTPUT = ARCHIVE / 'native-quiet-ee70e2f-authority-inputs-v1'
CAPTURE = ARCHIVE / 'captures/v4-quiet-native-ee70e2f-v1'


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('Duplicate JSON object key')
        result[key] = value
    return result


def read_json(raw):
    return json.loads(raw.decode('utf-8-sig'), object_pairs_hook=unique_object,
                      parse_constant=lambda value: (_ for _ in ()).throw(ValueError('Nonfinite JSON')))


def validate_launcher_pair(current, candidate, expected_blob, current_blob, candidate_blob):
    """Permit only Git-filter-equivalent, uniform UTF-8 LF/CRLF representations."""
    if current_blob != expected_blob or candidate_blob != expected_blob:
        raise ValueError('Launcher immutable blob mismatch')

    def normalized(raw):
        text = raw.decode('utf-8', errors='strict')
        if text.startswith('\ufeff') or '\r' in text.replace('\r\n', ''):
            raise ValueError('Launcher BOM or lone CR')
        if '\r\n' in text and '\n' in text.replace('\r\n', ''):
            raise ValueError('Mixed launcher line endings')
        return text.replace('\r\n', '\n')

    if normalized(current) != normalized(candidate):
        raise ValueError('Launcher content differs beyond uniform line endings')


def verify_inputs():
    for path in (OUTPUT, CAPTURE):
        base.safe(path)
        if path.exists():
            raise ValueError('One-shot output/capture already exists')
    if base.git('rev-parse', 'HEAD') != COMMIT:
        raise ValueError('Exact frozen candidate required')
    base.verify_source(COMMIT, COMMIT, native_fixture_blob=runner.policy.CURRENT_NATIVE_FIXTURE_BLOB)
    if base.git('status', '--porcelain', '--untracked-files=all'):
        raise ValueError('Frozen checkout must be clean')
    if base.git('rev-parse', COMMIT + ':problems/v4/check-event-timing-budget.mjs') != runner.GOLDEN_GATE_BLOB:
        raise ValueError('Original strict gate changed')
    focused_raw = publisher.checked_raw(FOCUSED / 'plan.json', FOCUSED_SHA)
    focused = read_json(focused_raw)
    if (focused.get('runtimeCommit') != COMMIT or focused.get('selectionProfile') != 'af-intent73-v1'
            or focused.get('fullCases') != 699 or focused.get('fullFiles') != 175
            or focused.get('manifests', {}).get('full', '').lower() != DISCOVERY_SHA):
        raise ValueError('Reviewed focused build/discovery identity changed')
    build_raw = publisher.checked_raw(BUILD, BUILD_SHA)
    publisher.validate_build_log(build_raw)
    discovery_raw = publisher.checked_raw(FOCUSED / 'full-discovery.json', DISCOVERY_SHA)
    read_json(discovery_raw)  # Reject duplicate metadata before the unchanged manifest validator.
    publisher.validate_discovery(discovery_raw)
    inventory = publisher.inventory_for(REPOSITORY / 'dist', BUILD_SHA)
    pinned = focused.get('dist')
    if type(pinned) is not dict or set(pinned) != set(inventory['files']):
        raise ValueError('Complete focused dist closure changed')
    for name, item in inventory['files'].items():
        expected = pinned[name]
        if (type(expected) is not dict or set(expected) != {'bytes', 'sha256'}
                or type(expected['bytes']) is not int or expected['bytes'] != item['bytes']
                or type(expected['sha256']) is not str or expected['sha256'].lower() != item['sha256']):
            raise ValueError('Focused asset bytes/hash changed: ' + name)
    closure = {}
    for name in runner.CLOSURE:
        current = base.raw(HERE / name, publisher.MAX_BYTES)
        candidate = base.raw(REPOSITORY / 'problems/v4' / name, publisher.MAX_BYTES)
        # Git's --path filter verifies the archived blob without normalizing raw launcher pins.
        expected = base.git('rev-parse', COMMIT + ':problems/v4/' + name)
        actual = base.git('hash-object', '--path=problems/v4/' + name,
                          str(REPOSITORY / 'problems/v4' / name))
        current_blob = base.git('hash-object', '--path=problems/v4/' + name, str(HERE / name))
        validate_launcher_pair(current, candidate, expected, current_blob, actual)
        closure[name] = publisher.digest(current)
    return inventory, closure


def main():
    args = types.SimpleNamespace(expected_commit=COMMIT, expected_full_cases=699,
                                 expected_full_files=175, cpu_diagnostic=False)
    runner.configure_expectations(args)
    base.configure_runtime(REPOSITORY, ROOT / '.venv/Scripts/python.exe', ROOT / 'node_modules')
    inventory, closure = verify_inputs()
    contract = runner.mode_contract()
    plan = {'schema': contract['schema'], 'approvedFor': contract['approvedFor'],
            'commit': COMMIT, 'baseline': COMMIT, 'captureName': CAPTURE.name,
            'buildInventorySha256': publisher.digest(publisher.encoded(inventory)),
            'buildReceiptSha256': BUILD_SHA, 'fullDiscoverySha256': DISCOVERY_SHA,
            'fullCaseCount': 699, 'fullFileCount': 175,
            'launcherSourceSha256': closure, 'nativeFixtureBlob': runner.policy.CURRENT_NATIVE_FIXTURE_BLOB}
    runner.validate_plan(plan)
    if verify_inputs() != (inventory, closure):
        raise ValueError('Admitted metadata changed before publication')
    OUTPUT.mkdir()  # Exclusive; retain any partial publication, never reuse it.
    inventory_sha = base.publish(OUTPUT / 'inventory.json', inventory)
    if inventory_sha != plan['buildInventorySha256']:
        raise ValueError('Published inventory serialization mismatch')
    plan_sha = base.publish(OUTPUT / 'plan.json', plan)
    print(json.dumps({'metadataOnly': True, 'browserLaunched': False,
                      'executionAuthorized': False, 'buildLogIsNotExitApproval': True,
                      'planPath': str(OUTPUT / 'plan.json'), 'planSha256': plan_sha,
                      'inventoryPath': str(OUTPUT / 'inventory.json'),
                      'inventorySha256': inventory_sha}, indent=2))


if __name__ == '__main__':
    main()
