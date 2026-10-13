"""Pure protocol/gate fixtures, not simulated acceptance results."""
import importlib.util
import pathlib
import unittest
import numpy as np

spec = importlib.util.spec_from_file_location('prospective', pathlib.Path(__file__).with_name('prospective-calibration.py'))
prospective = importlib.util.module_from_spec(spec)
spec.loader.exec_module(prospective)


class ProspectiveTests(unittest.TestCase):
    def test_grid_covers_all_corners_pairs_ratios_and_is_valid(self):
        cases = prospective.cases()
        self.assertEqual(len(cases), 40)
        self.assertEqual(len({name for name, _ in cases}), 40)
        for _, q in cases:
            self.assertTrue(np.all(q >= 0))
            self.assertAlmostEqual(q.sum(), 1)
        self.assertEqual(sum(np.sum(q > 0) == 1 for _, q in cases), 5)
        self.assertEqual(sum(np.sum(q > 0) == 2 for _, q in cases), 30)
        self.assertEqual(sum(np.sum(q > 0) == 5 for _, q in cases), 5)

    def test_gate_no_case_exclusion_failed_bootstrap_or_bad_model_point(self):
        rows = [{'case': name, 'mode': mode, 'dropout': dropout,
                 'status': 'UNKNOWN' if dropout == .25 else 'OPTIMIZED_UNCALIBRATED',
                 'replicates': 200, 'replicateFailures': []}
                for name, _ in prospective.cases() for mode in ('model-generated', 'calibration-donor-mosaic')
                for dropout in (0, .1, .25)]
        metrics = [{'mode': mode, 'dropout': dropout, 'allPositiveCasesAssessable': True, 'perComponentMae': [.05]*5,
                    'marginal95Coverage': [.90]*5} for mode in ('model-generated', 'calibration-donor-mosaic') for dropout in (0, .1)]
        degenerate = {'status': 'UNKNOWN', 'coefficients': None}
        self.assertTrue(prospective.calibration_gate(metrics, rows, degenerate))
        self.assertFalse(prospective.calibration_gate(metrics, rows[:-1], degenerate))
        rows[0]['status'] = 'UNKNOWN'
        self.assertFalse(prospective.calibration_gate(metrics, rows, degenerate))
        rows[0]['status'] = 'OPTIMIZED_UNCALIBRATED'
        rows[0]['replicateFailures'] = ['fixture']
        self.assertFalse(prospective.calibration_gate(metrics, rows, degenerate))
        rows[0]['replicateFailures'] = []
        metrics[0]['perComponentMae'][0] = .05001
        self.assertFalse(prospective.calibration_gate(metrics, rows, degenerate))

    def test_metric_modes_shapes_and_each_position_nonfinite_never_pass(self):
        import copy
        rows = [{'case': name, 'mode': mode, 'dropout': dropout,
                 'status': 'UNKNOWN' if dropout == .25 else 'OPTIMIZED_UNCALIBRATED',
                 'replicates': 200, 'replicateFailures': []}
                for name, _ in prospective.cases() for mode in ('model-generated', 'calibration-donor-mosaic')
                for dropout in (0, .1, .25)]
        metrics = [{'mode': mode, 'dropout': dropout, 'allPositiveCasesAssessable': True,
                    'perComponentMae': [.01]*5, 'marginal95Coverage': [1.]*5}
                   for mode in ('model-generated', 'calibration-donor-mosaic') for dropout in (0, .1)]
        degenerate = {'status': 'UNKNOWN', 'coefficients': None}
        self.assertFalse(prospective.calibration_gate([metrics[0], metrics[0]], rows, degenerate))
        for key in ('perComponentMae', 'marginal95Coverage'):
            for position in range(5):
                for value in (float('nan'), float('inf'), -.1, 1.1, True):
                    bad = copy.deepcopy(metrics)
                    bad[0][key][position] = value
                    self.assertFalse(prospective.calibration_gate(bad, rows, degenerate))
            for value in ([], [.01]*4, [.01]*6, None):
                bad = copy.deepcopy(metrics)
                bad[0][key] = value
                self.assertFalse(prospective.calibration_gate(bad, rows, degenerate))
        for value in (1, 'true'):
            bad = copy.deepcopy(metrics)
            bad[0]['allPositiveCasesAssessable'] = value
            self.assertFalse(prospective.calibration_gate(bad, rows, degenerate))
        self.assertFalse(prospective.calibration_gate(metrics, rows, {'status': 'UNKNOWN'}))
        self.assertFalse(prospective.calibration_gate(metrics, rows, {'status': 'UNKNOWN', 'coefficients': [.5, .5]}))
        rows[0]['replicates'] = 200.
        self.assertFalse(prospective.calibration_gate(metrics, rows, degenerate))

    def test_all_four_modes_required_and_malformed_results_fail_closed(self):
        metrics = [{'mode': mode, 'dropout': dropout, 'allPositiveCasesAssessable': True,
                    'perComponentMae': [.01]*5, 'marginal95Coverage': [1.]*5}
                   for mode in ('model-generated', 'calibration-donor-mosaic') for dropout in (0, .1)]
        rows = [{'case': name, 'mode': mode, 'dropout': dropout,
                 'status': 'UNKNOWN' if dropout == .25 else 'OPTIMIZED_UNCALIBRATED',
                 'replicates': 200, 'replicateFailures': []}
                for name, _ in prospective.cases() for mode in ('model-generated', 'calibration-donor-mosaic')
                for dropout in (0, .1, .25)]
        degenerate = {'status': 'UNKNOWN', 'coefficients': None}
        for i in range(4):
            self.assertFalse(prospective.calibration_gate(metrics[:i]+metrics[i+1:], rows, degenerate))
        for malformed in (None, {}, [None], [{}], [{'case': 'x', 'mode': 'model-generated', 'dropout': float('nan'), 'status': 'UNKNOWN'}]):
            self.assertFalse(prospective.calibration_gate(metrics, malformed, degenerate))

    def test_progress_journal_preserves_partial_and_refuses_overwrite(self):
        import tempfile
        import json
        with tempfile.TemporaryDirectory() as folder:
            path = pathlib.Path(folder)/'raw.jsonl'
            journal = prospective.ProgressJournal(path, {'fixture': True})
            journal.write({'type': 'replicate', 'replicate': 0})
            journal.complete_case({'status': 'UNKNOWN'})
            journal.started -= 1201
            with self.assertRaises(RuntimeError):
                journal.check_budget()
            journal.stream.close()
            records = [json.loads(line) for line in path.read_text().splitlines()]
            self.assertEqual(records[-1]['type'], 'resource-timeout')
            self.assertEqual(records[-1]['completedCases'], 1)
            self.assertNotIn('protocol-complete', [record['type'] for record in records])
            with self.assertRaises(FileExistsError):
                prospective.ProgressJournal(path, {})


if __name__ == '__main__':
    unittest.main()
