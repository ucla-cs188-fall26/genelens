"""Synthetic-only exact-file audit fixtures; author has not executed these."""
import hashlib
import importlib.util
import io
from pathlib import Path
from types import SimpleNamespace
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('file_audit', Path(__file__).with_name('audit-full-census.py'))
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


def archive_bytes(name='trace.trace', payload=b'ACGT'*100):
    output = io.BytesIO()
    with zipfile.ZipFile(output, 'w', compression=zipfile.ZIP_STORED) as archive:
        archive.writestr(name, payload)
    return output.getvalue(), payload


class FileMeterTests(unittest.TestCase):
    def stream(self, raw=b'abcdefghij'):
        meter = audit.Audit(Path.cwd(), exact_metered_file_traces=True)
        source = io.BytesIO(raw)
        return source, meter, audit.MeteredArchiveFile(source, len(raw), meter.consume, meter.can_read)

    def test_holes_overlaps_repeated_reads_and_digest_original_order(self):
        source, meter, stream = self.stream()
        with stream:
            stream.seek(4);self.assertEqual(stream.read(3), b'efg')
            stream.seek(1);self.assertEqual(stream.read(2), b'bc')
            stream.seek(2);self.assertEqual(stream.read(4), b'cdef')
            self.assertEqual(stream.coverage, [(1, 7)])
            stream.seek(4);self.assertEqual(stream.read(3), b'efg')
            self.assertEqual(meter.read_bytes, 12)
            self.assertEqual(stream.complete_digest(), hashlib.sha256(b'abcdefghij').hexdigest())
            self.assertEqual(meter.read_bytes, 16)  # Only four uncovered bytes.
            self.assertEqual(stream.coverage, [(0, 10)])
        self.assertIsNone(stream.image);self.assertIsNone(stream.source)
        for call in [lambda:stream.read(), lambda:stream.seek(0), stream.tell, stream.complete_digest]:
            with self.assertRaisesRegex(ValueError, 'closed'):call()
        self.assertFalse(source.closed)  # Caller retains descriptor lifetime.

    def test_seek_past_eof_and_budget_denial_preserve_position(self):
        source, meter, stream = self.stream()
        with stream:
            stream.seek(10**100);self.assertEqual(stream.read(), b'');self.assertEqual(meter.read_bytes, 0)
            stream.seek(-3, 2);self.assertEqual(stream.read(2), b'hi')
            with patch.object(audit, 'GLOBAL_READ_CAP', 2),self.assertRaisesRegex(ValueError, 'Global'):stream.read(1)
            self.assertEqual(stream.tell(), 9);self.assertEqual(meter.read_bytes, 2)
            for args in [(-1,), (0, 99)]:
                with self.assertRaises(ValueError):stream.seek(*args)

    def test_truncation_growth_and_inconsistent_overlap_are_rejected_and_charged(self):
        for problem in ['truncate','grow','overlap']:
            source, meter, stream = self.stream()
            with stream, self.subTest(problem=problem):
                stream.read(3)
                if problem=='truncate':
                    source.truncate(5);stream.seek(3)
                    with self.assertRaisesRegex(ValueError, 'shrank'):stream.read(7)
                    self.assertEqual(meter.read_bytes, 5)
                elif problem=='grow':
                    source.seek(10);source.write(b'x')
                    with self.assertRaisesRegex(ValueError, 'grew'):stream.complete_digest()
                    self.assertEqual(meter.read_bytes, 11)
                else:
                    source.seek(1);source.write(b'X');stream.seek(1)
                    with self.assertRaisesRegex(ValueError, 'overlapping'):stream.read(1)
                    self.assertEqual(meter.read_bytes, 4)

    def test_zip_crc_sha_and_exact_actual_read_accounting(self):
        raw, payload = archive_bytes()
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/'trace.zip';path.write_bytes(raw)
            meter=audit.Audit(folder,exact_metered_file_traces=True);meter.begin_partition()
            returned=[]
            original=audit.MeteredArchiveFile.read
            def observed(stream,size=-1):
                result=original(stream,size);returned.append(len(result));return result
            with patch.object(audit.MeteredArchiveFile,'read',observed):receipt=meter.exact_file_trace(path)
            self.assertEqual(receipt,{'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()})
            self.assertEqual(meter.read_bytes,sum(returned)+len(payload))
            self.assertEqual(meter.part_read_bytes,meter.read_bytes)
            self.assertEqual(meter.expanded_bytes,len(payload));self.assertEqual(meter.zip_entries,1)
            self.assertGreaterEqual(sum(returned),len(raw))

    def test_crc_names_and_expansion_caps_use_unchanged_validator(self):
        raw,payload=archive_bytes();bad=bytearray(raw);bad[raw.index(payload)]^=1
        for name,value,error in [('crc',bad,zipfile.BadZipFile),('name',archive_bytes('../bad')[0],ValueError)]:
            with tempfile.TemporaryDirectory() as folder,self.subTest(name=name):
                path=Path(folder)/'trace.zip';path.write_bytes(value)
                with self.assertRaises(error):audit.Audit(folder,exact_metered_file_traces=True).exact_file_trace(path)
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/'trace.zip';path.write_bytes(raw)
            with patch.object(audit,'GLOBAL_EXPANDED_CAP',len(payload)-1),self.assertRaisesRegex(ValueError,'Prospective expansion'):
                audit.Audit(folder,exact_metered_file_traces=True).exact_file_trace(path)

    def test_global_partition_trace_caps_and_modes_remain_fail_closed(self):
        with self.assertRaisesRegex(ValueError,'one exact'):audit.Audit(Path.cwd(),True,True)
        self.assertFalse(audit.Audit(Path.cwd()).exact_metered_file_traces)
        for cap in ['GLOBAL_READ_CAP','PARTITION_CAP']:
            source,meter,stream=self.stream();meter.begin_partition()
            with stream,patch.object(audit,cap,2),self.assertRaises(ValueError):stream.read(3)
            self.assertEqual(meter.read_bytes,0)
        with patch.object(audit,'TRACE_CAP',2),self.assertRaises(ValueError):self.stream()

    def test_metadata_mutation_and_growth_after_crc_rejected(self):
        raw,_=archive_bytes()
        for mutate in ['growth','same_size']:
            with tempfile.TemporaryDirectory() as folder,self.subTest(mutate=mutate):
                path=Path(folder)/'trace.zip';path.write_bytes(raw)
                meter=audit.Audit(folder,exact_metered_file_traces=True);original=meter.validate_members
                def changed(archive):
                    original(archive)
                    if mutate=='growth':
                        with path.open('ab') as output:output.write(b'x')
                    else:
                        info=path.stat();audit.os.utime(path,ns=(info.st_atime_ns,info.st_mtime_ns+1000000))
                with patch.object(meter,'validate_members',changed),self.assertRaisesRegex(ValueError,'grew|changed during file'):
                    meter.exact_file_trace(path)

    def test_duplicate_members_rejected_and_default_buffer_mode_unchanged(self):
        import warnings
        target=io.BytesIO()
        with warnings.catch_warnings():
            warnings.simplefilter('ignore',UserWarning)
            with zipfile.ZipFile(target,'w') as archive:
                archive.writestr('same',b'a');archive.writestr('same',b'b')
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/'trace.zip';path.write_bytes(target.getvalue())
            with self.assertRaisesRegex(ValueError,'Duplicate ZIP'):audit.Audit(folder,exact_metered_file_traces=True).exact_file_trace(path)
        self.assertTrue(audit.Audit(Path.cwd(),True).exact_metered_traces)

    def test_descriptor_ctime_has_own_exact_baseline_and_late_change_rejects(self):
        raw,_=archive_bytes();original=audit.os.fstat
        for late_change in [False,True]:
            with tempfile.TemporaryDirectory() as folder,self.subTest(late_change=late_change):
                path=Path(folder)/'trace.zip';path.write_bytes(raw);calls=0
                def descriptor(fd):
                    nonlocal calls
                    calls+=1;info=original(fd)
                    values={key:getattr(info,key) for key in ('st_dev','st_ino','st_size','st_mtime_ns','st_ctime_ns')}
                    if hasattr(info,'st_birthtime_ns'):values['st_birthtime_ns']=info.st_birthtime_ns
                    values['st_ctime_ns']+=1001+(1 if late_change and calls>1 else 0)
                    return SimpleNamespace(**values)
                with patch.object(audit.os,'fstat',descriptor):
                    if late_change:
                        with self.assertRaisesRegex(ValueError,'changed during file'):audit.Audit(folder,exact_metered_file_traces=True).exact_file_trace(path)
                    else:self.assertEqual(audit.Audit(folder,exact_metered_file_traces=True).exact_file_trace(path)['sha256'],hashlib.sha256(raw).hexdigest())

    def test_explicit_five_gib_only_changes_instance_global_expansion(self):
        raw,payload=archive_bytes(payload=b'ACGT')
        for approved in [False,True]:
            meter=audit.Audit(Path.cwd(),approved_expanded_cap_5gib=approved);meter.begin_partition();meter.expanded_bytes=4*1024**3-1
            with zipfile.ZipFile(io.BytesIO(raw)) as archive:
                if approved:
                    meter.validate_members(archive);self.assertEqual(meter.expanded_bytes,4*1024**3+3)
                else:
                    with self.assertRaisesRegex(ValueError,'Prospective expansion'):meter.validate_members(archive)
            self.assertEqual(meter.expanded_cap,(5 if approved else 4)*1024**3)
            self.assertFalse(meter.exact_metered_traces);self.assertFalse(meter.exact_metered_file_traces)
        self.assertEqual(audit.GLOBAL_EXPANDED_CAP,4*1024**3)
        self.assertEqual(audit.Audit(Path.cwd()).expanded_cap,4*1024**3,'No global mutation or inherited approval')
        with self.assertRaises(ValueError):audit.Audit(Path.cwd(),approved_expanded_cap_5gib=1)

    def test_approved_expansion_still_rejects_above_five_and_partition_two_and_read_eight(self):
        raw,_=archive_bytes(payload=b'ACGT')
        for kind in ['global','partition','read']:
            meter=audit.Audit(Path.cwd(),approved_expanded_cap_5gib=True);meter.begin_partition()
            if kind=='global':meter.expanded_bytes=5*1024**3-1
            elif kind=='partition':meter.part_expanded_bytes=2*1024**3-1
            else:meter.read_bytes=8*1024**3-1
            with zipfile.ZipFile(io.BytesIO(raw)) as archive,self.assertRaises(ValueError):meter.validate_members(archive)
            self.assertEqual(meter.expanded_bytes,5*1024**3-1 if kind=='global' else 0)
        self.assertEqual(audit.PARTITION_CAP,2*1024**3);self.assertEqual(audit.GLOBAL_READ_CAP,8*1024**3);self.assertEqual(audit.TRACE_CAP,256*1024**2)

    def test_output_reports_explicit_authority_and_budget_without_switching_trace_method(self):
        for approved in [False,True]:
            progress={}
            with patch.object(audit.Audit,'digest',side_effect=ValueError('stop before synthetic IO')),self.assertRaisesRegex(ValueError,'stop before'):
                audit.audit_capture('synthetic','a'*40,'b'*64,1,1,progress,approved_expanded_cap_5gib=approved)
            self.assertEqual(progress['expandedBudgetBytes'],(5 if approved else 4)*1024**3)
            self.assertIs(progress['approvedExpandedCap5GiB'],approved)
            self.assertEqual(progress['traceReadMethod'],'conservative-reservation-v1')
            self.assertIn('separately recorded audit' if approved else 'Original default 4 GiB',progress['expandedBudgetAuthority'])


if __name__=='__main__':unittest.main()
