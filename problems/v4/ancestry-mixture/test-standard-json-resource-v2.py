"""Synthetic only: never opens retained scientific inputs or imports workers."""
import importlib.util
import json
from pathlib import Path
import unittest
from unittest import mock

spec = importlib.util.spec_from_file_location('standard_json_resource_v2', Path(__file__).with_name('standard-json-resource-v2.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def budget(**options):
    return m.LogicalBufferBudget(m.PROFILE, **options)


class StandardJSONResourceTests(unittest.TestCase):
    def test_explicit_profile_lower_only_no_refunds_and_poison(self):
        for profile in [None, '17MiB', 'candidate-standard-json-v1']:
            with self.assertRaises(ValueError): m.LogicalBufferBudget(profile)
        for limit in [True, -1, m.TOTAL_LIMIT+1]:
            with self.assertRaises(ValueError): budget(limit=limit)
        value = budget(limit=10, secondary_limit=3)
        value.reserve(2, secondary=True)
        value.reserve(7)
        self.assertEqual((value.used, value.secondary_used), (9, 2))
        with self.assertRaises(ValueError): value.reserve(2, secondary=True)
        self.assertEqual((value.used, value.secondary_used), (9, 2))
        with self.assertRaises(ValueError): value.reserve(0)

    def test_stdlib_exact_encoding_unicode_escapes_and_shared_dag(self):
        shared = ['SIMULATED', '\u0000\n\t\\"\x7f', '\u00e9\U0001f9ec', '\ud800']
        value = {'z': shared, 'a': shared, 'scalars': [None, True, False, 0, -12, 1.25, -0.0]}
        expected = json.dumps(value, ensure_ascii=True, allow_nan=False, sort_keys=True, separators=(',', ':')).encode('ascii')
        account = budget()
        self.assertEqual(m.encode_json(value, account), expected)
        self.assertGreaterEqual(account.used, 2*len(expected))
        self.assertFalse(account.failed)
        self.assertEqual(value['z'], shared)

    def test_complete_encode_reservation_precedes_dumps(self):
        value = {'SIMULATED': 'text'}
        expected = json.dumps(value, sort_keys=True, separators=(',', ':')).encode('ascii')
        account = budget(limit=2*len(expected)-1)
        with mock.patch.object(m.json, 'dumps', side_effect=AssertionError('must not allocate JSON')) as called:
            with self.assertRaises(ValueError): m.encode_json(value, account)
            called.assert_not_called()
        self.assertEqual(account.used, len(expected))
        self.assertTrue(account.failed)

    def test_decode_utf8_duplicate_nonfinite_and_grammar_rejection(self):
        value = {'label': 'SIMULATED \u00e9', 'array': [1, -2, 1.25, True, None]}
        raw = json.dumps(value, ensure_ascii=False).encode('utf8')
        account = budget()
        self.assertEqual(m.decode_json(raw, account), value)
        self.assertGreaterEqual(account.used, 2*len(raw))
        for raw in [b'{"x":1,"x":2}', b'NaN', b'Infinity', b'1e999', b'\xff', b'01', b'[1,]', b'{}x', b'\xef\xbb\xbf{}', b'"unterminated']:
            account = budget()
            with self.subTest(raw=raw), self.assertRaises((ValueError, UnicodeError)):
                m.decode_json(raw, account)
            self.assertTrue(account.failed)

    def test_numeric_preflight_before_parser_and_bounded_chunk_integer(self):
        raw = b'9'*m.NUMERIC_LIMIT
        self.assertEqual(m.decode_json(raw, budget()), 10**m.NUMERIC_LIMIT-1)
        self.assertEqual(m.decode_json(b'-12', budget()), -12)
        self.assertEqual(m.decode_json(b'1e-9999', budget()), 0.0)  # stdlib finite-underflow semantics
        for raw in [b'9'*(m.NUMERIC_LIMIT+1), b'1e'+b'0'*m.NUMERIC_LIMIT]:
            with mock.patch.object(m.json, 'loads', side_effect=AssertionError('must preflight first')) as called:
                with self.assertRaises(ValueError): m.decode_json(raw, budget())
                called.assert_not_called()
        # Giant input integers must not be rendered through str/json first.
        with mock.patch.object(m.json, 'dumps', side_effect=AssertionError('must bound integer first')) as called:
            with self.assertRaises(ValueError): m.encode_json(10**m.NUMERIC_LIMIT, budget())
            called.assert_not_called()

    def test_depth_and_derived_node_limits_no_arbitrary_graph_cell_limit(self):
        self.assertEqual(m.decode_json(b'['*64+b'0'+b']'*64, budget()), self.nested(64))
        with self.assertRaises(ValueError): m.decode_json(b'['*65+b'0'+b']'*65, budget())
        self.assertEqual(m.encode_json(self.nested(64), budget()), b'['*64+b'0'+b']'*64)
        with self.assertRaises(ValueError): m.encode_json(self.nested(65), budget())
        raw = b'{"a":[0,true]}'
        self.assertEqual(m.decode_json(raw, budget()), {'a': [0, True]})
        with self.assertRaises(ValueError): m.decode_json(raw, budget(), node_limit=2)
        with self.assertRaises(ValueError): m.decode_json(raw, budget(), node_limit=len(raw)+1)
        # No unreviewed16KiB string/cell ceiling: raw/input/output caps still apply.
        long_string = 'SIMULATED'*3000
        self.assertEqual(m.decode_json(m.encode_json(long_string, budget()), budget()), long_string)

    @staticmethod
    def nested(depth):
        value = 0
        for _ in range(depth): value = [value]
        return value

    def test_cycles_nonplain_values_output_and_metadata_bounds(self):
        cycle = [];cycle.append(cycle)
        class Custom(dict): pass
        for value in [cycle, {1: 'not string key'}, Custom(a=1), float('nan'), float('inf'), object()]:
            account = budget()
            with self.subTest(kind=type(value).__name__), self.assertRaises(ValueError): m.encode_json(value, account)
            self.assertTrue(account.failed)
        for value in ['a'*100, '\u0000'*20, {'a': 'b'*100}]:
            with mock.patch.object(m.json, 'dumps', side_effect=AssertionError('must size-walk first')) as called:
                with self.assertRaises(ValueError): m.encode_json(value, budget(), output_limit=50)
                called.assert_not_called()
        for limit in [True, -1, m.OUTPUT_LIMIT+1]:
            with self.assertRaises(ValueError): m.encode_json({}, budget(), output_limit=limit)

    def test_scalar_temporary_secondary_budget_precedes_conversion(self):
        account = budget(secondary_limit=0)
        with mock.patch.object(m, '_integer_text', side_effect=AssertionError('must reserve scalar first')) as called:
            with self.assertRaises(ValueError): m.encode_json(123, account)
            called.assert_not_called()
        self.assertEqual(account.used, 0)
        account = budget(limit=3)
        with mock.patch.object(m.json, 'loads', side_effect=AssertionError('must reserve text first')) as called:
            with self.assertRaises(ValueError): m.decode_json(b'{}', account)
            called.assert_not_called()
        self.assertEqual(account.used, 2)


if __name__ == '__main__': unittest.main()
