"""SOURCE PROPOSAL ONLY. Metadata JSON, never object media. No import-time IO."""
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

LIMIT = 1024 * 1024
WALL_SECONDS = 30
BUCKET = 'gcp-public-data--gnomad'
PREFIX = 'release/3.1.2/vcf/genomes/'
CONTROL = PREFIX + 'gnomad.genomes.v3.1.2.hgdp_1kg_subset_sample_meta.tsv.bgz'
OUTPUT = Path('D:/BioLens-Verification-Archive/gnomad-object-metadata-v1')
BASE = 'https://storage.googleapis.com/storage/v1/b/' + BUCKET + '/o'
CONTROL_URL = BASE + '/' + urllib.parse.quote(CONTROL, safe='')
LIST_URL = BASE + '?' + urllib.parse.urlencode({'prefix': PREFIX, 'maxResults': '100'})
URLS = (CONTROL_URL, LIST_URL)


def validate_url(url):
    if url not in URLS:
        raise ValueError('Only the fixed metadata JSON control/list requests are allowed.')
    parsed = urllib.parse.urlsplit(url)
    query = urllib.parse.parse_qs(parsed.query)
    if 'alt' in query or 'userProject' in query or 'pageToken' in query:
        raise ValueError('Media, requester-pays and pagination are forbidden.')


def object_record(value):
    if not isinstance(value, dict) or value.get('bucket') != BUCKET:
        raise ValueError('Unexpected bucket/object metadata.')
    name = value.get('name')
    if not isinstance(name, str) or not name.startswith(PREFIX) or len(name) > 2048:
        raise ValueError('Unexpected object name.')
    for field in ('generation', 'size'):
        if not isinstance(value.get(field), str) or not re.fullmatch(r'[0-9]{1,30}', value[field]):
            raise ValueError('Generation and size must be decimal strings, not lossy numbers.')
    if int(value['generation']) <= 0:
        raise ValueError('Invalid generation.')
    return {key: value[key] for key in ('name', 'bucket', 'size', 'generation', 'metageneration',
            'etag', 'contentType', 'contentEncoding', 'md5Hash', 'crc32c', 'updated') if key in value}


def interpret(raw_control, raw_listing):
    control = json.loads(raw_control.decode('utf-8', errors='strict'))
    listing = json.loads(raw_listing.decode('utf-8', errors='strict'))
    pinned = object_record(control)
    if pinned['name'] != CONTROL:
        raise ValueError('Control object differs from previously acquired endpoint.')
    if not isinstance(listing, dict) or not isinstance(listing.get('items', []), list):
        raise ValueError('Invalid object listing.')
    items = listing.get('items', [])
    if len(items) > 100:
        raise ValueError('Listing exceeds100 entries.')
    records = [object_record(item) for item in items]
    if len({r['name'] for r in records}) != len(records):
        raise ValueError('Duplicate object names.')
    token = listing.get('nextPageToken')
    if token is not None and (not isinstance(token, str) or not token):
        raise ValueError('Invalid nextPageToken.')
    return {'control': pinned, 'objects': records, 'listingComplete': token is None,
            'paginationFollowed': False, 'additionalPageExists': token is not None,
            'sourceManifestLinkageVerified': False, 'genotypeAccessApproved': False,
            'sealApproved': False, 'fitApproved': False}


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ValueError('Redirect rejected before following Location.')


def transport(url):
    validate_url(url)
    # Ignore proxy/auth environment and never construct credential-bearing requests.
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    request = urllib.request.Request(url, headers={'Accept': 'application/json',
                                                  'Accept-Encoding': 'identity'})
    return opener.open(request, timeout=10)


def collect(get=transport, deadline=None, observe=lambda value: None):
    """Fake transport seam; socket timeout is NOT the supervisor wall deadline."""
    deadline = time.monotonic() + WALL_SECONDS if deadline is None else deadline
    remaining = LIMIT
    captures = []
    for url in URLS:
        validate_url(url)
        if time.monotonic() >= deadline:
            raise TimeoutError('Metadata deadline exceeded.')
        with get(url) as response:
            headers = list(response.headers.raw_items())
            header_bytes = repr(headers).encode('utf-8')
            remaining -= len(header_bytes)
            if remaining < 0:
                raise ValueError('Combined response budget exceeded by headers.')
            observe({'url': url, 'status': response.status, 'headers': headers})
            if response.status != 200 or response.geturl() != url:
                raise ValueError('Non200 or redirected metadata response rejected.')
            if response.headers.get('Content-Encoding', 'identity').lower() != 'identity':
                raise ValueError('Unexpected compressed metadata JSON.')
            if 'application/json' not in response.headers.get('Content-Type', '').lower():
                raise ValueError('Expected metadata JSON content type.')
            declared = response.headers.get('Content-Length')
            if declared is not None and (not declared.isdecimal() or int(declared) > remaining):
                raise ValueError('Declared response exceeds combined budget.')
            parts = []
            count = 0
            while True:
                if time.monotonic() >= deadline:
                    raise TimeoutError('Metadata deadline exceeded.')
                chunk = response.read(min(65536, remaining + 1))
                if not chunk:
                    break
                remaining -= len(chunk)
                if remaining < 0:
                    raise ValueError('Combined response budget exceeded.')
                parts.append(chunk)
                count += len(chunk)
            if declared is not None and int(declared) != count:
                raise ValueError('Truncated metadata response.')
            raw = b''.join(parts)
            captures.append({'url': url, 'status': response.status, 'headers': headers,
                             'raw': raw, 'sha256': hashlib.sha256(raw).hexdigest()})
    return captures, interpret(captures[0]['raw'], captures[1]['raw'])


def write_new(path, data):
    with path.open('xb') as handle:
        handle.write(data)
        handle.flush()
        os.fsync(handle.fileno())


def json_bytes(value):
    return (json.dumps(value, indent=2) + '\n').encode('utf-8')


def safe_directory(path):
    info = path.lstat()
    if not stat.S_ISDIR(info.st_mode) or getattr(info, 'st_file_attributes', 0) & 1024:
        raise ValueError('Output ancestor must be an ordinary directory, no reparse point.')


def worker():
    if os.name != 'nt':
        raise ValueError('Fixed Windows research output only.')
    safe_directory(Path('D:/'))
    safe_directory(OUTPUT.parent)
    OUTPUT.mkdir(exist_ok=False)
    safe_directory(OUTPUT)
    write_new(OUTPUT / 'failure-or-incomplete.json', json_bytes({'status': 'incomplete', 'wallSeconds': WALL_SECONDS}))
    try:
        observed = []
        def observe(value):
            write_new(OUTPUT / f'headers-{len(observed)}.json', json_bytes(value))
            observed.append(value)
        captures, result = collect(observe=observe)
        for index, capture in enumerate(captures):
            write_new(OUTPUT / f'response-{index}.json', capture.pop('raw'))
        write_new(OUTPUT / 'manifest.json', json_bytes({'captures': captures, 'result': result,
                  'combinedResponseLimit': LIMIT, 'metadataOnly': True}))
        write_new(OUTPUT / 'completed.json', json_bytes({'status': 'complete', 'scientificAcceptance': False}))
    except Exception as error:
        write_new(OUTPUT / 'failed.json', json_bytes({'status': 'failed', 'error': str(error)}))
        raise


def supervise():
    # All filesystem/DNS/network/publication work occurs in this single child.
    # No shell, descendants, broad PID matching or unrelated-process termination.
    child = subprocess.Popen([sys.executable, '-I', '-S', '-B', str(Path(__file__).resolve()), '--worker'],
                             stdin=subprocess.DEVNULL, env={**os.environ, 'BIOLENS_OBJECT_METADATA_SUPERVISED': '1'},
                             creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    try:
        return child.wait(timeout=WALL_SECONDS)
    except subprocess.TimeoutExpired:
        child.kill()  # Exact Popen process handle, not a discovered/reused PID.
        child.wait()
        return 124


if __name__ == '__main__':
    if sys.argv[1:] == ['--worker']:
        if os.environ.get('BIOLENS_OBJECT_METADATA_SUPERVISED') != '1':
            raise SystemExit('Worker requires exact-handle supervisor.')
        worker()
    elif sys.argv[1:] == ['--metadata-only']:
        raise SystemExit(supervise())
    else:
        raise SystemExit('Explicit --metadata-only required; source proposal is not execution approval.')
