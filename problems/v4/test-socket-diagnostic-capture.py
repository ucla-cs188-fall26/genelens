"""Pure mocked typed owner guards; never starts app/browser/supervisor."""
import importlib.util
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import Mock,patch
spec=importlib.util.spec_from_file_location('typed_socket_owner',Path(__file__).with_name('socket-diagnostic-capture.py'));owner=importlib.util.module_from_spec(spec);spec.loader.exec_module(owner)
class Tests(unittest.TestCase):
    def test_capacity_hold_precedes_port_process_or_attempt_creation(self):
        capture=Mock(root=Path('capture'));plan={'capacity':None}
        with patch.object(owner,'verified',return_value=(capture,plan,None,None)),patch.object(owner.shutil,'disk_usage',return_value=SimpleNamespace(free=675160064)),patch.object(owner,'port_clear',side_effect=AssertionError('Port IO reached')),patch.object(owner,'publish',side_effect=AssertionError('Attempt write reached')):
            with self.assertRaises(ValueError):owner.go(SimpleNamespace(capture_name='typed',plan_sha='a'*64))
    def test_inherited_diagnostic_cannot_implicitly_authorize_new_owner(self):
        with patch.object(owner,'verified',return_value=(None,{},None,None)),patch.dict(owner.os.environ,{'BIOLENS_SERVER_SOCKET_DIAGNOSTIC':'1'}),patch.object(owner,'port_clear',side_effect=AssertionError('Port IO reached')):
            with self.assertRaises(ValueError):owner.go(SimpleNamespace(capture_name='typed',plan_sha='a'*64))
    def test_exact_tool_roles_and_original_job_supervisor_are_explicit(self):
        self.assertEqual({'problems/v4/'+name for name in owner.TOOLS},owner.contract.REQUIRED_TOOLS)
        source=Path(__file__).with_name('socket-diagnostic-capture.py').read_text(encoding='utf-8')
        self.assertIn("load('native-phase-windows-job').run_owned",source);self.assertIn("'attempt-started.json'",source);self.assertNotIn('Stop-Process',source)
    def test_driver_request_uses_base_snapshot_but_separate_output_and_current_pinned_roles(self):
        target=SimpleNamespace(root=Path('new-output'));base=SimpleNamespace(root=Path('immutable-base'));plan={'toolPins':{'problems/v4/socket-diagnostic-driver.js':{'sha256':'a'*64}}};original={'caseFiles':['e2e/original.js']}
        request=owner.driver_request(target,plan,base,original)
        self.assertEqual(request['output'],str(target.root));self.assertEqual(request['snapshot'],str(base.root/'snapshot'));self.assertEqual(request['bootstrap'],str(base.root/'snapshot/problems/v4/private-socket-server-bootstrap.js'));self.assertEqual(request['caseFiles'],original['caseFiles']);self.assertFalse(request['acceptance']);self.assertEqual(request['pins'][0]['sha256'],'a'*64)
    def test_admitted_buffer_is_hash_checked_not_an_unverified_second_read(self):
        raw=b'complete\n';path=Mock();state=SimpleNamespace(st_size=len(raw),st_mtime_ns=1,st_dev=2,st_ino=3);path.stat.return_value=state
        from unittest.mock import MagicMock
        stream=MagicMock();stream.__enter__.return_value.read.return_value=raw;path.open.return_value=stream;capture=Mock();capture.safe.return_value=path
        pin={'retainedBytes':len(raw),'retainedSha256':owner.contract.sha(raw)};self.assertEqual(owner.read_pinned_stream(capture,path,pin,100),raw)
        with self.assertRaises(ValueError):owner.read_pinned_stream(capture,path,{**pin,'retainedSha256':'a'*64},100)
if __name__=='__main__':unittest.main()
