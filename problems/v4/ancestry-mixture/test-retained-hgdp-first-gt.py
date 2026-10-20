"""Synthetic local IO boundary tests; never opens retained source data."""
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('retained_hgdp_fixture', Path(__file__).with_name('inspect-retained-hgdp-first-gt.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class Tests(unittest.TestCase):
    def test_exact_source_bytes_size_and_digest(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'source.bin'
            path.write_bytes(b'example')
            pin = hashlib.sha256(b'example').hexdigest()
            self.assertEqual(module.read_pinned(path, pin, 7, 7), b'example')
            for limit, size, digest in [(6, 7, pin), (8, 8, pin), (7, 7, '0' * 64)]:
                with self.assertRaises(ValueError):
                    module.read_pinned(path, digest, limit, size)

    def test_receipt_is_bounded_exclusive_json_not_overwrite(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'inspection.json'
            pin = module.publish(path, {'scientificAcceptance': False})
            self.assertEqual(pin, hashlib.sha256(path.read_bytes()).hexdigest())
            self.assertEqual(json.loads(path.read_bytes()), {'scientificAcceptance': False})
            with self.assertRaises(FileExistsError):
                module.publish(path, {'scientificAcceptance': True})
            with self.assertRaises(ValueError):
                module.publish(Path(directory) / 'too-large.json', {'payload': 'x' * (1024 * 1024)})

    def test_output_scope_rejected_before_any_source_read(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(module, 'AUDITS', Path(directory) / 'allowed-audits'), patch.object(module, 'read_pinned', side_effect=AssertionError('Source read reached')):
            with self.assertRaises(ValueError):
                module.inspect_local(Path(directory) / 'outside.json')
            with self.assertRaises(ValueError):
                module.inspect_local(Path('relative.json'))


if __name__ == '__main__':
    unittest.main()
