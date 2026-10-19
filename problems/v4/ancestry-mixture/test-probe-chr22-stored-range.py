"""Pure fixtures, no network/process launch. Source proposal, not run."""
import importlib.util
import io
import json
from email.message import Message
from pathlib import Path
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('probe', Path(__file__).with_name('probe-chr22-stored-range.py'))
p = importlib.util.module_from_spec(spec)
spec.loader.exec_module(p)


class Response(io.BytesIO):
    def __init__(self, pin, raw=None):
        super().__init__(b'x' * pin['length'] if raw is None else raw)
        self.reads = 0
        self.status = 206
        self.url = p.request_url(pin)
        self.headers = Message()
        for key, value in {'Content-Range': f"bytes 0-{pin['length']-1}/{pin['size']}",
                           'Content-Length': str(pin['length']), 'x-goog-generation': pin['generation'],
                           'x-goog-stored-content-length': pin['size'],
                           'x-goog-stored-content-encoding': 'identity',
                           'ETag': '"' + pin['etag'] + '"'}.items():
            self.headers[key] = value
    def geturl(self):
        return self.url
    def read(self, size=-1):
        self.reads += 1
        return super().read(size)


class ProbeTests(unittest.TestCase):
    def test_two_exact_ranges_without_decoding(self):
        seen = []
        def get(pin):
            seen.append(pin)
            return Response(pin)
        results = p.collect(get)
        self.assertEqual(seen, list(p.PINS))
        self.assertEqual(sum(len(r['raw']) for r in results), 107376)
        for pin in p.PINS:
            self.assertIn('generation=' + pin['generation'], p.request_url(pin))
            self.assertIn('ifGenerationMatch=' + pin['generation'], p.request_url(pin))

    def test_every_prebody_barrier_reads_zero(self):
        changes = [lambda r: setattr(r, 'status', 200), lambda r: setattr(r, 'status', 302),
                   lambda r: setattr(r, 'url', 'https://example.org/')]
        for key, value in [('Content-Range', 'bytes 0-9/10'), ('Content-Length', '1'),
                           ('x-goog-generation', '123'), ('ETag', '"wrong"'),
                           ('x-goog-stored-content-length', '123'),
                           ('x-goog-stored-content-encoding', 'gzip'),
                           ('Content-Encoding', 'gzip')]:
            changes.append(lambda r, k=key, v=value: (r.headers.__delitem__(k), r.headers.__setitem__(k, v)))
        for change in changes:
            response = Response(p.PINS[0])
            change(response)
            with self.assertRaises(ValueError):
                p.collect(lambda pin: response)
            self.assertEqual(response.reads, 0)

    def test_missing_duplicate_headers_and_header_cap(self):
        for mode in ('missing', 'duplicate', 'large'):
            response = Response(p.PINS[0])
            if mode == 'missing':
                del response.headers['Content-Range']
            elif mode == 'duplicate':
                response.headers['ETag'] = '"duplicate"'
            else:
                response.headers['X-Large'] = 'x' * p.HEADER_LIMIT
            with self.assertRaises(ValueError):
                p.collect(lambda pin: response)
            self.assertEqual(response.reads, 0)

    def test_short_and_overlong_body(self):
        for delta in (-1, 1):
            response = Response(p.PINS[0], b'x' * (p.PINS[0]['length'] + delta))
            with self.assertRaisesRegex(ValueError, 'Short|Overlong'):
                p.collect(lambda pin: response)
            self.assertGreater(response.reads, 0)

    def test_exact_bare_and_once_quoted_etag_only(self):
        pin = p.PINS[0]
        for token in (pin['etag'], '"' + pin['etag'] + '"'):
            response = Response(pin)
            response.headers.replace_header('ETag', token)
            p.validate_headers(pin, response.status, response.url, list(response.headers.raw_items()))
            self.assertEqual(response.reads, 0)
        for token in ('W/"' + pin['etag'] + '"', ' ' + pin['etag'], pin['etag'] + ' ',
                      '"' + pin['etag'], pin['etag'] + '"', '""' + pin['etag'] + '""',
                      pin['etag'].lower(), '"different"'):
            response = Response(pin)
            response.headers.replace_header('ETag', token)
            with self.assertRaisesRegex(ValueError, 'ETag'):
                p.collect(lambda ignored: response)
            self.assertEqual(response.reads, 0)

    def test_stored_representation_headers_required_unique_and_exact(self):
        for key in ('x-goog-stored-content-length', 'x-goog-stored-content-encoding'):
            for mode in ('missing', 'duplicate', 'whitespace'):
                response = Response(p.PINS[0])
                if mode == 'missing':
                    del response.headers[key]
                elif mode == 'duplicate':
                    response.headers[key] = response.headers[key]
                else:
                    response.headers.replace_header(key, response.headers[key] + ' ')
                with self.assertRaises(ValueError):
                    p.collect(lambda ignored: response)
                self.assertEqual(response.reads, 0)

    def test_v2_exclusive_output_cannot_reuse_v1_capture(self):
        self.assertEqual(p.OUTPUT.name, 'gnomad-chr22-range-pilot-v2')

    def test_shared_budget_not_reset_per_request(self):
        responses = []
        def get(pin):
            response = Response(pin)
            responses.append(response)
            return response
        with patch.object(p, 'BUDGET', 107376):
            with self.assertRaisesRegex(ValueError, 'budget'):
                p.collect(get)
        self.assertEqual(len(responses), 2)
        self.assertEqual(responses[1].reads, 0)

    def test_changed_raw_pin_and_independent_semantic_pins(self):
        listing = {'items': [dict(pin, bucket=p.R.BUCKET) for pin in p.PINS]}
        raw_listing = json.dumps(listing).encode()
        manifest = {'captures': [{}, {'sha256': p.sha(raw_listing)}],
                    'result': {'objects': listing['items']}}
        raw_manifest = json.dumps(manifest).encode()
        with patch.object(p, 'LIST_SHA', p.sha(raw_listing)), patch.object(p, 'MANIFEST_SHA', p.sha(raw_manifest)):
            p.validate_evidence(raw_manifest, raw_listing)
            with self.assertRaisesRegex(ValueError, 'byte pins'):
                p.validate_evidence(raw_manifest + b' ', raw_listing)
        for field in ('generation', 'size', 'etag'):
            changed = json.loads(raw_listing)
            changed['items'][1][field] = 'changed'
            raw = json.dumps(changed).encode()
            # Re-hashing hypothetical inputs cannot bypass compiled semantic pins.
            changed_manifest = json.loads(raw_manifest)
            changed_manifest['captures'][1]['sha256'] = p.sha(raw)
            changed_manifest['result']['objects'] = changed['items']
            mr = json.dumps(changed_manifest).encode()
            with patch.object(p, 'LIST_SHA', p.sha(raw)), patch.object(p, 'MANIFEST_SHA', p.sha(mr)):
                with self.assertRaisesRegex(ValueError, 'metadata pin'):
                    p.validate_evidence(mr, raw)

    def test_transport_unknown_object_rejected_without_open(self):
        with patch.object(p.urllib.request, 'build_opener') as opener:
            with self.assertRaises(ValueError):
                p.transport({'name': 'guessed'})
            opener.assert_not_called()

    def test_supervisor_exact_handle_normal_and_timeout(self):
        for timeout in (False, True):
            events = []
            class Handle:
                def wait(self, timeout=None):
                    events.append(('wait', timeout))
                    if timeout is not None and outer_timeout:
                        raise p.subprocess.TimeoutExpired('fake', timeout)
                    return 7
                def kill(self):
                    events.append(('kill',))
            outer_timeout = timeout
            with patch.object(p.subprocess, 'Popen', return_value=Handle()) as launch:
                self.assertEqual(p.supervise(), 124 if timeout else 7)
            launch.assert_called_once()
            self.assertEqual(events, [('wait', 30), ('kill',), ('wait', None)] if timeout else [('wait', 30)])
            self.assertEqual(launch.call_args.kwargs['env']['BIOLENS_CHR22_RANGE_SUPERVISED'], '1')


if __name__ == '__main__':
    unittest.main()
