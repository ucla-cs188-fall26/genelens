"""Synthetic temporary files only. No retained datasets or executing entry."""
import hashlib
import importlib.util
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest import mock

def load(name,alias):
    spec=importlib.util.spec_from_file_location(alias,Path(__file__).with_name(name));module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
resource=load('standard-json-resource-v2.py','reader_resource_loader').canonical_resource_module()
m=load('standard-json-v2-pinned-reader.py','pinned_reader')
def pin(raw):return {'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}
def cloned(info,**changes):
    values={key:getattr(info,key) for key in dir(info) if key.startswith('st_')};values.update(changes);return SimpleNamespace(**values)


class PinnedReaderTests(unittest.TestCase):
    def codec(self,**options):return resource.create_resource_codec(resource.LogicalBufferBudget(resource.PROFILE,**options))

    def test_exact_immutable_read_hash_accounting_and_fd_cleanup(self):
        for raw in [b'',b'SIMULATED metadata']:
            with tempfile.TemporaryDirectory() as directory:
                path=Path(directory)/'input';path.write_bytes(raw);codec=self.codec()
                with mock.patch.object(m.os,'close',wraps=m.os.close) as close:
                    result=m.read_pinned_bytes(str(path),pin(raw),codec)
                self.assertEqual(result,raw);self.assertIs(type(result),bytes);self.assertEqual(close.call_count,1)
                self.assertEqual((codec.budget.used,codec.budget.secondary_used),(len(raw)+1+64,64))

    def test_budget_exhaustion_before_open_and_hash_failure_close(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'input';raw=b'SIMULATED';path.write_bytes(raw);codec=self.codec(limit=len(raw))
            with mock.patch.object(m.os,'open',side_effect=AssertionError('must not open')) as opened:
                with self.assertRaises(ValueError):m.read_pinned_bytes(str(path),pin(raw),codec)
                opened.assert_not_called()
            self.assertTrue(codec.budget.failed)
            codec=self.codec()
            with mock.patch.object(m.os,'close',wraps=m.os.close) as close:
                with self.assertRaisesRegex(ValueError,'SHA256'):m.read_pinned_bytes(str(path),{'bytes':len(raw),'sha256':'0'*64},codec)
                self.assertEqual(close.call_count,1)
            self.assertTrue(codec.budget.failed)

    def test_short_extra_and_growth_reads_fail_no_retry_and_close(self):
        for mode in ['short','extra','growth']:
            with tempfile.TemporaryDirectory() as directory:
                path=Path(directory)/'input';raw=b'SIMULATED';path.write_bytes(raw);codec=self.codec()
                def observe(stage):
                    if mode=='growth' and stage=='before-read':
                        with path.open('ab') as stream:stream.write(b'growth')
                actual=m.os.read
                with mock.patch.object(m.os,'read',side_effect=(lambda fd,count:actual(fd,count)) if mode=='growth' else (lambda fd,count:raw[:-1] if mode=='short' else raw+b'x')) as read,mock.patch.object(m.os,'close',wraps=m.os.close) as close:
                    with self.assertRaisesRegex(ValueError,'Short or extra'):m.read_pinned_bytes(str(path),pin(raw),codec,observe=observe)
                    self.assertEqual(read.call_count,1);self.assertEqual(close.call_count,1)
                self.assertTrue(codec.budget.failed)

    def test_windows_cross_method_ctime_difference_allowed_own_method_change_rejected(self):
        for changing in [False,True]:
            with tempfile.TemporaryDirectory() as directory:
                path=Path(directory)/'input';raw=b'SIMULATED';path.write_bytes(raw);codec=self.codec();calls=0;actual=m.os.fstat
                def fstat(fd):
                    nonlocal calls
                    calls+=1;return cloned(actual(fd),st_ctime_ns=100+(1 if changing and calls>1 else 0))
                with mock.patch.object(m.os,'fstat',side_effect=fstat),mock.patch.object(m.os,'close',wraps=m.os.close) as close:
                    if changing:
                        with self.assertRaisesRegex(ValueError,'changed'):m.read_pinned_bytes(str(path),pin(raw),codec)
                    else:self.assertEqual(m.read_pinned_bytes(str(path),pin(raw),codec),raw)
                    self.assertEqual(close.call_count,1)
                self.assertEqual(codec.budget.failed,changing)

    def test_path_own_ctime_and_ancestor_identity_replacements_rejected(self):
        for mode in ['file','ancestor']:
            with tempfile.TemporaryDirectory() as directory:
                path=Path(directory)/'input';raw=b'SIMULATED';path.write_bytes(raw);codec=self.codec();counts={};actual=m.Path.lstat
                def lstat(current):
                    info=actual(current);key=str(current);counts[key]=counts.get(key,0)+1
                    target=path if mode=='file' else path.parent
                    return cloned(info,st_ctime_ns=info.st_ctime_ns+1) if current==target and counts[key]>1 else info
                with mock.patch.object(m.Path,'lstat',lstat),mock.patch.object(m.os,'close',wraps=m.os.close) as close:
                    with self.assertRaisesRegex(ValueError,'changed'):m.read_pinned_bytes(str(path),pin(raw),codec)
                    self.assertEqual(close.call_count,1)
                self.assertTrue(codec.budget.failed)

    def test_reparse_ancestor_and_invalid_path_pin_rejected_before_open(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'input';raw=b'SIMULATED';path.write_bytes(raw);actual=m.Path.lstat
            def lstat(current):
                info=actual(current);return cloned(info,st_file_attributes=1024) if current==path.parent else info
            codec=self.codec()
            with mock.patch.object(m.Path,'lstat',lstat),mock.patch.object(m.os,'open',side_effect=AssertionError('must not open')):
                with self.assertRaises(ValueError):m.read_pinned_bytes(str(path),pin(raw),codec)
            self.assertTrue(codec.budget.failed)
            for candidate,metadata in [('relative',pin(raw)),(str(path),{'bytes':True,'sha256':'0'*64}),(str(path),{'bytes':m.INPUT_LIMIT+1,'sha256':'0'*64})]:
                codec=self.codec()
                with mock.patch.object(m.os,'open',side_effect=AssertionError('must not open')):
                    with self.assertRaises(ValueError):m.read_pinned_bytes(candidate,metadata,codec)
                self.assertTrue(codec.budget.failed)

    def test_cleanup_failure_preserves_primary_and_is_not_certified(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'input';raw=b'SIMULATED';path.write_bytes(raw);codec=self.codec();actual=m.os.close
            def close(fd):actual(fd);raise OSError('injected close-report failure')
            with mock.patch.object(m.os,'close',side_effect=close):
                with self.assertRaisesRegex(ValueError,'SHA256') as caught:m.read_pinned_bytes(str(path),{'bytes':len(raw),'sha256':'0'*64},codec)
            self.assertTrue(any('cleanup' in note for note in caught.exception.__notes__));self.assertTrue(codec.budget.failed)


if __name__=='__main__':unittest.main()
