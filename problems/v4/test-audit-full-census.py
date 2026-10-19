"""Pure full-audit helper fixtures; no capture/data reads or evidence writes."""
import importlib.util
from pathlib import Path
import sys
import unittest

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('full_audit', Path(__file__).with_name('audit-full-census.py'))
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


def cases(file, count):
    return [{'id': file + '-' + str(index), 'title': 'Case ' + str(index), 'file': file, 'line': index + 1}
            for index in range(count)]


class FullAuditHelpers(unittest.TestCase):
    def test_preparation_receipt_is_not_browser_cleanup_or_functional_proof(self):
        clean = {'phase': 'preparation-or-verification', 'launcherExitCode': 0,
                 'remainingPortListeners': 0, 'samples': 2, 'remainingOwned': [],
                 'tracked': [], 'allPartitionsAttempted': False}
        self.assertTrue(audit.preparation_cleanup_status(clean))
        for change in [{'launcherExitCode': 1}, {'remainingPortListeners': 1}, {'samples': 1}, {'remainingOwned': [123]}]:
            self.assertFalse(audit.preparation_cleanup_status(dict(clean, **change)))
        for change in [{'phase': 'browser'}, {'samples': True}, {'allPartitionsAttempted': True}]:
            with self.assertRaises(ValueError):
                audit.preparation_cleanup_status(dict(clean, **change))

    def test_preparation_cannot_use_diagnostic_pin_exemptions(self):
        with self.assertRaisesRegex(ValueError, 'Preparation cannot'):
            audit.audit_capture('not-read', 'a'*40, 'b'*64, 1, 1, {}, True, True)

    def test_source_pin_strict_default_and_explicit_diagnostic_receipt(self):
        pin = {'bytes': 10, 'sha256': 'A' * 64}
        self.assertIsNone(audit.source_pin_result('snapshot/artifacts/x.png', pin, 10, 'a' * 64))
        for size, checksum in [(11, 'a' * 64), (10, 'b' * 64)]:
            with self.subTest(size=size), self.assertRaises(ValueError):
                audit.source_pin_result('snapshot/artifacts/x.png', pin, size, checksum)
            violation = audit.source_pin_result('snapshot/artifacts/x.png', pin, size, checksum, True)
            self.assertEqual(violation['path'], 'snapshot/artifacts/x.png')
            self.assertEqual(violation['expectedBytes'], 10)
            self.assertEqual(violation['actualBytes'], size)
            self.assertEqual(violation['actualSha256'], checksum)

    def test_diagnostics_never_exempts_code_or_invalid_pin_metadata(self):
        pin = {'bytes': 1, 'sha256': 'a' * 64}
        for path in ['snapshot/src/App.jsx', 'snapshot/dist/assets/app.js']:
            self.assertIsNotNone(audit.source_pin_result(path, pin, 2, 'b' * 64, True))
        with self.assertRaises(ValueError):
            audit.source_pin_result('snapshot/any', dict(pin, bytes=True), 1, 'a' * 64, True)

    def test_exact_ordinal_whole_file_packing(self):
        source = cases('z.spec.js', 8) + cases('a.spec.js', 20) + cases('b.spec.js', 10) + cases('large.spec.js', 30)
        groups = audit.expected_partitions(source)
        self.assertEqual([group[0] for group in groups], [['a.spec.js'], ['b.spec.js'], ['large.spec.js'], ['z.spec.js']])
        self.assertEqual([len(group[1]) for group in groups], [20, 10, 30, 8])
        self.assertEqual([group[2] for group in groups], [False, False, True, False])
        audit.same_identities(audit.identities(source, 68), audit.identities([case for _, group, _ in groups for case in group], 68))
        packed = audit.expected_partitions(cases('b.spec.js', 12) + cases('a.spec.js', 12) + cases('c.spec.js', 1))
        self.assertEqual([len(group[1]) for group in packed], [24, 1])

    def test_path_and_metadata_denials(self):
        for value in ['../bad', 'bad..name', 'D:/capture', 'bad/name', 'bad\\name', '']:
            with self.subTest(value=value), self.assertRaises(ValueError):
                audit.capture_name(value)
        for value in ['../bad.spec.js', 'bad;command.spec.js', 'nested/bad.spec.js']:
            with self.subTest(value=value), self.assertRaises(ValueError):
                audit.expected_partitions(cases(value, 1))
        source = cases('a.spec.js', 1)
        for key in ['title', 'file', 'line']:
            changed = [dict(source[0], **{key: 99 if key == 'line' else 'changed'})]
            with self.subTest(key=key), self.assertRaises(ValueError):
                audit.same_identities(audit.identities(source, 1), audit.identities(changed, 1))

    def test_global_and_per_partition_budgets(self):
        reader = audit.Audit(Path('no-capture-read'))
        reader.consume(audit.GLOBAL_READ_CAP - audit.PARTITION_CAP)
        reader.begin_partition()
        reader.consume(audit.PARTITION_CAP)
        with self.assertRaises(ValueError):
            reader.consume(1)
        partition = audit.Audit(Path('no-capture-read'))
        partition.begin_partition()
        partition.consume(audit.PARTITION_CAP)
        with self.assertRaises(ValueError):
            partition.consume(1)
        partition.begin_partition()
        partition.consume(1)
        self.assertEqual(partition.part_read_bytes, 1)
        self.assertEqual(partition.read_bytes, audit.PARTITION_CAP + 1)
        self.assertEqual(audit.GLOBAL_EXPANDED_CAP, 4 * 1024**3)
        self.assertEqual(audit.GLOBAL_READ_CAP, 8 * 1024**3)

    def test_cleanup_does_not_confuse_functional_failure_with_cleanup_failure(self):
        clean = {'phase': 'browser', 'launcherExitCode': 1, 'remainingPortListeners': 0,
                 'samples': 3, 'remainingOwned': [], 'tracked': [], 'partition': 1, 'launched': True}
        self.assertTrue(audit.cleanup_status(clean, 1))
        self.assertFalse(audit.exact_zero(clean['launcherExitCode']))
        for change in [{'remainingPortListeners': 1}, {'remainingOwned': [{'id': 3}]}, {'samples': 0}, {'launched': False}]:
            with self.subTest(change=change):
                self.assertFalse(audit.cleanup_status(dict(clean, **change), 1))
        with self.assertRaises(ValueError):
            audit.cleanup_status(dict(clean, remainingPortListeners=False), 1)
        self.assertFalse(audit.cleanup_status(dict(clean, allPartitionsAttempted=False), require_all=True))
        self.assertTrue(audit.cleanup_status(dict(clean, allPartitionsAttempted=True), require_all=True))

    def test_original_report_single_attempt_and_failure_retention(self):
        source = cases('a.spec.js', 1)
        attempt = {'retry': 0, 'status': 'passed', 'attachments': [{'name': 'trace', 'path': 'not-opened/trace.zip'}], 'errors': []}
        report = [dict(source[0], tests=[{'expectedStatus': 'passed', 'status': 'expected', 'results': [attempt]}])]
        expected = audit.identities(source, 1)
        failures, paths = audit.check_report_cases(report, expected)
        self.assertEqual(failures, [])
        self.assertEqual(paths, ['not-opened/trace.zip'])
        failed = dict(attempt, status='failed', errors=[{'message': 'original failure'}])
        original = [dict(source[0], tests=[{'expectedStatus': 'passed', 'status': 'unexpected', 'results': [failed]}])]
        failures, _ = audit.check_report_cases(original, expected)
        self.assertEqual(failures[0]['errors'], [{'message': 'original failure'}])
        for results in [[attempt, attempt], [dict(attempt, retry=1)], [dict(attempt, retry=False)]]:
            bad = [dict(source[0], tests=[{'expectedStatus': 'passed', 'status': 'expected', 'results': results}])]
            with self.subTest(results=results), self.assertRaises(ValueError):
                audit.check_report_cases(bad, expected)

    def test_duplicate_json_and_depth_guard(self):
        with self.assertRaises(ValueError):
            audit.unique_object([('same', 1), ('same', 2)])
        value = None
        for _ in range(66):
            value = [value]
        with self.assertRaises(ValueError):
            audit.validate_json_depth(value)


if __name__ == '__main__':
    unittest.main()
