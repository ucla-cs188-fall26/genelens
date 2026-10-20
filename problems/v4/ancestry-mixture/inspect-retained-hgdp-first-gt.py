"""Local-only inspection of one already retained public BGZF prefix. No network."""
import argparse
import hashlib
import importlib.util
import json
import os
import re
from pathlib import Path

SOURCE = Path('D:/BioLens-Verification-Archive/gnomad-chr22-range-pilot-v2')
AUDITS = Path('D:/BioLens-Verification-Archive/audits')
MANIFEST_SHA = '9a0a40c987f375cbcedb66ea035af1e9a415102f5a3019e257da20ec64969506'
PREFIX_SHA = '54909c744a16b16e56d40bdb5dd737544c95d5d118ac120d268d6b20dfc33c45'
REQUESTED = ['HGDP00855']  # Exact literal query, never an inferred alias/donor map.
DEFAULT_PROFILE = 'historical-HGDP00855'
CANONICAL_PROFILE = 'canonical51'
METADATA = Path('D:/BioLens-Verification-Archive/gnomad-sample-metadata-nested-v1/interpretation.json')
METADATA_BYTES = 68627
METADATA_SHA = '7b4100134da7e846bfd342f81e0567574acfa20293fb860c70dbc9cb402e5204'
METADATA_SCHEMA = 'biolens-local-metadata-interpretation/1'
# Exact reviewed JS authority, unchanged except the two literal Git/Windows EOL
# representations. No normalization, arbitrary code evaluation, or Node process.
AUTHORITY_PINS = {6944: 'eaf083f4dafce72d53f83deaf2c0ae3fce48b267edf422182f67acb556354031',
                  7034: '3807068580375df80d2d1604339cd1e2045693b05c35b2cff331df603c29737c'}


def unique_object(pairs):
    value = {}
    for key, item in pairs:
        if key in value:
            raise ValueError('Duplicate metadata JSON key')
        value[key] = item
    return value


def authority_rows(raw):
    """Pure bounded literal inventory parse; caller separately verifies raw pin."""
    if type(raw) is not bytes or len(raw) > 16384:
        raise ValueError('Request-plan authority byte bound')
    text = raw.decode('utf-8', errors='strict')
    matches = re.findall(r'^const groups=\{\r?\n(.*?)^\};', text, re.M | re.S)
    if len(matches) != 1:
        raise ValueError('Exact request-plan inventory required')
    rows = {}
    populations = set()
    for line in matches[0].splitlines():
        match = re.fullmatch(r"  ([A-Za-z]+):(\['[A-Za-z0-9_-]+'(?:,'[A-Za-z0-9_-]+')*\]),", line)
        if not match or match[1] in populations:
            raise ValueError('Invalid request-plan population inventory')
        population = match[1]
        populations.add(population)
        for sample in json.loads(match[2].replace("'", '"')):
            if sample in rows:
                raise ValueError('Duplicate request-plan source ID')
            rows[sample] = {'project': 'HGDP', 'population': population, 'geneticRegion': 'AMR'}
    if populations != {'Colombian', 'Surui', 'Maya', 'Karitiana', 'Pima'} or len(rows) != 62:
        raise ValueError('Exact reviewed request-plan membership required')
    return rows


def canonical51(metadata, expected):
    """Metadata membership only: never alias resolution or donor acceptance."""
    if type(metadata) is not dict or metadata.get('schema') != METADATA_SCHEMA:
        raise ValueError('Candidate metadata schema mismatch')
    candidates = metadata.get('candidateRows')
    if type(candidates) is not list or len(candidates) != 62 or len(expected) != 62:
        raise ValueError('Exact 62 candidate metadata rows required')
    seen, selected = set(), []
    for row in candidates:
        if type(row) is not dict or type(row.get('sourceSampleId')) is not str:
            raise ValueError('Invalid candidate metadata row')
        sample = row['sourceSampleId']
        if sample in seen or sample not in expected:
            raise ValueError('Candidate metadata membership mismatch')
        seen.add(sample)
        if any(row.get(key) != expected[sample][key] for key in ('project', 'population', 'geneticRegion')):
            raise ValueError('Candidate metadata label mismatch')
        if re.fullmatch(r'HGDP[0-9]{5}', sample):
            selected.append(sample)
    if len(selected) != 51 or seen != set(expected):
        raise ValueError('Exact canonical51 membership required')
    return sorted(selected)


def request_profile(profile):
    if profile == DEFAULT_PROFILE:
        return list(REQUESTED), None, None
    if profile != CANONICAL_PROFILE:
        raise ValueError('Unknown exact request profile')
    authority_path = literal_path(Path(__file__).with_name('igsr-candidate-request-plan.mjs'))
    authority_size = authority_path.stat().st_size
    if authority_size not in AUTHORITY_PINS:
        raise ValueError('Request-plan authority size mismatch')
    authority_sha = AUTHORITY_PINS[authority_size]
    expected = authority_rows(read_pinned(authority_path, authority_sha, 16384, authority_size))
    metadata_raw = read_pinned(METADATA, METADATA_SHA, METADATA_BYTES, METADATA_BYTES)
    metadata = json.loads(metadata_raw.decode('utf-8', errors='strict'), object_pairs_hook=unique_object)
    requested = canonical51(metadata, expected)
    return requested, {'path': str(METADATA), 'bytes': METADATA_BYTES, 'sha256': METADATA_SHA, 'schema': METADATA_SCHEMA}, {'path': str(authority_path), 'bytes': authority_size, 'sha256': authority_sha}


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


def inspect_local(output, profile=DEFAULT_PROFILE):
    if profile not in (DEFAULT_PROFILE, CANONICAL_PROFILE):
        raise ValueError('Unknown exact request profile')
    output = literal_path(Path(output))
    if not output.is_absolute() or output.suffix != '.json' or output.exists() or not output.parent.is_dir() or not output.resolve().is_relative_to(AUDITS.resolve()):
        raise ValueError('Fresh explicit JSON output beneath existing audit directory required')
    requested, metadata_pin, authority_pin = request_profile(profile)
    manifest = read_pinned(SOURCE / 'manifest.json', MANIFEST_SHA, 1024 * 1024)
    json.loads(manifest)  # Syntax plus exact original bytes; not assembly certification.
    prefix = read_pinned(SOURCE / 'stored-range-0.bin', PREFIX_SHA, 65536, 65536)
    parser_path = Path(__file__).with_name('hgdp-gt-prefix.py')
    spec = importlib.util.spec_from_file_location('retained_hgdp_parser', parser_path)
    parser = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(parser)
    result = parser.inspect_prefix(prefix, requested, source_assembly='GRCh38', stored_sha256=PREFIX_SHA)
    receipt = {
        'schema': 'biolens-retained-hgdp-first-gt-inspection/1',
        'manifestSha256': MANIFEST_SHA, 'prefixSha256': PREFIX_SHA,
        'prefixBytes': len(prefix), 'parserSha256': hashlib.sha256(parser_path.read_bytes()).hexdigest(),
        'requestProfile': profile, 'requestedExactIds': requested, 'sourceIdMapping': None,
        'candidateMetadata': metadata_pin, 'requestPlanAuthority': authority_pin,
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
    arguments.add_argument('--request-profile', choices=[DEFAULT_PROFILE, CANONICAL_PROFILE], default=DEFAULT_PROFILE)
    args = arguments.parse_args()
    receipt_sha, result = inspect_local(args.output, args.request_profile)
    print(json.dumps({'receiptSha256': receipt_sha, 'status': result['status'],
                      'recordsParsed': result['recordsParsed'],
                      'missingRequestedIds': result['missingRequestedIds'],
                      'scientificAcceptance': False}, sort_keys=True))
