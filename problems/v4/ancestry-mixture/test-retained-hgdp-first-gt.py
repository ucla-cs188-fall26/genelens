"""Synthetic local IO boundary tests; never opens retained source data."""
import hashlib
import importlib.util
import json
import re
from types import SimpleNamespace
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch, Mock

spec = importlib.util.spec_from_file_location('retained_hgdp_fixture', Path(__file__).with_name('inspect-retained-hgdp-first-gt.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class Tests(unittest.TestCase):
    def metadata_fixture(self):
        # Repository source only, never opens retained metadata or genotype data.
        authority = Path(__file__).with_name('igsr-candidate-request-plan.mjs').read_bytes()
        expected = module.authority_rows(authority)
        metadata = {'schema': module.METADATA_SCHEMA, 'candidateRows': [
            {'sourceSampleId': sample, **labels, 'highQuality': False, 'related': True}
            for sample, labels in expected.items()]}
        return authority, expected, metadata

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
            with self.assertRaises(ValueError):
                module.inspect_local(Path(directory) / 'outside.json', module.CANONICAL_PROFILE)
            with self.assertRaises(ValueError):
                module.inspect_local(Path(directory) / 'outside.json', 'unreviewed-profile')

    def test_canonical51_is_derived_from_all_exact_authority_rows_without_quality_filter_or_aliases(self):
        _authority, expected, metadata = self.metadata_fixture()
        selected = module.canonical51(metadata, expected)
        self.assertEqual(len(selected), 51)
        self.assertEqual(selected, sorted(row['sourceSampleId'] for row in metadata['candidateRows'] if re.fullmatch(r'HGDP[0-9]{5}', row['sourceSampleId'])))
        self.assertNotIn('HGDP00855', selected)
        self.assertFalse(any(sample.startswith(('LP', 'SS')) for sample in selected))
        self.assertEqual(len(expected) - len(selected), 11)
        self.assertEqual(module.REQUESTED, ['HGDP00855'])

    def test_schema_labels_membership_duplicates_and_technical_substitution_rejected(self):
        _authority, expected, metadata = self.metadata_fixture()
        mutations = []
        changed = json.loads(json.dumps(metadata)); changed['schema'] = 'future-schema'; mutations.append(changed)
        changed = json.loads(json.dumps(metadata)); changed['candidateRows'].pop(); mutations.append(changed)
        changed = json.loads(json.dumps(metadata)); changed['candidateRows'][1] = changed['candidateRows'][0]; mutations.append(changed)
        for field, value in [('project', 'SGDP'), ('population', 'Mayan'), ('geneticRegion', 'EUR')]:
            changed = json.loads(json.dumps(metadata)); changed['candidateRows'][0][field] = value; mutations.append(changed)
        for replacement in ['LP6005441-DNA_A04', 'HGDP00855', 'HGDP00703 ', 'S_Piapoco-1']:
            changed = json.loads(json.dumps(metadata)); changed['candidateRows'][0]['sourceSampleId'] = replacement; mutations.append(changed)
        for changed in mutations:
            with self.subTest(changed=changed['candidateRows'][0]), self.assertRaises(ValueError):
                module.canonical51(changed, expected)
        changed = json.loads(json.dumps(metadata)); changed['candidateRows'] = [row for row in changed['candidateRows'] if re.fullmatch(r'HGDP[0-9]{5}', row['sourceSampleId'])]
        with self.assertRaises(ValueError):
            module.canonical51(changed, expected)  # Cannot bypass the full62 proof.

    def test_default_profile_reads_no_metadata_and_retains_exact_historical_request(self):
        with patch.object(module, 'read_pinned', side_effect=AssertionError('Unexpected metadata read')):
            selected, metadata, authority = module.request_profile(module.DEFAULT_PROFILE)
            self.assertEqual(selected, ['HGDP00855']); self.assertIsNone(metadata); self.assertIsNone(authority)
            selected.append('HGDP00703')
            self.assertEqual(module.REQUESTED, ['HGDP00855'])
        with tempfile.TemporaryDirectory() as directory, patch.object(module, 'AUDITS', Path(directory)), patch.object(module, 'read_pinned', side_effect=AssertionError('Source read before profile validation')):
            with self.assertRaisesRegex(ValueError, 'Unknown exact request profile'):
                module.inspect_local(Path(directory) / 'fresh.json', 'unreviewed-profile')

    def test_profile_records_exact_metadata_and_raw_authority_pins(self):
        authority, expected, metadata = self.metadata_fixture()
        calls = []
        def retained_read(path, digest, limit, exact_size=None):
            calls.append((path, digest, limit, exact_size))
            return authority if path.name == 'igsr-candidate-request-plan.mjs' else json.dumps(metadata).encode()
        with patch.object(module, 'read_pinned', side_effect=retained_read):
            selected, metadata_pin, authority_pin = module.request_profile(module.CANONICAL_PROFILE)
        self.assertEqual(selected, module.canonical51(metadata, expected))
        self.assertEqual(calls[0][1:], (module.AUTHORITY_PINS[len(authority)], 16384, len(authority)))
        self.assertEqual(calls[1], (module.METADATA, module.METADATA_SHA, module.METADATA_BYTES, module.METADATA_BYTES))
        self.assertEqual(metadata_pin, {'path': str(module.METADATA), 'bytes': 68627, 'sha256': module.METADATA_SHA, 'schema': module.METADATA_SCHEMA})
        self.assertEqual(authority_pin['sha256'], hashlib.sha256(authority).hexdigest())

    def test_invalid_metadata_rejected_before_any_vcf_source_read(self):
        authority, _expected, metadata = self.metadata_fixture()
        bad_schema = json.loads(json.dumps(metadata)); bad_schema['schema'] = 'wrong'
        for raw in [json.dumps(bad_schema).encode(), b'\xff', b'{"schema":1,"schema":2}']:
            calls = []
            def retained_read(path, *_args):
                calls.append(path.name)
                if path.name == 'igsr-candidate-request-plan.mjs': return authority
                if path == module.METADATA: return raw
                self.fail('VCF source read before metadata validation')
            with tempfile.TemporaryDirectory() as directory, patch.object(module, 'AUDITS', Path(directory)), patch.object(module, 'read_pinned', side_effect=retained_read):
                with self.assertRaises((ValueError, UnicodeError)):
                    module.inspect_local(Path(directory) / 'fresh.json', module.CANONICAL_PROFILE)
            self.assertEqual(calls, ['igsr-candidate-request-plan.mjs', 'interpretation.json'])

    def test_driver_passes_literal_profile_and_pins_into_exclusive_receipt(self):
        authority, expected, metadata = self.metadata_fixture()
        for profile in [module.DEFAULT_PROFILE, module.CANONICAL_PROFILE]:
            calls = []
            def retained_read(path, *_args):
                calls.append(path.name)
                if path.name == 'igsr-candidate-request-plan.mjs': return authority
                if path == module.METADATA: return json.dumps(metadata).encode()
                if path.name == 'manifest.json': return b'{}'
                if path.name == 'stored-range-0.bin': return b'x' * 65536
                self.fail('Unreviewed source read')
            parser = SimpleNamespace(inspect_prefix=Mock(return_value={'status': 'synthetic-driver-only'}))
            loader = SimpleNamespace(exec_module=Mock())
            with tempfile.TemporaryDirectory() as directory, patch.object(module, 'AUDITS', Path(directory)), patch.object(module, 'read_pinned', side_effect=retained_read), patch.object(module.importlib.util, 'spec_from_file_location', return_value=SimpleNamespace(loader=loader)), patch.object(module.importlib.util, 'module_from_spec', return_value=parser), patch.object(module, 'publish', return_value='synthetic-receipt-hash') as publish:
                module.inspect_local(Path(directory) / 'fresh.json', profile)
            requested = ['HGDP00855'] if profile == module.DEFAULT_PROFILE else module.canonical51(metadata, expected)
            parser.inspect_prefix.assert_called_once_with(b'x' * 65536, requested, source_assembly='GRCh38', stored_sha256=module.PREFIX_SHA)
            receipt = publish.call_args.args[1]
            self.assertEqual(receipt['requestProfile'], profile); self.assertEqual(receipt['requestedExactIds'], requested)
            self.assertIsNone(receipt['sourceIdMapping']); self.assertFalse(receipt['scientificAcceptance']); self.assertFalse(receipt['newAcquisition']); self.assertEqual(receipt['networkRequests'], 0)
            self.assertEqual(receipt['manifestSha256'], module.MANIFEST_SHA); self.assertEqual(receipt['prefixSha256'], module.PREFIX_SHA)
            if profile == module.DEFAULT_PROFILE:
                self.assertEqual(calls, ['manifest.json', 'stored-range-0.bin']); self.assertIsNone(receipt['candidateMetadata'])
            else:
                self.assertEqual(calls, ['igsr-candidate-request-plan.mjs', 'interpretation.json', 'manifest.json', 'stored-range-0.bin']); self.assertEqual(receipt['candidateMetadata']['sha256'], module.METADATA_SHA)


if __name__ == '__main__':
    unittest.main()
