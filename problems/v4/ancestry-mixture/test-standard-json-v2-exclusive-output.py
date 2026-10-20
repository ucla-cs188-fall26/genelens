"""Synthetic temporary output only, not an actual metadata entry or GO."""
import importlib.util
import os
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest import mock


def load(name, alias):
    spec = importlib.util.spec_from_file_location(alias, Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    sys.modules[alias] = module
    spec.loader.exec_module(module)
    return module


resource = load('standard-json-resource-v2.py', 'output_resource_loader').canonical_resource_module()
accounting = load('standard-json-v2-entry-accounting.py', '_biolens_standard_json_v2_entry_accounting')
m = load('standard-json-v2-exclusive-output.py', 'exclusive_output_fixture')


class OutputTests(unittest.TestCase):
    def setup_output(self, parent):
        codec = resource.create_resource_codec()
        catalog = accounting.PrechargedFailureOutput(codec)
        output = m.ExclusiveOutput(str(Path(parent)/'fresh'), catalog)
        return codec, catalog, output

    def test_exact_success_readback_and_no_overwrite(self):
        with tempfile.TemporaryDirectory() as parent:
            codec, catalog, output = self.setup_output(parent)
            before = codec.budget.used
            self.assertTrue(output.publish('sidecar.json', b'{"synthetic":true}'))
            self.assertEqual((output.directory/'sidecar.json').read_bytes(), b'{"synthetic":true}')
            self.assertEqual(codec.budget.used-before, 2*18+1+128)
            with self.assertRaises(ValueError): output.publish('sidecar.json', b'other')
            self.assertTrue(codec.budget.failed)
            self.assertEqual((output.directory/'sidecar.json').read_bytes(), b'{"synthetic":true}')

    def test_existing_leaf_and_before_mkdir_budget_exhaustion(self):
        with tempfile.TemporaryDirectory() as parent:
            codec, catalog, output = self.setup_output(parent)
            with self.assertRaises(FileExistsError): m.ExclusiveOutput(str(output.directory), accounting.PrechargedFailureOutput(resource.create_resource_codec()))
            codec = resource.create_resource_codec(); catalog = accounting.PrechargedFailureOutput(codec)
            codec.budget.limit = codec.budget.used
            with mock.patch.object(m.os, 'mkdir', side_effect=AssertionError('must reserve first')) as create:
                with self.assertRaises(ValueError): m.ExclusiveOutput(str(Path(parent)/'second'), catalog)
                create.assert_not_called()
            self.assertTrue(codec.budget.failed)

    def test_poisoned_failure_uses_reserved_catalog_and_verification_once(self):
        with tempfile.TemporaryDirectory() as parent:
            codec, catalog, output = self.setup_output(parent)
            before = codec.budget.used; codec.fail()
            with mock.patch.object(codec.budget, 'reserve', side_effect=AssertionError('no post-poison reserve')):
                self.assertTrue(output.publish_failure('graph'))
            self.assertEqual(codec.budget.used, before)
            self.assertEqual((output.directory/'failed.json').read_bytes(), catalog.template('graph'))
            with self.assertRaises(ValueError): output.publish_failure('output')

    def test_partial_success_retains_file_and_full_allowances_without_retry(self):
        with tempfile.TemporaryDirectory() as parent:
            codec, catalog, output = self.setup_output(parent); before = codec.budget.used
            actual = m.os.write
            with mock.patch.object(m.os, 'write', side_effect=lambda fd, payload: actual(fd, payload[:1])) as write:
                self.assertFalse(output.publish('sidecar.json', b'abc'))
                self.assertEqual(write.call_count, 1)
            self.assertEqual((output.directory/'sidecar.json').read_bytes(), b'a')
            self.assertTrue(codec.budget.failed)
            self.assertEqual(catalog.success_used, 3)
            self.assertEqual(codec.budget.used-before, 3+4+128)
            self.assertTrue(output.publish_failure('output'))

    def test_poisoned_partial_failure_is_not_a_completed_receipt(self):
        with tempfile.TemporaryDirectory() as parent:
            codec, catalog, output = self.setup_output(parent); codec.fail(); before = codec.budget.used
            actual = m.os.write
            with mock.patch.object(m.os, 'write', side_effect=lambda fd, payload: actual(fd, payload[:1])) as write:
                self.assertFalse(output.publish_failure('output')); self.assertEqual(write.call_count, 1)
            self.assertEqual(codec.budget.used, before)
            self.assertTrue(catalog.failure_spent)
            self.assertEqual((output.directory/'failed.json').stat().st_size, 1)
            self.assertFalse((output.directory/'completed.json').exists())

    def test_changed_readback_or_flush_failure_poison_and_close(self):
        for operation in ('read', 'fsync'):
            with tempfile.TemporaryDirectory() as parent:
                codec, catalog, output = self.setup_output(parent)
                effect = (lambda fd, count: b'xxx') if operation == 'read' else OSError('synthetic fsync failure')
                with mock.patch.object(m.os, operation, side_effect=effect), mock.patch.object(m.os, 'close', wraps=m.os.close) as close:
                    with self.assertRaises((ValueError, OSError)): output.publish('sidecar.json', b'abc')
                    self.assertEqual(close.call_count, 1)
                self.assertTrue(codec.budget.failed)
                self.assertTrue((output.directory/'sidecar.json').exists())

    def test_unknown_filename_and_replaced_leaf_never_write(self):
        with tempfile.TemporaryDirectory() as parent:
            codec, catalog, output = self.setup_output(parent)
            with mock.patch.object(m.os, 'open', side_effect=AssertionError('must reject filename')) as opened:
                with self.assertRaises(ValueError): output.publish('../other', b'abc')
                opened.assert_not_called()
            self.assertTrue(codec.budget.failed)
        with tempfile.TemporaryDirectory() as parent:
            codec, catalog, output = self.setup_output(parent)
            retained = output.directory.with_name('retained')
            output.directory.rename(retained); output.directory.mkdir()
            with mock.patch.object(m.os, 'open', side_effect=AssertionError('must reject identity')) as opened:
                with self.assertRaises(ValueError): output.publish('sidecar.json', b'abc')
                opened.assert_not_called()
            self.assertTrue(codec.budget.failed)
            self.assertTrue(retained.is_dir())

    def test_reparse_ancestor_rejected_before_mkdir(self):
        with tempfile.TemporaryDirectory() as parent:
            codec = resource.create_resource_codec(); catalog = accounting.PrechargedFailureOutput(codec)
            actual = m.Path.lstat
            def lstat(path):
                info = actual(path)
                if path != Path(parent): return info
                return SimpleNamespace(st_mode=info.st_mode, st_file_attributes=1024)
            with mock.patch.object(m.Path, 'lstat', lstat), mock.patch.object(m.os, 'mkdir', side_effect=AssertionError('must reject reparse')) as create:
                with self.assertRaises(ValueError): m.ExclusiveOutput(str(Path(parent)/'fresh'), catalog)
                create.assert_not_called()
            self.assertTrue(codec.budget.failed)

    def test_windows_cross_ctime_difference_allowed_own_change_refused(self):
        for changing in (False, True):
            with tempfile.TemporaryDirectory() as parent:
                codec, catalog, output = self.setup_output(parent)
                actual = m.os.fstat; calls = 0
                def fstat(fd):
                    nonlocal calls
                    calls += 1; info = actual(fd)
                    fields = {key:getattr(info, key) for key in dir(info) if key.startswith('st_')}
                    fields['st_ctime_ns'] = 100 + (1 if changing and calls > 2 else 0)
                    return SimpleNamespace(**fields)
                with mock.patch.object(m.os, 'fstat', side_effect=fstat):
                    if changing:
                        with self.assertRaisesRegex(ValueError, 'changed during verification'): output.publish('sidecar.json', b'abc')
                    else: self.assertTrue(output.publish('sidecar.json', b'abc'))
                self.assertEqual(codec.budget.failed, changing)


if __name__ == '__main__':
    unittest.main()
