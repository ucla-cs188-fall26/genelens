"""Publish metadata for the existing verified build; never build or launch."""
import importlib.util
import json
import pathlib

HERE=pathlib.Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('quiet44_publisher',HERE/'run-quiet-native44-frozen.py')
runner=importlib.util.module_from_spec(spec);spec.loader.exec_module(runner)

def main():
    repository=runner.base.REPO/'problems/v4/evidence-source-predicate'
    runner.base.configure_runtime(repository,runner.base.DEFAULT_PYTHON,runner.base.DEFAULT_DEPENDENCY_ROOT)
    if runner.base.git('rev-parse','HEAD')!=runner.COMMIT:raise ValueError('Exact verified candidate required')
    runner.base.verify_source(runner.COMMIT,runner.COMMIT,native_fixture_blob=runner.policy.CURRENT_NATIVE_FIXTURE_BLOB)
    receipt=runner.BUILD_RECEIPT
    raw_log=runner.base.raw(receipt)
    # PowerShell redirection may retain UTF-16; only decode, never invent a receipt.
    log=raw_log.decode('utf-16' if raw_log.startswith((b'\xff\xfe',b'\xfe\xff'))else 'utf-8-sig')
    if 'built in 9.03s' not in log:raise ValueError('Actual previously verified build output required')
    expected=runner.base.CAPTURES/'generation-refresh17-b72434e-v1/full-discovery.json'
    manifest=json.loads(runner.base.raw(expected).decode('utf-8-sig'))
    rows=runner.policy.manifest(manifest)
    if len(rows)!=691 or len({row[1]for row in rows})!=172:raise ValueError('Existing exact full census required')
    files={}
    for path in (repository/'dist').rglob('*'):
        runner.base.safe(path)
        if path.is_file():files[path.relative_to(repository/'dist').as_posix()]={'bytes':path.stat().st_size,'sha256':runner.base.sha(path)}
    receipt_sha=runner.base.sha(receipt)
    inventory={'schema':'biolens-full-dist-inventory/1','buildSourceCommit':runner.COMMIT,'buildReceiptSha256':receipt_sha,'files':files,'embeddedWasmAsset':runner.policy.EMBEDDED_WASM}
    runner.validate_inventory(inventory,receipt_sha)
    destination=runner.base.ARCHIVE/'native-quiet44-authority-inputs-v1'
    runner.base.safe(destination)
    if destination.exists():raise ValueError('Metadata publication is exclusive, never overwrite')
    destination.mkdir()
    inventory_sha=runner.base.publish(destination/'inventory.json',inventory)
    plan={'schema':'biolens-quiet-native44-root-plan/1','approvedFor':'one-original-native40-quiet-strict-gate','commit':runner.COMMIT,'baseline':runner.COMMIT,'captureName':runner.CAPTURE_NAME,'buildInventorySha256':inventory_sha,'buildReceiptSha256':receipt_sha,'fullDiscoverySha256':runner.base.sha(expected),'fullCaseCount':691,'fullFileCount':172,'launcherSourceSha256':{name:runner.base.sha(HERE/name)for name in runner.CLOSURE},'nativeFixtureBlob':runner.policy.CURRENT_NATIVE_FIXTURE_BLOB}
    runner.validate_plan(plan)
    plan_sha=runner.base.publish(destination/'plan.json',plan)
    print(json.dumps({'metadataOnly':True,'browserLaunched':False,'planPath':str(destination/'plan.json'),'planSha256':plan_sha,'inventoryPath':str(destination/'inventory.json'),'buildReceipt':str(receipt),'expectedDiscovery':str(expected)},indent=2))

if __name__=='__main__':main()
