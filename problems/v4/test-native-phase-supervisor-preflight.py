"""Pure guards/identity contract only. No real child, DLL, job or filesystem IO."""
import importlib.util
import pathlib
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('benign_fixture',pathlib.Path(__file__).with_name('native-phase-supervisor-preflight.py'))
harness=importlib.util.module_from_spec(spec);spec.loader.exec_module(harness)

class Tests(unittest.TestCase):
    def test_stdlib_children_require_absolute_base_executable_not_venv_redirector(self):
        with patch.object(harness.sys,'_base_executable',None):
            with self.assertRaises(ValueError):harness.direct_benign_python()
        with patch.object(harness.sys,'_base_executable','relative-python.exe'):
            with self.assertRaises(ValueError):harness.direct_benign_python()
        absolute=str(pathlib.Path.cwd()/'fixture-base-python.exe')
        with patch.object(harness.sys,'_base_executable',absolute):self.assertEqual(harness.direct_benign_python(),absolute)
        self.assertTrue(str(harness.DEST).endswith('native-phase-supervisor-preflight-v2'))

    def test_default_denies_before_io_load_or_spawn(self):
        with patch.object(harness,'PREFLIGHT_APPROVAL',None),patch.object(harness,'read',side_effect=AssertionError('IO')),patch.object(harness,'safe',side_effect=AssertionError('IO')),patch.object(harness,'load_supervisor',side_effect=AssertionError('Load')),patch.object(harness.subprocess,'Popen',side_effect=AssertionError('Spawn')):
            with self.assertRaises(ValueError):harness.worker()
            with self.assertRaises(ValueError):harness.main(['--preflight-once'])
        self.assertNotIn('ctypes',harness.__dict__)

    def test_stable_identity_is_literal_pid_creation_role_nonce(self):
        identity={'pid':123,'creationTimeHex':'0123456789abcdef','role':'descendant','nonce':'a'*32}
        self.assertEqual(harness.validate_identity(identity,'descendant','a'*32),identity)
        for key,value in (('pid',True),('pid',0),('creationTimeHex','0'),('nonce','b'*32),('role','sentinel')):
            with self.assertRaises(ValueError):harness.validate_identity({**identity,key:value},'descendant','a'*32)
        with self.assertRaises(ValueError):harness.validate_identity({**identity,'extra':1},'descendant','a'*32)

    def test_unsupported_native_process_handles_do_not_fall_back(self):
        with patch.object(harness.os,'name','posix'):
            with self.assertRaises(RuntimeError):harness.StableProcess(123)

    def test_fixed_source_closure_must_include_exact_existing_supervisor(self):
        with self.assertRaises(ValueError):harness.verify_sources({'sources':{}})
        with self.assertRaises(ValueError):harness.verify_sources({'sources':{
            'native-phase-supervisor-preflight.py':'a'*64,'native-phase-benign-child.py':'b'*64,
            'native-phase-windows-job.py':'0'*64}})

if __name__=='__main__':unittest.main()
