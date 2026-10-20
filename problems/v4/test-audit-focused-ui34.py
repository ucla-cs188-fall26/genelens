"""Pure audit-helper tests; no capture/data reads or result writes."""
import importlib.util
from pathlib import Path
import sys
import re
import unittest
from unittest.mock import patch

# Importing a sibling source module must not create a .pyc artifact.
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('ui34_audit', Path(__file__).with_name('audit-focused-ui34.py'))
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


class AuditHelpers(unittest.TestCase):
    def test_regression_profile_exact_scope_and_required_identity_pins(self):
        counts = {
            'v4-construct-browse-return.spec.js': 2,
            'v4-continuity.spec.js': 6,
            'v4-cross-level-highlight.spec.js': 4,
            'v4-indel-domain-pan.spec.js': 2,
            'v4-lowercase-result-handoff.spec.js': 2,
            'v4-reference-ownership.spec.js': 2,
        }
        self.assertEqual(audit.PROFILES['regression18-v1'], (672, 165, counts))
        self.assertEqual((len(counts), sum(counts.values())), (6, 18))
        launcher = Path(__file__).with_name('run-focused-regressions-frozen.ps1').read_text(encoding='utf-8-sig')
        block = re.search(r"'regression18-v1'\s*\{\s*return @\{name=\$name;fullCases=672;fullFiles=165;selectedCases=18;caseCounts=\[ordered\]@\{(.*?)\}\}\s*\}", launcher, re.S)
        self.assertIsNotNone(block)
        self.assertEqual({name: int(count) for name, count in re.findall(r"'([^']+\.spec\.js)'\s*=\s*(\d+)", block.group(1))}, counts)
        for plan_hash in ['', 'a'*63, 'not-a-hash']:
            with self.subTest(plan_hash=plan_hash), self.assertRaisesRegex(ValueError, 'Invalid plan hash'):
                audit.audit_capture('unused', '0'*40, plan_hash, 'regression18-v1')
        with self.assertRaisesRegex(ValueError, 'Invalid runtime commit'):
            audit.audit_capture('unused', '0'*39, '0'*64, 'regression18-v1')
        with patch.object(audit.Audit, 'digest', return_value='b'*64), self.assertRaisesRegex(ValueError, 'Plan hash mismatch'):
            audit.audit_capture('unused', '0'*40, 'a'*64, 'regression18-v1')
        for changed in [{'runtimeCommit': '1'*40, 'selectionProfile': 'regression18-v1'},
                        {'runtimeCommit': '0'*40, 'selectionProfile': 'editor-manager6-v1'}]:
            with self.subTest(source_identity=changed), patch.object(audit.Audit, 'digest', return_value='a'*64), patch.object(audit.Audit, 'load', return_value=changed), self.assertRaisesRegex(ValueError, 'Runtime/profile mismatch'):
                audit.audit_capture('unused', '0'*40, 'a'*64, 'regression18-v1')
        with self.assertRaisesRegex(ValueError, 'Unknown exact focused profile'):
            audit.audit_capture('unused', '0'*40, '0'*64, 'REGRESSION18-V1')
        item = {'id': 'regression-case', 'title': 'Original case', 'file': next(iter(counts)), 'line': 10}
        original = audit.identities([item], 1)
        for key, changed in [('title', 'Changed'), ('file', 'other.spec.js'), ('line', 11)]:
            with self.subTest(identity=key), self.assertRaises(ValueError):
                audit.same_identities(original, audit.identities([dict(item, **{key: changed})], 1))

    def test_editor_manager_successor_scope_preserves_historical_editor(self):
        self.assertEqual(audit.PROFILES['editor-manager6-v1'], (672, 165, {
            'v4-broad-lod-working-editor.spec.js': 4,
            'v4-project-annotation-manager-browse.spec.js': 2,
        }))
        self.assertEqual(audit.PROFILES['editor4-v1'], (670, 164, {'v4-broad-lod-working-editor.spec.js': 4}))
        launcher = Path(__file__).with_name('run-focused-regressions-frozen.ps1').read_text(encoding='utf-8-sig')
        block = re.search(r"'editor-manager6-v1'\s*\{\s*return @\{name=\$name;fullCases=672;fullFiles=165;selectedCases=6;caseCounts=\[ordered\]@\{(.*?)\}\}\s*\}", launcher, re.S)
        self.assertIsNotNone(block)
        self.assertEqual(re.findall(r"'([^']+\.spec\.js)'\s*=\s*(\d+)", block.group(1)), [
            ('v4-broad-lod-working-editor.spec.js', '4'),
            ('v4-project-annotation-manager-browse.spec.js', '2'),
        ])
        with self.assertRaises(ValueError):
            audit.audit_capture('unused', '0'*40, '0'*64, 'EDITOR-MANAGER6-V1')

    def test_editor_profile_is_exact_whole_file_and_requires_prepared_plan_pin(self):
        self.assertEqual(audit.PROFILES['editor4-v1'], (670, 164, {'v4-broad-lod-working-editor.spec.js': 4}))
        self.assertEqual(audit.BYTE_CAP, 2*1024**3)
        launcher = Path(__file__).with_name('run-focused-regressions-frozen.ps1').read_text(encoding='utf-8-sig')
        block = re.search(r"'editor4-v1'\s*\{\s*return @\{name=\$name;fullCases=670;fullFiles=164;selectedCases=4;caseCounts=\[ordered\]@\{(.*?)\}\}\s*\}", launcher, re.S)
        self.assertIsNotNone(block)
        self.assertEqual(re.findall(r"'([^']+\.spec\.js)'\s*=\s*(\d+)", block.group(1)), [('v4-broad-lod-working-editor.spec.js', '4')])
        self.assertIn("[ValidateSet('original16-v1','endpoint28-v1','ui34-v1','ownership26-v1','interaction30-v1','repairs60-v1','repairs66-v1','editor4-v1','editor-manager6-v1','regression18-v1')]", launcher)
        self.assertIn("if($Prepared -and $SelectionProfile -cin @('repairs60-v1','repairs66-v1','editor4-v1','editor-manager6-v1','regression18-v1') -and $ExpectedPlanSha256 -notmatch '^[a-fA-F0-9]{64}$')", launcher)
        self.assertIn("if($profileName -cin @('repairs60-v1','repairs66-v1','editor4-v1','editor-manager6-v1','regression18-v1') -or $expected)", launcher)
        self.assertEqual(audit.PROFILES['repairs66-v1'][:2], (666, 163))
        self.assertEqual(sum(audit.PROFILES['repairs66-v1'][2].values()), 66)
        with self.assertRaises(ValueError):
            audit.audit_capture('unused', '0'*40, '0'*64, 'EDITOR4-V1')

    def test_repairs_successor_scope_and_historical_isolation(self):
        cases, files, counts = audit.PROFILES['repairs66-v1']
        self.assertEqual((cases, files, len(counts), sum(counts.values())), (666, 163, 16, 66))
        expected = {**audit.PROFILES['repairs60-v1'][2], 'chromosome-popup.spec.js': 15,
                    'v4-saved-annotation-card-presentation.spec.js': 2}
        self.assertEqual(counts, expected)
        self.assertEqual(audit.PROFILES['repairs60-v1'][2]['chromosome-popup.spec.js'], 11)
        self.assertNotIn('v4-saved-annotation-card-presentation.spec.js', audit.PROFILES['repairs60-v1'][2])
        self.assertEqual(audit.BYTE_CAP, 2*1024**3)
        launcher = Path(__file__).with_name('run-focused-regressions-frozen.ps1').read_text(encoding='utf-8-sig')
        self.assertRegex(launcher, r"'repairs66-v1'\s*\{\s*\$successor=Get-FocusedSelectionProfile 'repairs60-v1'")
        for filename, count in [('chromosome-popup.spec.js', 15), ('v4-saved-annotation-card-presentation.spec.js', 2)]:
            self.assertIn(f"$successor.caseCounts['{filename}']={count}", launcher)
        self.assertIn('fullCases=666;fullFiles=163;selectedCases=66;', launcher)

    def test_repairs_profile_exact_whole_file_scope_and_historical_caps(self):
        cases, files, counts = audit.PROFILES['repairs60-v1']
        self.assertEqual((cases, files, len(counts), sum(counts.values())), (660, 162, 15, 60))
        self.assertEqual(counts['chromosome-popup.spec.js'], 11)
        self.assertEqual(counts['v4-numeric-preparation-recovery.spec.js'], 10)
        self.assertEqual(counts['v4-exact-tools-dock-coexistence.spec.js'], 8)
        self.assertEqual(audit.BYTE_CAP, 2*1024**3)
        self.assertEqual(audit.PROFILES['interaction30-v1'][:2], (590, 146))
        self.assertEqual(len(audit.PROFILES['interaction30-v1'][2]), 9)
        launcher = Path(__file__).with_name('run-focused-regressions-frozen.ps1').read_text(encoding='utf-8-sig')
        block = re.search(r"'repairs60-v1'\s*\{\s*\$repairCounts=\[ordered\]@\{(.*?)\}\s*return @\{name=\$name;fullCases=660;fullFiles=162;selectedCases=60;", launcher, re.S)
        self.assertIsNotNone(block)
        entries = re.findall(r"'([^']+\.spec\.js)'\s*=\s*(\d+)", block.group(1))
        self.assertEqual(len(entries), 15)
        self.assertEqual({name:int(count) for name,count in entries}, counts)

    def test_interaction_profile_preserves_ownership_scope(self):
        full_cases, full_files, counts = audit.PROFILES['interaction30-v1']
        self.assertEqual((full_cases, full_files, len(counts), sum(counts.values())), (590, 146, 9, 30))
        self.assertEqual(counts['v4-cross-level-highlight.spec.js'], 4)
        self.assertEqual({key:counts[key] for key in audit.OWNERSHIP_COUNTS}, audit.OWNERSHIP_COUNTS)
        self.assertNotIn('v4-cross-level-highlight.spec.js', audit.OWNERSHIP_COUNTS)

    def test_ownership_profile_is_separate(self):
        full_cases, full_files, counts = audit.PROFILES['ownership26-v1']
        self.assertEqual((full_cases, full_files, len(counts), sum(counts.values())), (586, 145, 8, 26))
        self.assertEqual(counts['v4-auth-session-ownership.spec.js'], 4)
        self.assertEqual(counts['workspace.spec.js'], 2)
        self.assertEqual(audit.PROFILES['ui34-v1'], (550, 133, audit.CASE_COUNTS))
        with self.assertRaises(ValueError):
            audit.audit_capture('unused', '0' * 40, '0' * 64, 'OWNERSHIP26-V1')

    def test_exact_profile(self):
        self.assertEqual(len(audit.CASE_COUNTS), 11)
        self.assertEqual(sum(audit.CASE_COUNTS.values()), 34)
        self.assertEqual(audit.CASE_COUNTS['v4-annotation-interval-edit.spec.js'], 6)
        for name in ['v4-annotation-inspection.spec.js', 'v4-annotation-filter-focus.spec.js', 'v4-modal-focus.spec.js']:
            self.assertEqual(audit.CASE_COUNTS[name], 2)

    def test_capture_leaf_validation(self):
        self.assertEqual(audit.capture_name('focused-ui34-v1'), 'focused-ui34-v1')
        for value in ['', '..', '../capture', 'capture..v2', 'D:/capture', 'a/b', 'a\\b', 'a' * 122]:
            with self.subTest(value=value), self.assertRaises(ValueError):
                audit.capture_name(value)

    def test_inventory_paths(self):
        self.assertEqual(audit.relative_name('src/App.jsx'), 'src/App.jsx')
        for value in ['', '/root', '../secret', 'src/../secret', 'src//file', 'src/./file', 'C:file', 'src\\file']:
            with self.subTest(value=value), self.assertRaises(ValueError):
                audit.relative_name(value)

    def test_duplicate_json_keys_rejected(self):
        with self.assertRaises(ValueError):
            audit.unique_object([('id', 1), ('id', 2)])

    def test_identity_requires_all_metadata(self):
        item = {'id': 'a', 'title': 'Studio case', 'file': 'test.spec.js', 'line': 2}
        expected = audit.identities([item], 1)
        audit.same_identities(expected, audit.identities([dict(item)], 1))
        for key in ['title', 'file', 'line']:
            changed = dict(item, **{key: 3 if key == 'line' else 'changed'})
            with self.subTest(key=key), self.assertRaises(ValueError):
                audit.same_identities(expected, audit.identities([changed], 1))
        with self.assertRaises(ValueError):
            audit.identities([item, item], 2)
        with self.assertRaises(ValueError):
            audit.identities([dict(item, line=True)], 1)

    def test_bounded_suite_walk(self):
        leaf = {'id': 'a'}
        self.assertEqual(audit.specs({'suites': [{'specs': [leaf]}]}), [leaf])
        suite = {}
        for _ in range(66):
            suite = {'suites': [suite]}
        with self.assertRaises(ValueError):
            audit.specs(suite)

    def test_read_budget_without_opening_files(self):
        reader = audit.Audit(Path('not-a-real-capture'))
        reader.consume(audit.BYTE_CAP)
        with self.assertRaises(ValueError):
            reader.consume(1)


if __name__ == '__main__':
    unittest.main()
