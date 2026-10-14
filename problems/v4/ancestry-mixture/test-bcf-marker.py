import importlib.util
import pathlib
import struct
import unittest
import zlib

spec = importlib.util.spec_from_file_location('bcf', pathlib.Path(__file__).with_name('bcf-marker.py'))
bcf = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bcf)


class BCFContracts(unittest.TestCase):
    def test_bgzf_crc_and_record_carry(self):
        payload = b'example record split across frames'
        def frame(data):
            compressor = zlib.compressobj(wbits=-15)
            compressed = compressor.compress(data)+compressor.flush()
            size = 18+len(compressed)+8
            return b'\x1f\x8b\x08\x04'+b'\0'*6+struct.pack('<H', 6)+b'BC'+struct.pack('<HH', 2, size-1)+compressed+struct.pack('<II', zlib.crc32(data), len(data))
        first, second = frame(payload[:10]), frame(payload[10:])
        self.assertEqual(bcf.bgzf_prefix(first+second[:-1]), payload[:10])
        self.assertEqual(bcf.bgzf_prefix(first+second), payload)
        corrupt = bytearray(first)
        corrupt[-8] ^= 1
        with self.assertRaises((ValueError, zlib.error)):
            bcf.bgzf_prefix(bytes(corrupt))
        with self.assertRaises(ValueError):
            bcf.bgzf_prefix(first+second, maximum=5)

    def test_literal_gt(self):
        self.assertEqual(bcf.dosage([2, 2], 1), 0)
        self.assertEqual(bcf.dosage([2, 5], 1), 1)
        self.assertEqual(bcf.dosage([4, 5], 1), 2)
        self.assertIsNone(bcf.dosage([0, 2], 1))
        for gt in ([2], [2, 6], [True, 2], [2., 4.]):
            with self.assertRaises(ValueError):
                bcf.dosage(gt, 1)

    def test_typed_missing_end_and_reserved(self):
        self.assertEqual(bcf.Reader(bytes([0x31, 2, 128, 129])).typed(), [2, None])
        self.assertEqual(bcf.Reader(b'\x35'+struct.pack('<3I', 0x3f000000, 0x7f800001, 0x7f800002)).typed(), [.5, None])
        for raw in (bytes([0x21, 129, 2]), bytes([0x11, 130]), b'\x15'+struct.pack('<I', 0x7fc00000), b'\x12\x01'):
            with self.assertRaises(ValueError):
                bcf.Reader(raw).typed()
        self.assertEqual(bcf.Reader(b'\xf7\x11\x0f'+b'A'*15).typed(), 'A'*15)

    def test_record_and_truncation(self):
        shared = struct.pack('<3iIHHI', 0, 10, 1, 0x7f800001, 0, 2, (1 << 24)|2)+b'\x07\x17C\x17G\x11\x00'
        individual = b'\x11\x05\x21\x02\x02\x02\x04'
        parsed = bcf.record(shared, individual, 2)
        self.assertEqual(parsed['position'], 11)
        self.assertEqual(parsed['alleles'], ['C', 'G'])
        self.assertEqual([bcf.dosage(v, 1) for v in parsed['fields'][5]['values']], [0, 1])
        with self.assertRaises(ValueError):
            bcf.record(shared, individual[:-1], 2)

    def test_csi_pseudobin_excluded(self):
        # depth0 has one data bin and pseudobin2; pseudo pair values are metadata.
        raw = b'CSI\x01'+struct.pack('<4i', 14, 0, 0, 1)+struct.pack('<i', 2)
        raw += struct.pack('<IQiQQ', 0, 10, 1, 8, 20)
        raw += struct.pack('<IQiQQ', 2, 0, 1, 999, 1111)
        chunks, matched = bcf.point_chunks(raw, 1)
        self.assertEqual(chunks, [(10, 20)])
        self.assertEqual(len(matched), 1)


if __name__ == '__main__':
    unittest.main()
