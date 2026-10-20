"""Local-only inspection of one already retained public BGZF prefix. No network."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path

SOURCE = Path('D:/BioLens-Verification-Archive/gnomad-chr22-range-pilot-v2')
AUDITS = Path('D:/BioLens-Verification-Archive/audits')
MANIFEST_SHA = '9a0a40c987f375cbcedb66ea035af1e9a415102f5a3019e257da20ec64969506'
PREFIX_SHA = '54909c744a16b16e56d40bdb5dd737544c95d5d118ac120d268d6b20dfc33c45'
REQUESTED = ['HGDP00855']  # Exact literal query, never an inferred alias/donor map.


def literal_path(path):
    for ancestor in (path, *path.parents):
        if ancestor.exists() and (ancestor.is_symlink() or getattr(ancestor.stat(), 'st_file_attributes', 0) & 0x400):
            raise ValueError('Reparse evidence paths are not supported')
    return path


def read_pinned(path, expected_sha, limit, exact_size=None):
    literal_path(path)
    size = path.stat().st_size
    if size > limit or (exact_size is not None and size != exact_size):
        raise ValueError('Retained source byte bound mismatch')
    with path.open('rb') as source:
        raw = source.read(limit + 1)
    if len(raw) > limit or len(raw) != size or hashlib.sha256(raw).hexdigest() != expected_sha:
        raise ValueError('Retained source byte pin mismatch')
    return raw


def publish(path, value):
    literal_path(path)
    raw = json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False).encode('utf-8')
    if len(raw) > 1024 * 1024:
        raise ValueError('Inspection receipt byte bound')
    with path.open('xb') as target:
        if target.write(raw) != len(raw):
            raise OSError('Short exclusive inspection receipt')
        target.flush()
        os.fsync(target.fileno())
    return hashlib.sha256(raw).hexdigest()


def inspect_local(output):
    output = literal_path(Path(output))
    if not output.is_absolute() or output.suffix != '.json' or output.exists() or not output.parent.is_dir() or not output.resolve().is_relative_to(AUDITS.resolve()):
        raise ValueError('Fresh explicit JSON output beneath existing audit directory required')
    manifest = read_pinned(SOURCE / 'manifest.json', MANIFEST_SHA, 1024 * 1024)
    json.loads(manifest)  # Syntax plus exact original bytes; not assembly certification.
    prefix = read_pinned(SOURCE / 'stored-range-0.bin', PREFIX_SHA, 65536, 65536)
    parser_path = Path(__file__).with_name('hgdp-gt-prefix.py')
    spec = importlib.util.spec_from_file_location('retained_hgdp_parser', parser_path)
    parser = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(parser)
    result = parser.inspect_prefix(prefix, REQUESTED, source_assembly='GRCh38', stored_sha256=PREFIX_SHA)
    receipt = {
        'schema': 'biolens-retained-hgdp-first-gt-inspection/1',
        'manifestSha256': MANIFEST_SHA, 'prefixSha256': PREFIX_SHA,
        'prefixBytes': len(prefix), 'parserSha256': hashlib.sha256(parser_path.read_bytes()).hexdigest(),
        'requestedExactIds': REQUESTED, 'sourceIdMapping': None,
        'networkRequests': 0, 'newAcquisition': False, 'scientificAcceptance': False,
        'limitations': ['Only first complete row inspected; no full-VCF validation.',
                        'Assembly caller-declared/unverified; no liftover or marker join.',
                        'No donor independence, eligibility, model fit or ancestry inference.'],
        'inspection': result,
    }
    return publish(output, receipt), result


if __name__ == '__main__':
    arguments = argparse.ArgumentParser(description=__doc__)
    arguments.add_argument('--output', required=True)
    args = arguments.parse_args()
    receipt_sha, result = inspect_local(args.output)
    print(json.dumps({'receiptSha256': receipt_sha, 'status': result['status'],
                      'recordsParsed': result['recordsParsed'],
                      'missingRequestedIds': result['missingRequestedIds'],
                      'scientificAcceptance': False}, sort_keys=True))
