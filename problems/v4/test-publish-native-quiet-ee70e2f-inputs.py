"""Pure launcher representation guards; never invoke publisher or verification."""
import importlib.util
import pathlib
import unittest

spec = importlib.util.spec_from_file_location('ee70_publisher_guard', pathlib.Path(__file__).with_name('publish-native-quiet-ee70e2f-inputs.py'))
publisher = importlib.util.module_from_spec(spec)
spec.loader.exec_module(publisher)


class LauncherRepresentationTests(unittest.TestCase):
    def validate(self, left, right, current='a' * 40, candidate='a' * 40):
        publisher.validate_launcher_pair(left, right, 'a' * 40, current, candidate)

    def test_identical_and_uniform_newlines(self):
        for left, right in ((b'a\nb\n', b'a\nb\n'), (b'a\r\nb\r\n', b'a\r\nb\r\n'),
                            (b'a\nb\n', b'a\r\nb\r\n'), (b'a\r\nb\r\n', b'a\nb\n')):
            with self.subTest(left=left, right=right):
                self.validate(left, right)

    def test_content_and_invalid_representations_rejected_on_either_side(self):
        for invalid in (b'a\nc\n', b'a\r\nb\n', b'a\rb\n', b'\xef\xbb\xbfa\nb\n',
                        b'\xff\xfea\x00', b'a\n\xff'):
            for left, right in ((invalid, b'a\nb\n'), (b'a\nb\n', invalid)):
                with self.subTest(left=left, right=right):
                    with self.assertRaises((ValueError, UnicodeDecodeError)):
                        self.validate(left, right)

    def test_identical_invalid_encoding_or_line_endings_rejected(self):
        for invalid in (b'a\r\nb\n', b'a\rb', b'\xef\xbb\xbfa', b'\xff'):
            with self.subTest(raw=invalid), self.assertRaises((ValueError, UnicodeDecodeError)):
                self.validate(invalid, invalid)

    def test_either_immutable_blob_mismatch_rejected(self):
        for current, candidate in (('b' * 40, 'a' * 40), ('a' * 40, 'b' * 40)):
            with self.subTest(current=current, candidate=candidate), self.assertRaises(ValueError):
                self.validate(b'a\n', b'a\r\n', current, candidate)


if __name__ == '__main__':
    unittest.main()
