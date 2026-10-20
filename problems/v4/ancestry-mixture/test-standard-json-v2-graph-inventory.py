"""Synthetic temp directories only; no actual graph or execution authority."""
import importlib.util
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest import mock

def load(name,alias):
    spec=importlib.util.spec_from_file_location(alias,Path(__file__).with_name(name));module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
resource=load('standard-json-resource-v2.py','inventory_resource_loader').canonical_resource_module()
m=load('standard-json-v2-graph-inventory.py','graph_inventory_fixture')

class InventoryTests(unittest.TestCase):
    def fixture(self,directory):
        for name in m.NAMES:(Path(directory)/name).write_bytes(b'SIMULATED')
        return {'evidenceMode':'SIMULATED','directory':directory}

    def test_exact_inventory_retained_capability_and_recheck_are_charged(self):
        with tempfile.TemporaryDirectory() as directory:
            authority=self.fixture(directory);codec=resource.create_resource_codec()
            snapshot=m.inspect_graph_inventory(authority,codec);used=codec.budget.used
            self.assertEqual(tuple(name for name,_ in snapshot.files),m.NAMES)
            self.assertEqual(len(snapshot.names_sha256),64)
            self.assertIs(m.recheck_graph_inventory(snapshot,codec),snapshot)
            self.assertGreater(codec.budget.used,used)
            with self.assertRaises(ValueError):m.recheck_graph_inventory(snapshot,resource.create_resource_codec())

    def test_missing_unknown_failed_and_nonregular_entries_fail_closed(self):
        for kind in ('missing','unknown','failed','directory'):
            with tempfile.TemporaryDirectory() as directory:
                authority=self.fixture(directory);root=Path(directory)
                if kind=='missing':(root/m.NAMES[0]).unlink()
                elif kind=='directory':(root/m.NAMES[0]).unlink();(root/m.NAMES[0]).mkdir()
                else:(root/('failed.json' if kind=='failed' else 'unexpected')).write_bytes(b'x')
                codec=resource.create_resource_codec()
                with self.assertRaises(ValueError):m.inspect_graph_inventory(authority,codec)
                self.assertTrue(codec.budget.failed)

    def test_exhaustion_refuses_before_scandir_and_preserves_charge(self):
        with tempfile.TemporaryDirectory() as directory:
            authority=self.fixture(directory);codec=resource.create_resource_codec();codec.budget.reserve(codec.budget.limit)
            with mock.patch.object(m.os,'scandir',side_effect=AssertionError('No enumeration')):
                with self.assertRaises(ValueError):m.inspect_graph_inventory(authority,codec)
            self.assertEqual(codec.budget.used,codec.budget.limit);self.assertTrue(codec.budget.failed)

    def test_change_during_scan_and_after_input_work_rejected(self):
        for during in (False,True):
            with tempfile.TemporaryDirectory() as directory:
                authority=self.fixture(directory);codec=resource.create_resource_codec()
                def change(stage):(Path(directory)/m.NAMES[0]).write_bytes(b'CHANGED LONGER')
                if during:
                    with self.assertRaises(ValueError):m.inspect_graph_inventory(authority,codec,observe=change)
                else:
                    snapshot=m.inspect_graph_inventory(authority,codec);change(None)
                    with self.assertRaises(ValueError):m.recheck_graph_inventory(snapshot,codec)
                self.assertTrue(codec.budget.failed)

    def test_reparse_ancestor_refused_before_enumeration(self):
        with tempfile.TemporaryDirectory() as directory:
            authority=self.fixture(directory);codec=resource.create_resource_codec();original=Path.lstat
            def observed(path):
                info=original(path)
                if path==Path(directory):
                    values={key:getattr(info,key) for key in dir(info) if key.startswith('st_')};values['st_file_attributes']=1024;return SimpleNamespace(**values)
                return info
            with mock.patch.object(Path,'lstat',observed),mock.patch.object(m.os,'scandir',side_effect=AssertionError('No enumeration')):
                with self.assertRaises(ValueError):m.inspect_graph_inventory(authority,codec)

    def test_explicit_authority_and_retained_snapshot_required(self):
        with tempfile.TemporaryDirectory() as directory:
            authority=self.fixture(directory)
            for invalid in (None,{**authority,'evidenceMode':'ROOT_REVIEWED_METADATA'},{**authority,'extra':True}):
                with self.assertRaises(ValueError):m.inspect_graph_inventory(invalid,resource.create_resource_codec())
            codec=resource.create_resource_codec();snapshot=m.inspect_graph_inventory(authority,codec)
            forged=m.InventorySnapshot(snapshot.directory,snapshot.ancestors,snapshot.files,snapshot.names_sha256,codec)
            with self.assertRaises(ValueError):m.recheck_graph_inventory(forged,codec)

    def test_enumeration_never_requests_more_than_four_items(self):
        with tempfile.TemporaryDirectory() as directory:
            authority=self.fixture(directory);(Path(directory)/'excess').write_bytes(b'x');calls=[];original=m.os.scandir
            class Counted:
                def __init__(self):self.entries=original(directory)
                def __enter__(self):return self
                def __exit__(self,*args):self.entries.close()
                def __next__(self):calls.append(1);return next(self.entries)
            with mock.patch.object(m.os,'scandir',side_effect=lambda path:Counted()):
                with self.assertRaises(ValueError):m.inspect_graph_inventory(authority,resource.create_resource_codec())
            self.assertLessEqual(len(calls),4)

    def test_long_path_allowance_exhausts_before_path_or_filesystem(self):
        codec=resource.create_resource_codec();directory='/'+'x'*4000
        requested=4*(len(directory)+1)*(128+3)+128*2048
        codec.budget.reserve(codec.budget.limit-requested+1)
        used=codec.budget.used
        with mock.patch.object(m,'Path',side_effect=AssertionError('No path materialization')),mock.patch.object(m.os,'scandir',side_effect=AssertionError('No filesystem enumeration')):
            with self.assertRaises(ValueError):codec._guard(lambda:m._scan(directory,codec,None))
        self.assertEqual(codec.budget.used,used);self.assertTrue(codec.budget.failed)

    def test_direntry_timestamp_semantics_do_not_replace_lstat_baseline(self):
        with tempfile.TemporaryDirectory() as directory:
            authority=self.fixture(directory);codec=resource.create_resource_codec();original=m.os.scandir;case=self
            class Entry:
                def __init__(self,entry):self.entry=entry;self.name=entry.name
                def stat(self,**options):
                    case.assertEqual(options,{'follow_symlinks':False})
                    info=self.entry.stat(**options)
                    values={key:getattr(info,key) for key in dir(info) if key.startswith('st_')}
                    values['st_ctime_ns']=info.st_ctime_ns+123456
                    return SimpleNamespace(**values)
            class Entries:
                def __init__(self):self.entries=original(directory)
                def __enter__(self):return self
                def __exit__(self,*args):self.entries.close()
                def __next__(self):return Entry(next(self.entries))
            with mock.patch.object(m.os,'scandir',side_effect=lambda path:Entries()):
                snapshot=m.inspect_graph_inventory(authority,codec)
                self.assertIs(m.recheck_graph_inventory(snapshot,codec),snapshot)

if __name__=='__main__':unittest.main()
