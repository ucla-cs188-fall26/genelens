"""V2 source proposal: strict bare/quoted ETag and stored representation pins.

V1 source remains in git7e74cae; its failed capture is never reused.
"""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import urllib.parse
import urllib.request

SPEC = importlib.util.spec_from_file_location('object_resolver', Path(__file__).with_name('resolve-public-object-metadata.py'))
R = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(R)
EVIDENCE = Path('D:/BioLens-Verification-Archive/gnomad-object-metadata-v1')
OUTPUT = Path('D:/BioLens-Verification-Archive/gnomad-chr22-range-pilot-v2')
MANIFEST_SHA = '506803163a9eeed60e095a1b3457f0667aa687e1f835724eb5f167b455300928'
LIST_SHA = 'c75767bc109ae2781a49da9946521fbcf129fc861182327aaee8b4d4cbf316fa'
BUDGET = 128 * 1024
HEADER_LIMIT = 8192
WALL = 30
NAME = R.PREFIX + 'gnomad.genomes.v3.1.2.hgdp_tgp.chr22.vcf.bgz'
PINS = (
    {'name': NAME, 'size': '59465212964', 'generation': '1635563729614310',
     'etag': 'CObr8diV8fMCEAE=', 'length': 65536},
    {'name': NAME + '.tbi', 'size': '41840', 'generation': '1635563729351334',
     'etag': 'CKbl4diV8fMCEAE=', 'length': 41840},
)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def validate_evidence(manifest_raw, listing_raw):
    if sha(manifest_raw) != MANIFEST_SHA or sha(listing_raw) != LIST_SHA:
        raise ValueError('Retained metadata byte pins changed.')
    manifest, listing = json.loads(manifest_raw), json.loads(listing_raw)
    if manifest['captures'][1]['sha256'] != LIST_SHA or listing.get('nextPageToken') is not None:
        raise ValueError('Incomplete or mismatched listing evidence.')
    for pin in PINS:
        for inventory in (manifest['result']['objects'], listing['items']):
            matches = [item for item in inventory if item.get('name') == pin['name']]
            if len(matches) != 1:
                raise ValueError('Pinned object must exist exactly once.')
            obj = matches[0]
            if obj.get('bucket') != R.BUCKET or obj.get('contentEncoding') not in (None, 'identity'):
                raise ValueError('Stored representation differs from approved metadata.')
            if any(obj.get(key) != pin[key] for key in ('name', 'size', 'generation', 'etag')):
                raise ValueError('Independent object metadata pin changed.')


def request_url(pin):
    return R.BASE + '/' + urllib.parse.quote(pin['name'], safe='') + '?' + urllib.parse.urlencode({
        'alt': 'media', 'generation': pin['generation'], 'ifGenerationMatch': pin['generation']})


def transport(pin):
    if pin not in PINS:
        raise ValueError('Unapproved range object.')
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), R.NoRedirect())
    request = urllib.request.Request(request_url(pin), headers={
        'Range': f"bytes=0-{pin['length'] - 1}", 'Accept-Encoding': 'identity'})
    # urllib does not transparently gunzip. No gzip/VCF/TBI parser is used.
    return opener.open(request, timeout=10)


def single(headers, name, required=True):
    values = [value for key, value in headers if key.lower() == name.lower()]
    if len(values) != (1 if required else len(values)) or len(values) > 1:
        raise ValueError('Missing or duplicate ' + name)
    return values[0] if values else None


def validate_headers(pin, status, url, headers):
    if len(repr(headers).encode('utf-8')) > HEADER_LIMIT:
        raise ValueError('Parsed header inventory exceeds8192B.')
    if status != 206 or url != request_url(pin):
        raise ValueError('Require exact206 and unredirected URL before body.')
    expected = f"bytes 0-{pin['length'] - 1}/{pin['size']}"
    if single(headers, 'Content-Range') != expected:
        raise ValueError('Content-Range mismatch.')
    if single(headers, 'Content-Length') != str(pin['length']):
        raise ValueError('Content-Length mismatch.')
    if single(headers, 'x-goog-generation') != pin['generation']:
        raise ValueError('Generation mismatch.')
    if single(headers, 'ETag') not in (pin['etag'], '"' + pin['etag'] + '"'):
        raise ValueError('ETag mismatch.')
    if single(headers, 'x-goog-stored-content-length') != pin['size']:
        raise ValueError('Stored object length mismatch.')
    if single(headers, 'x-goog-stored-content-encoding') != 'identity':
        raise ValueError('Stored object encoding mismatch.')
    if single(headers, 'Content-Encoding', False) not in (None, 'identity'):
        raise ValueError('Unexpected content encoding.')


def collect(get=transport, observe=lambda index, headers, status: None):
    remaining = BUDGET
    results = []
    for index, pin in enumerate(PINS):
        with get(pin) as response:
            headers = list(response.headers.raw_items())
            charged = len(repr(headers).encode('utf-8'))
            if charged > HEADER_LIMIT or charged > remaining:
                raise ValueError('Header inventory outside budget; not retained.')
            remaining -= charged
            observe(index, headers, response.status)
            validate_headers(pin, response.status, response.geturl(), headers)
            if pin['length'] > remaining:
                raise ValueError('Combined body/header budget exhausted before read.')
            chunks, count = [], 0
            while count < pin['length']:
                chunk = response.read(min(16384, pin['length'] - count))
                if not chunk:
                    raise ValueError('Short range body.')
                count += len(chunk)
                remaining -= len(chunk)
                if count > pin['length'] or remaining < 0:
                    raise ValueError('Overlong range body or combined budget overflow.')
                chunks.append(chunk)
            # Reading at most one sentinel byte detects fake/malformed responses
            # beyond a declared length. Successful retained bodies total107376B.
            if response.read(1):
                raise ValueError('Overlong range body.')
            raw = b''.join(chunks)
            results.append({'pin': dict(pin), 'url': request_url(pin), 'headers': headers,
                            'status': response.status, 'sha256': sha(raw), 'raw': raw})
    return results


def read_pinned(path, limit):
    if path.lstat().st_size > limit or getattr(path.lstat(), 'st_file_attributes', 0) & 1024:
        raise ValueError('Pinned metadata file exceeds bound or is reparse.')
    with path.open('rb') as handle:
        raw = handle.read(limit + 1)
    if len(raw) > limit:
        raise ValueError('Pinned metadata file exceeds bound.')
    return raw


def worker():
    if os.name != 'nt':
        raise ValueError('Windows fixed output only.')
    for directory in (Path('D:/'), OUTPUT.parent, EVIDENCE):
        R.safe_directory(directory)
    validate_evidence(read_pinned(EVIDENCE / 'manifest.json', 256 * 1024),
                      read_pinned(EVIDENCE / 'response-1.json', 128 * 1024))
    OUTPUT.mkdir(exist_ok=False)
    R.safe_directory(OUTPUT)
    R.write_new(OUTPUT / 'failure-or-incomplete.json', R.json_bytes({'status': 'incomplete', 'wallSeconds': WALL}))
    try:
        def observe(index, headers, status):
            R.write_new(OUTPUT / f'headers-{index}.json', R.json_bytes({'status': status, 'headers': headers}))
        results = collect(observe=observe)
        for index, result in enumerate(results):
            R.write_new(OUTPUT / f'stored-range-{index}.bin', result.pop('raw'))
        R.write_new(OUTPUT / 'manifest.json', R.json_bytes({'ranges': results, 'metadataManifestSha256': MANIFEST_SHA,
                    'listingSha256': LIST_SHA, 'genotypesDecoded': False, 'indexParsed': False,
                    'sealApproved': False, 'fitApproved': False, 'transportProtocol': 'chr22-stored-range-v2',
                    'etagPolicy': 'exact metadata token bare or exactly one double-quote pair',
                    'priorAttempt': 'gnomad-chr22-range-pilot-v1 retained failed ETag representation check'}))
        R.write_new(OUTPUT / 'completed.json', R.json_bytes({'status': 'complete', 'scientificAcceptance': False}))
    except Exception as error:
        R.write_new(OUTPUT / 'failed.json', R.json_bytes({'status': 'failed', 'error': str(error)}))
        raise


def supervise():
    child = subprocess.Popen([sys.executable, '-I', '-S', '-B', str(Path(__file__).resolve()), '--worker'],
        stdin=subprocess.DEVNULL, env={**os.environ, 'BIOLENS_CHR22_RANGE_SUPERVISED': '1'},
        creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    try:
        return child.wait(timeout=WALL)
    except subprocess.TimeoutExpired:
        child.kill()
        child.wait()
        return 124


if __name__ == '__main__':
    if sys.argv[1:] == ['--worker'] and os.environ.get('BIOLENS_CHR22_RANGE_SUPERVISED') == '1':
        worker()
    elif sys.argv[1:] == ['--stored-range-pilot']:
        raise SystemExit(supervise())
    else:
        raise SystemExit('Explicit supervised --stored-range-pilot required; source is not GO.')
