"""Pure fake-transport tests. Authored, NOT executed by source-only agent."""
import importlib.util
import io
import json
from email.message import Message
from pathlib import Path
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('resolver', Path(__file__).with_name('resolve-public-object-metadata.py'))
r = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r)


def obj(name=None):
    return {'bucket': r.BUCKET, 'name': name or r.CONTROL,
            'generation': '1635563729238236', 'size': '3409856'}


class Response(io.BytesIO):
    def __init__(self, url, payload, status=200, declared=None):
        raw = payload if isinstance(payload, bytes) else json.dumps(payload).encode()
        super().__init__(raw)
        self.url, self.status = url, status
        self.headers = Message()
        self.headers['Content-Type'] = 'application/json'
        self.headers['Content-Length'] = str(len(raw) if declared is None else declared)

    def geturl(self):
        return self.url


def fake(control=None, listing=None):
    calls = []
    def get(url):
        calls.append(url)
        return Response(url, (obj() if control is None else control) if url == r.CONTROL_URL
                        else ({'items': [obj()]} if listing is None else listing))
    return get, calls


class ResolverTests(unittest.TestCase):
    def test_two_metadata_requests_no_pagination(self):
        get, calls = fake(listing={'items': [obj()], 'nextPageToken': 'unfollowed'})
        captures, result = r.collect(get)
        self.assertEqual(calls, list(r.URLS))
        self.assertFalse(result['listingComplete'])
        self.assertFalse(result['paginationFollowed'])
        self.assertFalse(result['fitApproved'])
        self.assertEqual(len(captures), 2)
        self.assertEqual(len(captures[0]['sha256']), 64)

    def test_generation_not_numeric_coercion(self):
        value = obj()
        value['generation'] = 1635563729238236
        with self.assertRaisesRegex(ValueError, 'decimal strings'):
            r.object_record(value)
        value['generation'] = '999999999999999999999999999999'
        self.assertEqual(r.object_record(value)['generation'], value['generation'])

    def test_media_credentials_pagination_guesses_rejected(self):
        for url in (r.CONTROL_URL + '?alt=media', r.LIST_URL + '&pageToken=x',
                    r.LIST_URL + '&userProject=billing', r.BASE + '/guessed.vcf.bgz'):
            with self.assertRaises(ValueError):
                r.validate_url(url)

    def test_redirect_status_and_changed_url_rejected(self):
        for response in (Response(r.CONTROL_URL, {}, status=302), Response('https://example.org/', {})):
            with self.assertRaises(ValueError):
                r.collect(lambda url: response)
        with self.assertRaises(ValueError):
            r.NoRedirect().redirect_request(None, None, 302, '', None, 'https://example.org/')

    def test_combined_body_and_header_budget(self):
        with self.assertRaisesRegex(ValueError, 'budget'):
            r.collect(lambda url: Response(url, b'x' * (r.LIMIT + 1)))
        def huge_headers(url):
            response = Response(url, {})
            response.headers['X-Too-Large'] = 'x' * r.LIMIT
            return response
        with self.assertRaisesRegex(ValueError, 'headers'):
            r.collect(huge_headers)

    def test_deadline_and_transport_timeout_propagate(self):
        get, calls = fake()
        with self.assertRaises(TimeoutError):
            r.collect(get, deadline=0)
        self.assertEqual(calls, [])
        def timed_out(url):
            raise TimeoutError('fake DNS/read stall')
        with self.assertRaises(TimeoutError):
            r.collect(timed_out)

    def test_listing_count_duplicates_and_control_mismatch(self):
        for listing in ({'items': [obj()] * 101}, {'items': [obj(), obj()]}, {'nextPageToken': 12}):
            get, _ = fake(listing=listing)
            with self.assertRaises(ValueError):
                r.collect(get)
        get, _ = fake(control=obj(r.PREFIX + 'wrong'))
        with self.assertRaises(ValueError):
            r.collect(get)

    def test_compressed_unsupported_and_truncated_responses(self):
        def compressed(url):
            response = Response(url, obj())
            response.headers['Content-Encoding'] = 'gzip'
            return response
        def unsupported(url):
            response = Response(url, obj())
            response.headers.replace_header('Content-Type', 'text/html')
            return response
        for get, message in ((compressed, 'compressed'), (unsupported, 'content type'),
                             (lambda url: Response(url, b'{}', declared=10), 'Truncated')):
            with self.assertRaisesRegex(ValueError, message):
                r.collect(get)

    def test_streamed_without_length_overcap_reaches_read_loop(self):
        reads = []
        class Counted(Response):
            def read(self, size=-1):
                reads.append(size)
                return super().read(size)
        def get(url):
            response = Counted(url, b'x' * (r.LIMIT + 1))
            del response.headers['Content-Length']
            return response
        with self.assertRaisesRegex(ValueError, 'Combined response budget exceeded'):
            r.collect(get)
        self.assertGreater(len(reads), 1)
        self.assertLessEqual(max(reads), 65536)

    def test_two_individually_small_responses_share_budget(self):
        calls, reads = [], []
        class Counted(Response):
            def read(self, size=-1):
                reads.append(self.url)
                return super().read(size)
        def get(url):
            calls.append(url)
            # Valid JSON padded with whitespace; either response alone fits.
            value = obj() if url == r.CONTROL_URL else {'items': []}
            raw = json.dumps(value).encode() + b' ' * (r.LIMIT * 3 // 5)
            response = Counted(url, raw)
            del response.headers['Content-Length']
            return response
        with self.assertRaisesRegex(ValueError, 'Combined response budget exceeded'):
            r.collect(get)
        self.assertEqual(calls, list(r.URLS))
        self.assertIn(r.LIST_URL, reads)

    def test_wrong_control_bucket_and_name(self):
        for field, value in (('bucket', 'another-bucket'), ('name', r.PREFIX + 'another-object')):
            control = obj()
            control[field] = value
            get, _ = fake(control=control)
            with self.assertRaises(ValueError):
                r.collect(get)

    def test_supervisor_normal_exit_exact_handle_no_launch(self):
        events = []
        class Handle:
            def wait(self, timeout=None):
                events.append(('wait', timeout))
                return 7
            def kill(self):
                self.fail_if_killed = True
                raise AssertionError('Normal exit must not be killed.')
        handle = Handle()
        with patch.object(r.subprocess, 'Popen', return_value=handle) as popen:
            self.assertEqual(r.supervise(), 7)
        args, kwargs = popen.call_args
        self.assertEqual(args[0][:4], [r.sys.executable, '-I', '-S', '-B'])
        self.assertEqual(args[0][-1], '--worker')
        self.assertEqual(kwargs['env']['BIOLENS_OBJECT_METADATA_SUPERVISED'], '1')
        self.assertEqual(kwargs['stdin'], r.subprocess.DEVNULL)
        self.assertNotIn('shell', kwargs)
        self.assertEqual(events, [('wait', r.WALL_SECONDS)])

    def test_supervisor_timeout_kills_only_retained_handle_then_reaps(self):
        events = []
        class Handle:
            def wait(self, timeout=None):
                events.append(('wait', timeout))
                if timeout is not None:
                    raise r.subprocess.TimeoutExpired('fake owned child', timeout)
                return -9
            def kill(self):
                events.append(('kill',))
        handle = Handle()
        with patch.object(r.subprocess, 'Popen', return_value=handle) as popen:
            self.assertEqual(r.supervise(), 124)
        popen.assert_called_once()
        self.assertEqual(events, [('wait', r.WALL_SECONDS), ('kill',), ('wait', None)])

    def test_cli_guard_source_has_no_unconditional_worker_fallback(self):
        # Source inspection only; do not run a process or execute the dispatcher.
        source = Path(r.__file__).read_text(encoding='utf-8')
        self.assertIn("if sys.argv[1:] == ['--worker']:", source)
        self.assertIn("if os.environ.get('BIOLENS_OBJECT_METADATA_SUPERVISED') != '1':", source)
        self.assertIn("elif sys.argv[1:] == ['--metadata-only']:", source)
        self.assertIn("raise SystemExit('Explicit --metadata-only required;", source)


if __name__ == '__main__':
    unittest.main()
