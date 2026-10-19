"""Synthetic temporary ZIPs only; no captures, network, subprocess or evidence writes."""
import hashlib
import importlib.util
import io
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch
import zipfile

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('metered_audit', Path(__file__).with_name('audit-full-census.py'))
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


def synthetic_zip(payload=b'ACGT' * 4096):
    target = io.BytesIO()
    with zipfile.ZipFile(target, 'w', compression=zipfile.ZIP_STORED) as archive:
        archive.writestr('trace.trace', payload)
    return target.getvalue(), payload


class MeteredTraceTests(unittest.TestCase):
    def test_seekable_reads_charge_repeated_bytes_before_return_and_preserve_position_on_denial(self):
        meter = audit.Audit(Path.cwd())
        with audit.MeteredArchiveBuffer(b'abcdef', meter.consume) as stream:
            self.assertEqual(stream.read(3), b'abc')
            stream.seek(1)
            self.assertEqual(stream.read(3), b'bcd')
            self.assertEqual(meter.read_bytes, 6)
            with patch.object(audit, 'GLOBAL_READ_CAP', 7):
                with self.assertRaisesRegex(ValueError, 'Global'):
                    stream.read(2)
            self.assertEqual(stream.tell(), 4)
            self.assertEqual(meter.read_bytes, 6)
            stream.seek(-2, 2)
            self.assertEqual(stream.read(), b'ef')

    def test_exact_sha_and_all_actual_container_reads_plus_expansion_are_charged(self):
        raw, payload = synthetic_zip()
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'trace.zip'
            path.write_bytes(raw)
            meter = audit.Audit(folder, exact_metered_traces=True)
            meter.begin_partition()
            container_reads = []
            original = audit.MeteredArchiveBuffer.read

            def observed(stream, size=-1):
                value = original(stream, size)
                container_reads.append(len(value))
                return value

            with patch.object(audit.MeteredArchiveBuffer, 'read', observed):
                receipt = meter.exact_trace(path)
            self.assertEqual(receipt, {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()})
            self.assertEqual(meter.read_bytes, len(raw) + sum(container_reads) + len(payload))
            self.assertEqual(meter.part_read_bytes, meter.read_bytes)
            self.assertEqual(meter.expanded_bytes, len(payload))
            self.assertEqual(meter.zip_entries, 1)

    def test_default_conservative_reservations_and_separate_digest_are_unchanged(self):
        raw, payload = synthetic_zip()
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'trace.zip'
            path.write_bytes(raw)
            meter = audit.Audit(folder)
            self.assertFalse(meter.exact_metered_traces)
            meter.crc(path)
            self.assertEqual(meter.read_bytes, 2 * len(raw) + len(payload))
            self.assertEqual(meter.digest(path), hashlib.sha256(raw).hexdigest())
            self.assertEqual(meter.read_bytes, 3 * len(raw) + len(payload))

    def test_corrupt_member_crc_is_not_replaced_by_container_sha(self):
        raw, payload = synthetic_zip()
        changed = bytearray(raw)
        changed[raw.index(payload)] ^= 1
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'trace.zip'
            path.write_bytes(changed)
            with self.assertRaises(zipfile.BadZipFile):
                audit.Audit(folder, True).exact_trace(path)

    def test_global_partition_and_prospective_expansion_caps_remain_fail_closed(self):
        for limit in ['GLOBAL_READ_CAP', 'PARTITION_CAP']:
            meter = audit.Audit(Path.cwd(), True)
            meter.begin_partition()
            with patch.object(audit, limit, 3):
                with audit.MeteredArchiveBuffer(b'abcde', meter.consume) as stream:
                    with self.assertRaises(ValueError):
                        stream.read(4)
                    self.assertEqual(meter.read_bytes, 0)
        raw, payload = synthetic_zip()
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'trace.zip'
            path.write_bytes(raw)
            with patch.object(audit, 'GLOBAL_EXPANDED_CAP', len(payload) - 1):
                meter = audit.Audit(folder, True)
                with self.assertRaisesRegex(ValueError, 'Prospective expansion'):
                    meter.exact_trace(path)
                self.assertEqual(meter.expanded_bytes, 0)
            meter = audit.Audit(folder, True)
            meter.begin_partition()
            meter.part_expanded_bytes = audit.PARTITION_CAP - len(payload) + 1
            with self.assertRaisesRegex(ValueError, 'Prospective expansion'):
                meter.exact_trace(path)
            self.assertEqual(meter.expanded_bytes, 0)

    def test_mutation_after_member_validation_is_rejected(self):
        raw, _ = synthetic_zip()
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'trace.zip'
            path.write_bytes(raw)
            meter = audit.Audit(folder, True)
            original = meter.validate_members

            def mutate(archive):
                original(archive)
                with path.open('ab') as stream:
                    stream.write(b'changed')

            with patch.object(meter, 'validate_members', mutate):
                with self.assertRaisesRegex(ValueError, 'changed during validation'):
                    meter.exact_trace(path)

    def test_windows_different_path_fd_ctime_semantics_retain_separate_exact_baselines(self):
        raw, _ = synthetic_zip()
        original = audit.os.fstat

        def descriptor_info(fd, shift=1001):
            info = original(fd)
            value = {name: getattr(info, name) for name in
                     ('st_dev', 'st_ino', 'st_size', 'st_mtime_ns', 'st_ctime_ns')}
            if hasattr(info, 'st_birthtime_ns'):
                value['st_birthtime_ns'] = info.st_birthtime_ns
            value['st_ctime_ns'] += shift
            return SimpleNamespace(**value)

        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'trace.zip'
            path.write_bytes(raw)
            with patch.object(audit.os, 'fstat', descriptor_info):
                self.assertEqual(audit.Audit(folder, True).exact_trace(path)['sha256'], hashlib.sha256(raw).hexdigest())
            calls = 0

            def changed_descriptor(fd):
                nonlocal calls
                calls += 1
                return descriptor_info(fd, 1001 if calls < 3 else 1002)

            with patch.object(audit.os, 'fstat', changed_descriptor):
                with self.assertRaisesRegex(ValueError, 'changed during validation'):
                    audit.Audit(folder, True).exact_trace(path)

    def test_path_ctime_change_rejected_even_when_descriptor_baseline_is_unchanged(self):
        raw, _ = synthetic_zip()
        original = Path.stat
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'trace.zip'
            path.write_bytes(raw)
            calls = 0

            def changed_path(candidate, *args, **kwargs):
                nonlocal calls
                info = original(candidate, *args, **kwargs)
                if candidate != path or kwargs.get('follow_symlinks') is False:
                    return info
                calls += 1
                value = {name: getattr(info, name) for name in
                         ('st_dev', 'st_ino', 'st_size', 'st_mtime_ns', 'st_ctime_ns')}
                if hasattr(info, 'st_birthtime_ns'):
                    value['st_birthtime_ns'] = info.st_birthtime_ns
                if calls > 1:
                    value['st_ctime_ns'] += 1
                return SimpleNamespace(**value)

            with patch.object(Path, 'stat', changed_path):
                with self.assertRaisesRegex(ValueError, 'changed during acquisition'):
                    audit.Audit(folder, True).exact_trace(path)


if __name__ == '__main__':
    unittest.main()
