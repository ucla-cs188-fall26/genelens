"""Source closure generated in tempdir only. No payload/corpus or actual GO."""
import copy
import hashlib
from pathlib import Path
import sys
import tempfile
from types import ModuleType, SimpleNamespace
import unittest
from unittest import mock

FILES = {
    'bootstrap': ('standard-json-v2-bootstrap.py', '_biolens_standard_json_v2_bootstrap'),
    'accounting': ('standard-json-v2-entry-accounting.py', '_biolens_standard_json_v2_entry_accounting'),
    'resource': ('standard-json-resource-v2.py', '_biolens_standard_json_resource_v2'),
    'reader': ('standard-json-v2-pinned-reader.py', '_biolens_standard_json_v2_pinned_reader'),
    'output': ('standard-json-v2-exclusive-output.py', '_biolens_standard_json_v2_exclusive_output'),
    'inventory': ('standard-json-v2-graph-inventory.py', '_biolens_standard_json_v2_graph_inventory'),
    'projector': ('project-technical-targets.py', '_biolens_standard_json_v2_projector'),
    'join': ('join-technical-source-lines.py', '_biolens_standard_json_v2_join'),
    'inner': ('standard-json-v2-inner.py', '_biolens_standard_json_v2_inner'),
}
RAW = {role: Path(__file__).with_name(filename).read_bytes() for role, (filename, _name) in FILES.items()}
ABSENT = object()


class Fixture:
    def __init__(self, directory, altered=None):
        self.previous = {name: sys.modules.get(name, ABSENT) for _filename, name in FILES.values()}
        for _filename, name in FILES.values(): sys.modules.pop(name, None)
        self.raw = {**RAW, **(altered or {})}
        self.directory = Path(directory)
        for role, (filename, _name) in FILES.items(): (self.directory/filename).write_bytes(self.raw[role])
        name = FILES['bootstrap'][1]
        self.module = ModuleType(name);self.module.__file__ = str(self.directory/FILES['bootstrap'][0]);self.module.__package__ = ''
        sys.modules[name] = self.module
        # Synthetic trusted-prefix stand-in. This does NOT establish reviewed
        # outer prefix/interpreter identity or physical prepayment of execution.
        exec(compile(self.raw['bootstrap'], self.module.__file__, 'exec'), self.module.__dict__)
        self.pins = {role: {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()} for role, raw in self.raw.items()}
        self.prepaid = self.module.source_prepayment(self.pins)

    def make(self, **changes):
        return self.module.FixedSourceBootstrap(**{'source_pins': self.pins, 'bootstrap_raw': self.raw['bootstrap'], 'prepayment': self.prepaid, **changes})

    def close(self):
        for _filename, name in FILES.values():
            previous = self.previous[name]
            if previous is ABSENT: sys.modules.pop(name, None)
            else: sys.modules[name] = previous


class BootstrapTests(unittest.TestCase):
    def test_exact_fixed_closure_single_handoff_and_retired_pool(self):
        with tempfile.TemporaryDirectory() as directory:
            f = Fixture(directory)
            try:
                events = [];bootstrap = f.make(observe=lambda stage, role, path: events.append((stage, role, path)))
                result = bootstrap.start()
                self.assertEqual(bootstrap.state, 'retired');self.assertEqual(bootstrap._preledger.state, 'retired')
                self.assertEqual(result['codec'].budget.used, f.prepaid['used']);self.assertEqual(result['codec'].budget.secondary_used, f.prepaid['secondaryUsed'])
                self.assertEqual(result['retained_sources'], f.raw);self.assertIs(result['retained_sources']['bootstrap'], f.raw['bootstrap'])
                self.assertEqual(len([event for event in events if event[0] == 'before-open']), 8)
                self.assertFalse(any(role == 'bootstrap' for _stage, role, _path in events))
                self.assertEqual([role for stage, role, _path in events if stage == 'after-exec'], ['accounting', 'resource', 'reader', 'output', 'inventory', 'projector', 'join', 'inner'])
                self.assertEqual(set(result['inner_sources']), set(result['retained_sources'])-{'bootstrap', 'inventory'})
                self.assertIs(result['modules']['resource'], sys.modules[FILES['resource'][1]])
                self.assertIs(result['modules']['accounting'], sys.modules[FILES['accounting'][1]])
                self.assertFalse(result['actualEntryGO']);self.assertFalse(result['externalExecutionAndPrepaymentProved'])
                with self.assertRaises(ValueError): bootstrap.start()
                with self.assertRaises(ValueError): bootstrap._preledger.reserve(0)
                with self.assertRaises(ValueError): f.make()
            finally: f.close()

    def test_exact_formula_caps_and_role_only_schema_before_io(self):
        mutations = [lambda f: f.prepaid.update(used=f.prepaid['used']+1),
                     lambda f: f.prepaid['roles']['resource'].update(base64Decoded=False),
                     lambda f: f.pins['resource'].update(path='unapproved.py'),
                     lambda f: f.pins.update(extra=f.pins['reader'])]
        for mutate in mutations:
            with tempfile.TemporaryDirectory() as directory:
                f = Fixture(directory)
                try:
                    mutate(f)
                    with mock.patch.object(f.module.os, 'open', side_effect=AssertionError('No source open')):
                        with self.assertRaises(ValueError): f.make()
                    with self.assertRaises(ValueError): f.make()
                finally: f.close()
        with tempfile.TemporaryDirectory() as directory:
            f = Fixture(directory)
            try:
                with self.assertRaises(ValueError): f.module.source_prepayment(f.pins, limit=1)
                with self.assertRaises(ValueError): f.module.source_prepayment(f.pins, secondary_limit=f.module.SECONDARY_LIMIT+1)
            finally: f.close()

    def test_supplied_self_pin_and_unknown_cache_fail_without_source_fallback(self):
        for kind in ('self', 'cache'):
            with tempfile.TemporaryDirectory() as directory:
                f = Fixture(directory)
                try:
                    kwargs = {'bootstrap_raw': b'X'+f.raw['bootstrap'][1:]} if kind == 'self' else {}
                    if kind == 'cache': sys.modules[FILES['resource'][1]] = object()
                    bootstrap = f.make(**kwargs)
                    with mock.patch.object(f.module.os, 'open', side_effect=AssertionError('No source fallback open')):
                        with self.assertRaises(ValueError): bootstrap.start()
                    self.assertEqual(bootstrap.state, 'failed')
                    with self.assertRaises(ValueError): bootstrap.start()
                finally: f.close()

    def test_reparse_source_rejected_before_open(self):
        with tempfile.TemporaryDirectory() as directory:
            f = Fixture(directory)
            try:
                bootstrap = f.make();original = f.module.os.lstat
                def inspect(path):
                    info = original(path)
                    if str(path).endswith(FILES['accounting'][0]):
                        values = {key: getattr(info, key) for key in dir(info) if key.startswith('st_')};values['st_file_attributes'] = 1024
                        return SimpleNamespace(**values)
                    return info
                with mock.patch.object(f.module.os, 'lstat', side_effect=inspect), mock.patch.object(f.module.os, 'open', side_effect=AssertionError('Reparse must not open')):
                    with self.assertRaises(ValueError): bootstrap.start()
                self.assertEqual(bootstrap.state, 'failed')
            finally: f.close()

    def test_source_substitution_growth_and_short_read_fail_close_and_consume_pool(self):
        for kind in ('substitute', 'growth', 'short'):
            with tempfile.TemporaryDirectory() as directory:
                f = Fixture(directory)
                try:
                    def observe(stage, role, path):
                        if stage == 'before-read' and role == 'accounting' and kind == 'growth':
                            with open(path, 'ab') as target: target.write(b'X')
                    bootstrap = f.make(observe=observe)
                    read = f.module.os.read
                    def changed(fd, size):
                        raw = read(fd, size)
                        return b'X'+raw[1:] if kind == 'substitute' else raw[:-1] if kind == 'short' else raw
                    with mock.patch.object(f.module.os, 'read', side_effect=changed), mock.patch.object(f.module.os, 'close', wraps=f.module.os.close) as close:
                        with self.assertRaises(ValueError): bootstrap.start()
                        self.assertEqual(close.call_count, 1)
                    self.assertEqual(bootstrap.state, 'failed')
                    with self.assertRaises(ValueError): bootstrap.start()
                finally: f.close()

    def test_execution_failure_poisons_actual_preledger_and_never_handoffs(self):
        with tempfile.TemporaryDirectory() as directory:
            f = Fixture(directory, {'resource': b"raise RuntimeError('SIMULATED verified source execution failure')\n"})
            try:
                bootstrap = f.make()
                with self.assertRaises(RuntimeError): bootstrap.start()
                self.assertEqual(bootstrap.state, 'failed');self.assertEqual(bootstrap._preledger.state, 'failed')
                self.assertEqual(bootstrap._preledger.used, f.prepaid['used']);self.assertEqual(bootstrap._preledger.secondary_used, f.prepaid['secondaryUsed'])
                with self.assertRaises(ValueError): bootstrap._preledger.handoff()
                with self.assertRaises(ValueError): bootstrap.start()
                self.assertNotIn(FILES['reader'][1], sys.modules)
            finally: f.close()

    def test_caller_receipt_mutation_cannot_change_seeded_aggregate(self):
        with tempfile.TemporaryDirectory() as directory:
            f = Fixture(directory)
            try:
                expected = copy.deepcopy(f.prepaid);bootstrap = f.make();f.prepaid.update(used=0, secondaryUsed=0);f.pins['resource']['bytes'] = 1
                result = bootstrap.start()
                self.assertEqual(result['codec'].budget.used, expected['used']);self.assertEqual(result['codec'].budget.secondary_used, expected['secondaryUsed'])
            finally: f.close()

    def test_late_cache_substitution_refuses_handoff_with_seeded_costs_retained(self):
        with tempfile.TemporaryDirectory() as directory:
            f = Fixture(directory)
            try:
                def observe(stage, role, path):
                    if stage == 'after-exec' and role == 'inner': sys.modules[FILES['resource'][1]] = object()
                bootstrap = f.make(observe=observe)
                with self.assertRaisesRegex(ValueError, 'cache changed'): bootstrap.start()
                self.assertEqual(bootstrap.state, 'failed');self.assertEqual(bootstrap._preledger.state, 'failed')
                self.assertEqual(bootstrap._preledger.used, f.prepaid['used'])
            finally: f.close()


if __name__ == '__main__': unittest.main()
