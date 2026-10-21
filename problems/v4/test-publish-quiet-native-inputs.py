"""Generated metadata only; no subprocess, build, browser, or real archive reads."""
import importlib.util
import json
import pathlib
import tempfile
import types
import unittest
from unittest.mock import patch

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('publisher_under_test', HERE / 'publish-quiet-native-inputs.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class PublisherTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = pathlib.Path(self.temp.name)
        self.archive = self.root / 'archive'; self.archive.mkdir()
        self.repo = self.root / 'repo'; self.repo.mkdir()
        self.dist = self.repo / 'dist'; self.dist.mkdir()
        names = ['index.html', 'assets/index-EXAMPLE.js', 'assets/GenomeScene-EXAMPLE.js',
                 'assets/import-worker-EXAMPLE.js', 'assets/automatic-analysis.worker-EXAMPLE.js',
                 'assets/index-EXAMPLE.css', m.policy.EMBEDDED_WASM['path'], 'third-party/hash-wasm.txt']
        names += ['assets/other%d.js' % n for n in range(9)]
        for name in names:
            target = self.dist / name; target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(b'generated synthetic fixture')
        (self.dist / 'index.html').write_text('<script src="/assets/index-EXAMPLE.js"></script><link href="/assets/index-EXAMPLE.css">', encoding='utf-8')
        synthetic = {'bytes': 27, 'sha256': m.digest(b'generated synthetic fixture')}
        self.enter(patch.object(m.policy, 'EMBEDDED_WASM', {'path': names[6], **synthetic}))
        self.enter(patch.dict(m.policy.RECOVERY_DIST_FILES, {'third-party/hash-wasm.txt': synthetic}))
        self.receipt = self.root / 'build.log'; self.receipt.write_bytes('vite v7 building\n✓ built in 10.65s\n'.encode())
        self.discovery = self.root / 'full.json'
        self.discovery.write_text(json.dumps({'specs': [{'id': 'original-id', 'file': m.policy.CASE,
            'title': m.policy.TITLE, 'tests': [{'expectedStatus': 'passed'}]}]}), encoding='utf-8')
        self.args = types.SimpleNamespace(expected_commit='1' * 40, expected_full_cases=1,
            expected_full_files=1, repository_path=str(self.repo), dependency_root=str(self.repo),
            python_executable='fixture-only', output=str(self.archive / 'fresh'),
            build_receipt=str(self.receipt), expected_build_receipt_sha256=m.digest(self.receipt.read_bytes()),
            full_discovery=str(self.discovery), expected_full_discovery_sha256=m.digest(self.discovery.read_bytes()))
        self.enter(patch.object(m.base, 'ARCHIVE', self.archive))
        self.enter(patch.object(m.base, 'REPO', self.repo))
        self.runtime = self.enter(patch.object(m.base, 'configure_runtime'))
        self.source = self.enter(patch.object(m.base, 'verify_source'))
        self.git = self.enter(patch.object(m.base, 'git', side_effect=lambda *a: self.args.expected_commit if a == ('rev-parse', 'HEAD') else m.runner.GOLDEN_GATE_BLOB))

    def enter(self, context):
        value = context.start(); self.addCleanup(context.stop); return value

    def test_success_exact_two_files_and_original_closure(self):
        result = m.publish_inputs(self.args)
        self.assertFalse(result['executionAuthorized']); self.assertFalse(result['browserLaunched'])
        destination = pathlib.Path(self.args.output)
        self.assertEqual(sorted(p.name for p in destination.iterdir()), ['inventory.json', 'plan.json'])
        plan = json.loads((destination / 'plan.json').read_bytes())
        self.assertEqual(set(plan['launcherSourceSha256']), set(m.runner.CLOSURE))
        self.assertEqual(plan['buildInventorySha256'], m.digest((destination / 'inventory.json').read_bytes()))
        self.assertEqual(plan['fullDiscoverySha256'], self.args.expected_full_discovery_sha256)
        self.assertEqual(self.source.call_count, 2)

    def test_build_log_numeric_encoding_and_failure_trailers(self):
        for encoding in ('utf-8-sig', 'utf-16'):
            m.validate_build_log('vite\n✓ built in 0.25s\n'.encode(encoding))
        for raw in (b'built in nonsense\n', b'built in 1s\nnpm error failed\n',
                    b'error during build\nbuilt in 1s\n', b'built in 1s\nexit failed\n'):
            with self.assertRaises(ValueError): m.validate_build_log(raw)

    def test_raw_receipt_and_discovery_pins_before_publication(self):
        for field in ('expected_build_receipt_sha256', 'expected_full_discovery_sha256'):
            original = getattr(self.args, field); setattr(self.args, field, '0' * 64)
            with self.assertRaises(ValueError): m.publish_inputs(self.args)
            self.assertFalse(pathlib.Path(self.args.output).exists()); setattr(self.args, field, original)

    def test_source_and_original_strict_gate_required(self):
        self.source.side_effect = ValueError('dirty measured source')
        with self.assertRaises(ValueError): m.publish_inputs(self.args)
        self.source.side_effect = None; self.git.side_effect = lambda *a: self.args.expected_commit if a == ('rev-parse', 'HEAD') else '0' * 40
        with self.assertRaises(ValueError): m.publish_inputs(self.args)
        self.assertFalse(pathlib.Path(self.args.output).exists())

    def test_nonfresh_and_outside_destination_rejected(self):
        pathlib.Path(self.args.output).mkdir()
        with self.assertRaises(ValueError): m.publish_inputs(self.args)
        self.args.output = str(self.root / 'outside')
        with self.assertRaises(ValueError): m.publish_inputs(self.args)

    def test_full_census_and_native_identity_required(self):
        m.runner.configure_expectations(self.args)
        for value in ({'specs': []}, {'specs': [{'id': 'x', 'file': 'other.spec.js', 'title': 'Other', 'tests': [{'expectedStatus': 'passed'}]}]},
                      {'errors': ['discovery failed']}):
            with self.assertRaises(ValueError): m.validate_discovery(json.dumps(value).encode())

    def test_complete_inventory_roles_html_and_original_license(self):
        m.runner.configure_expectations(self.args)
        inventory = m.inventory_for(self.dist, self.args.expected_build_receipt_sha256)
        self.assertEqual(len(inventory['files']), 17)
        self.assertEqual(inventory['assetRoles']['mainScript'], 'assets/index-EXAMPLE.js')
        for target in ('index.html', 'third-party/hash-wasm.txt', m.policy.EMBEDDED_WASM['path']):
            path = self.dist / target; original = path.read_bytes(); path.write_bytes(b'changed')
            with self.assertRaises(ValueError): m.inventory_for(self.dist, self.args.expected_build_receipt_sha256)
            path.write_bytes(original)
        (self.dist / 'assets/index-SECOND.js').write_bytes(b'x')
        with self.assertRaises(ValueError): m.inventory_for(self.dist, self.args.expected_build_receipt_sha256)

    def test_reparse_rejection_precedes_publication(self):
        real_safe = m.base.safe
        def reject(path):
            if pathlib.Path(path) == pathlib.Path(self.args.output): raise ValueError('synthetic reparse')
            return real_safe(path)
        with patch.object(m.base, 'safe', side_effect=reject):
            with self.assertRaisesRegex(ValueError, 'reparse'): m.publish_inputs(self.args)
        self.assertFalse(pathlib.Path(self.args.output).exists())

    def test_cpu_metadata_is_typed_distinct_same_inventory_and_never_authority(self):
        self.args.cpu_diagnostic=True;result=m.publish_inputs(self.args)
        self.assertFalse(result['executionAuthorized']);self.assertFalse(result['browserLaunched'])
        plan=json.loads((pathlib.Path(self.args.output)/'plan.json').read_bytes())
        self.assertEqual(plan['schema'],'biolens-native-cpu-diagnostic-root-plan/1');self.assertEqual(plan['approvedFor'],'one-original-native40-cpu-diagnostic-not-acceptance');self.assertEqual(plan['captureName'],'v4-cpu-diagnostic-1111111-v1')
        self.assertEqual(plan['buildReceiptSha256'],self.args.expected_build_receipt_sha256);self.assertEqual(plan['fullDiscoverySha256'],self.args.expected_full_discovery_sha256);self.assertEqual(set(plan['launcherSourceSha256']),set(m.runner.CLOSURE))
        self.assertIs(m.runner.validate_plan(plan),plan)
        self.args.cpu_diagnostic=False;m.runner.configure_expectations(self.args)
        with self.assertRaises(ValueError):m.runner.validate_plan(plan)
        self.assertEqual(m.runner.CAPTURE_NAME,'v4-quiet-native-1111111-v1')

    def test_cpu_metadata_does_not_bypass_original_source_pins_census_or_freshness(self):
        self.args.cpu_diagnostic=True
        self.source.side_effect=ValueError('dirty CPU source')
        with self.assertRaises(ValueError):m.publish_inputs(self.args)
        self.assertFalse(pathlib.Path(self.args.output).exists());self.source.side_effect=None
        self.args.expected_full_cases=2
        with self.assertRaises(ValueError):m.publish_inputs(self.args)
        self.assertFalse(pathlib.Path(self.args.output).exists());self.args.expected_full_cases=1
        m.publish_inputs(self.args)
        with self.assertRaises(ValueError):m.publish_inputs(self.args)

    def test_cpu_mode_must_be_boolean_before_runtime_metadata_io(self):
        self.args.cpu_diagnostic='true'
        with self.assertRaises(ValueError):m.publish_inputs(self.args)
        self.runtime.assert_not_called();self.assertFalse(pathlib.Path(self.args.output).exists())

    def test_timeline_metadata_has_distinct_schema_and_original_pins_without_execution(self):
        self.args.timeline_diagnostic=True;result=m.publish_inputs(self.args)
        self.assertFalse(result['executionAuthorized']);self.assertFalse(result['browserLaunched'])
        plan=json.loads((pathlib.Path(self.args.output)/'plan.json').read_bytes())
        self.assertEqual(plan['schema'],'biolens-native-timeline-diagnostic-root-plan/1')
        self.assertEqual(plan['approvedFor'],'one-original-native40-timeline-diagnostic-not-acceptance')
        self.assertEqual(plan['captureName'],'v4-timeline-diagnostic-1111111-v1')
        self.assertEqual(plan['buildReceiptSha256'],self.args.expected_build_receipt_sha256)
        self.assertEqual(plan['fullDiscoverySha256'],self.args.expected_full_discovery_sha256)
        self.assertEqual(set(plan['launcherSourceSha256']),set(m.runner.CLOSURE));m.runner.validate_plan(plan)
        self.args.timeline_diagnostic=False;self.args.cpu_diagnostic=True;m.runner.configure_expectations(self.args)
        with self.assertRaises(ValueError):m.runner.validate_plan(plan)
        self.args.cpu_diagnostic=False;m.runner.configure_expectations(self.args)
        with self.assertRaises(ValueError):m.runner.validate_plan(plan)

    def test_timeline_conflicts_and_nonboolean_fail_before_runtime_io(self):
        for cpu,timeline in ((True,True),(False,1),(False,'true')):
            self.args.cpu_diagnostic=cpu;self.args.timeline_diagnostic=timeline
            with self.subTest(cpu=cpu,timeline=timeline),self.assertRaises(ValueError):m.publish_inputs(self.args)
            self.runtime.assert_not_called();self.assertFalse(pathlib.Path(self.args.output).exists())

    def test_timeline_metadata_keeps_source_census_and_one_shot_admission(self):
        self.args.timeline_diagnostic=True;self.source.side_effect=ValueError('changed original timeline source')
        with self.assertRaises(ValueError):m.publish_inputs(self.args)
        self.assertFalse(pathlib.Path(self.args.output).exists());self.source.side_effect=None
        self.args.expected_full_cases=2
        with self.assertRaises(ValueError):m.publish_inputs(self.args)
        self.assertFalse(pathlib.Path(self.args.output).exists());self.args.expected_full_cases=1
        m.publish_inputs(self.args)
        with self.assertRaises(ValueError):m.publish_inputs(self.args)

    def test_phase_only_metadata_is_typed_with_original_inventory_and_no_authority(self):
        self.args.phase_diagnostic=True;result=m.publish_inputs(self.args)
        self.assertFalse(result['executionAuthorized']);self.assertFalse(result['browserLaunched'])
        plan=json.loads((pathlib.Path(self.args.output)/'plan.json').read_bytes())
        self.assertEqual(plan['schema'],'biolens-native-phase-only-root-plan/1');self.assertEqual(plan['approvedFor'],'one-original-native40-phase-only-diagnostic-not-acceptance');self.assertEqual(plan['captureName'],'v4-phase-diagnostic-1111111-v1')
        self.assertEqual(plan['buildReceiptSha256'],self.args.expected_build_receipt_sha256);self.assertEqual(plan['fullDiscoverySha256'],self.args.expected_full_discovery_sha256);self.assertEqual(set(plan['launcherSourceSha256']),set(m.runner.CLOSURE));m.runner.validate_plan(plan)
        self.args.phase_diagnostic=False
        for mode in ('cpu_diagnostic','timeline_diagnostic',None):
            self.args.cpu_diagnostic=mode=='cpu_diagnostic';self.args.timeline_diagnostic=mode=='timeline_diagnostic';m.runner.configure_expectations(self.args)
            with self.subTest(mode=mode),self.assertRaises(ValueError):m.runner.validate_plan(plan)

    def test_phase_only_conflicts_fail_before_runtime_metadata_io(self):
        for cpu,timeline,phase in ((True,False,True),(False,True,True),(False,False,1),(False,False,'true')):
            self.args.cpu_diagnostic=cpu;self.args.timeline_diagnostic=timeline;self.args.phase_diagnostic=phase
            with self.subTest(cpu=cpu,timeline=timeline,phase=phase),self.assertRaises(ValueError):m.publish_inputs(self.args)
            self.runtime.assert_not_called();self.assertFalse(pathlib.Path(self.args.output).exists())

    def test_phase_only_keeps_source_census_pins_and_fresh_publication(self):
        self.args.phase_diagnostic=True;self.source.side_effect=ValueError('changed original phase source')
        with self.assertRaises(ValueError):m.publish_inputs(self.args)
        self.assertFalse(pathlib.Path(self.args.output).exists());self.source.side_effect=None
        self.args.expected_full_cases=2
        with self.assertRaises(ValueError):m.publish_inputs(self.args)
        self.assertFalse(pathlib.Path(self.args.output).exists());self.args.expected_full_cases=1
        m.publish_inputs(self.args)
        with self.assertRaises(ValueError):m.publish_inputs(self.args)


if __name__ == '__main__':
    unittest.main()
