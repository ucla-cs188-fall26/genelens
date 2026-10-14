import importlib.util
import pathlib
import struct
import unittest
import zlib

spec=importlib.util.spec_from_file_location('stream',pathlib.Path(__file__).with_name('sgdp-stream.py'))
stream=importlib.util.module_from_spec(spec)
spec.loader.exec_module(stream)


def frame(raw):
    compressor=zlib.compressobj(wbits=-15)
    body=compressor.compress(raw)+compressor.flush()
    return b'\x1f\x8b\x08\x04'+b'\0'*6+struct.pack('<H',6)+b'BC'+struct.pack('<HH',2,18+len(body)+8-1)+body+struct.pack('<II',zlib.crc32(raw),len(raw))


class BoundedStreaming(unittest.TestCase):
    def test_split_frames_and_record_and_offset(self):
        shared,individual=b's'*24,b'i'*100
        record=struct.pack('<II',24,100)+shared+individual
        first=frame(b'offset'+record[:30])
        second=frame(record[30:]+record)
        raw=first+second
        rows=list(stream.records([raw[:11],raw[11:len(first)+2],raw[len(first)+2:]],skip=6))
        self.assertEqual(rows,[(shared,individual)]*2)
        self.assertEqual(list(stream.records([first+second[:-1]],skip=6)),[])

    def test_corruption_and_census_caps(self):
        record=struct.pack('<II',24,0)+b's'*24
        raw=bytearray(frame(record))
        raw[-8]^=1
        with self.assertRaises((ValueError,zlib.error)):
            list(stream.records([bytes(raw)]))
        with self.assertRaises(ValueError):
            list(stream.records([frame(record*2)],record_limit=1))
        with self.assertRaises(ValueError):
            list(stream.records([b'a'*1048577]))
        with self.assertRaises(ValueError):
            list(stream.records([frame(struct.pack('<II',1048577,0)+b's'*24)]))


if __name__=='__main__':
    unittest.main()
