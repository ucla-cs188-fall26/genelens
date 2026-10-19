"""Explicit synthetic-local metadata probe; never opens captures or runs audit."""
import json
import os
from pathlib import Path
import tempfile


def fields(info):
    names = ('st_dev', 'st_ino', 'st_size', 'st_mtime_ns', 'st_ctime_ns', 'st_birthtime_ns')
    return {name: getattr(info, name, None) for name in names}


def main():
    observations = []
    with tempfile.TemporaryDirectory(prefix='trace-identity-probe-') as folder:
        path = Path(folder) / 'synthetic.zip'
        path.write_bytes(b'SIMULATED_METADATA_PROBE')
        for ordinal in range(12):
            before = path.stat()
            with path.open('rb', buffering=0) as stream:
                opened = os.fstat(stream.fileno())
                after = path.stat()
                stream.read(1)
                post_read = os.fstat(stream.fileno())
            observations.append({'ordinal': ordinal, 'pathBefore': fields(before),
                                 'fdOpen': fields(opened), 'pathAfter': fields(after),
                                 'fdAfterRead': fields(post_read)})
    print(json.dumps({'scope': 'synthetic local temp file only', 'observations': observations}, indent=2))


if __name__ == '__main__':
    main()
