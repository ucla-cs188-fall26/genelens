"""Publish two pinned metadata files, never execution authority or a build receipt."""
import argparse
import hashlib
import importlib.util
import json
import pathlib
import re

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('quiet_metadata_runner', HERE / 'run-quiet-native-frozen.py')
runner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runner)
base, policy = runner.base, runner.policy
MAX_BYTES = 8 * 1024 * 1024


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def encoded(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False).encode('utf-8')


def checked_raw(path, expected):
    policy.authorized(expected, 'Explicit existing metadata')
    raw = base.raw(path, MAX_BYTES)
    if digest(raw) != expected:
        raise ValueError('Existing metadata raw SHA256 mismatch')
    return raw


def validate_build_log(raw):
    # This checks retained output content, NOT process exit or root approval.
    text = raw.decode('utf-16' if raw.startswith((b'\xff\xfe', b'\xfe\xff')) else 'utf-8-sig')
    text = re.sub(r'\x1b\[[0-9;]*m', '', text)
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    if not lines or not re.fullmatch(r'(?:✓\s*)?built in (?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:ms|s)', lines[-1]):
        raise ValueError('Existing build log must end in a numeric Vite success marker')
    if re.search(r'(?im)(?:^|\s)(?:npm (?:ERR!|error)|error during build|build failed|error:)', text):
        raise ValueError('Existing build log contains failure output')


def inventory_for(directory, receipt):
    base.safe(directory)
    files = {}
    total = 0
    for index, path in enumerate(directory.rglob('*')):
        if index >= 64:
            raise ValueError('Dist traversal exceeds bounded complete17 closure')
        base.safe(path)
        if path.is_dir():
            continue
        if not path.is_file():
            raise ValueError('Dist must contain regular files only')
        name = path.relative_to(directory).as_posix()
        policy.relative(name)
        raw = base.raw(path, MAX_BYTES)
        total += len(raw)
        if total > 64 * 1024 * 1024:
            raise ValueError('Dist exceeds bounded total bytes')
        files[name] = {'bytes': len(raw), 'sha256': digest(raw)}
    roles = {'html': 'index.html', 'embeddedWasm': policy.EMBEDDED_WASM['path']}
    for role, prefix, suffix in (
        ('mainScript', 'assets/index-', '.js'), ('sceneScript', 'assets/GenomeScene-', '.js'),
        ('importWorker', 'assets/import-worker-', '.js'),
        ('automaticWorker', 'assets/automatic-analysis.worker-', '.js'),
        ('stylesheet', 'assets/index-', '.css')):
        matches = [name for name in files if name.startswith(prefix) and name.endswith(suffix)]
        if len(matches) != 1:
            raise ValueError('Required asset role must have exactly one actual filename')
        roles[role] = matches[0]
    value = {'schema': 'biolens-full-dist-inventory/1', 'buildSourceCommit': runner.COMMIT,
             'buildReceiptSha256': receipt, 'files': files,
             'embeddedWasmAsset': dict(policy.EMBEDDED_WASM), 'assetRoles': roles}
    runner.validate_inventory(value, receipt)
    if files['third-party/hash-wasm.txt'] != policy.RECOVERY_DIST_FILES['third-party/hash-wasm.txt']:
        raise ValueError('Original WASM license bytes/hash changed')
    runner.verify_asset_roles(directory, value)
    return value


def validate_discovery(raw):
    rows = policy.manifest(json.loads(raw.decode('utf-8-sig')))
    if len(rows) != runner.FULL_CASES or len({row[1] for row in rows}) != runner.FULL_FILES:
        raise ValueError('Existing full discovery dimensions mismatch')
    for identity, file, title in rows:
        policy.relative(file)
        if not identity or not title:
            raise ValueError('Full discovery identities must be nonempty')
    if sum(file == policy.CASE and title == policy.TITLE for _, file, title in rows) != 1:
        raise ValueError('Exactly one original native40 discovery identity required')
    return rows


def publish_inputs(args):
    runner.configure_expectations(args)
    base.configure_runtime(args.repository_path, args.python_executable, args.dependency_root)
    destination = pathlib.Path(args.output)
    base.safe(destination)
    if not destination.is_absolute():
        raise ValueError('Explicit absolute fresh archive destination required')
    archive = base.ARCHIVE.resolve(strict=True)
    parent = destination.parent.resolve(strict=True)
    if archive not in (parent, *parent.parents) or destination.exists():
        raise ValueError('Fresh descendant of verification archive required')
    receipt, discovery = pathlib.Path(args.build_receipt), pathlib.Path(args.full_discovery)
    if not receipt.is_absolute() or not discovery.is_absolute():
        raise ValueError('Explicit absolute existing metadata paths required')

    def source_check():
        if base.git('rev-parse', 'HEAD') != runner.COMMIT:
            raise ValueError('Exact expected checkout HEAD required')
        if base.git('rev-parse', runner.COMMIT + ':problems/v4/check-event-timing-budget.mjs') != runner.GOLDEN_GATE_BLOB:
            raise ValueError('Original strict native gate changed')
        base.verify_source(runner.COMMIT, runner.COMMIT, native_fixture_blob=policy.CURRENT_NATIVE_FIXTURE_BLOB)

    source_check()
    receipt_raw = checked_raw(receipt, args.expected_build_receipt_sha256)
    validate_build_log(receipt_raw)
    discovery_raw = checked_raw(discovery, args.expected_full_discovery_sha256)
    validate_discovery(discovery_raw)
    inventory = inventory_for(base.REPO / 'dist', args.expected_build_receipt_sha256)
    closure = {name: digest(base.raw(HERE / name, MAX_BYTES)) for name in runner.CLOSURE}
    contract = runner.mode_contract()
    plan = {'schema': contract['schema'],
            'approvedFor': contract['approvedFor'],
            'commit': runner.COMMIT, 'baseline': runner.COMMIT, 'captureName': runner.CAPTURE_NAME,
            'buildInventorySha256': digest(encoded(inventory)),
            'buildReceiptSha256': args.expected_build_receipt_sha256,
            'fullDiscoverySha256': args.expected_full_discovery_sha256,
            'fullCaseCount': runner.FULL_CASES, 'fullFileCount': runner.FULL_FILES,
            'launcherSourceSha256': closure, 'nativeFixtureBlob': policy.CURRENT_NATIVE_FIXTURE_BLOB}
    runner.validate_plan(plan)
    # Recheck all admitted bytes before the first exclusive publication.
    source_check()
    if checked_raw(receipt, args.expected_build_receipt_sha256) != receipt_raw or checked_raw(discovery, args.expected_full_discovery_sha256) != discovery_raw:
        raise ValueError('Existing metadata changed during validation')
    if inventory_for(base.REPO / 'dist', args.expected_build_receipt_sha256) != inventory:
        raise ValueError('Dist changed during validation')
    if {name: digest(base.raw(HERE / name, MAX_BYTES)) for name in runner.CLOSURE} != closure:
        raise ValueError('Original launcher closure changed during validation')
    base.safe(destination)
    destination.mkdir()  # Exclusive; partial publication is retained, never reused.
    inventory_sha = base.publish(destination / 'inventory.json', inventory)
    if inventory_sha != plan['buildInventorySha256']:
        raise ValueError('Published inventory serialization mismatch')
    plan_sha = base.publish(destination / 'plan.json', plan)
    return {'metadataOnly': True, 'browserLaunched': False, 'executionAuthorized': False,
            'buildLogIsNotExitApproval': True, 'planPath': str(destination / 'plan.json'),
            'planSha256': plan_sha, 'inventoryPath': str(destination / 'inventory.json'),
            'inventorySha256': inventory_sha}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('repository-path', 'dependency-root', 'expected-commit', 'build-receipt',
                 'expected-build-receipt-sha256', 'full-discovery', 'expected-full-discovery-sha256', 'output'):
        parser.add_argument('--' + name, required=True)
    parser.add_argument('--python-executable', default=str(base.DEFAULT_PYTHON))
    diagnostics = parser.add_mutually_exclusive_group()
    diagnostics.add_argument('--cpu-diagnostic', action='store_true', help='Publish typed CPU-diagnostic metadata only; no quiet acceptance or execution authority.')
    diagnostics.add_argument('--timeline-diagnostic', action='store_true', help='Publish typed timeline-diagnostic metadata only; no quiet acceptance or execution authority.')
    diagnostics.add_argument('--phase-diagnostic', action='store_true', help='Publish typed phase-only diagnostic metadata; no combined tracing, quiet acceptance or execution authority.')
    parser.add_argument('--expected-full-cases', required=True, type=int)
    parser.add_argument('--expected-full-files', required=True, type=int)
    print(json.dumps(publish_inputs(parser.parse_args()), indent=2))


if __name__ == '__main__':
    main()
