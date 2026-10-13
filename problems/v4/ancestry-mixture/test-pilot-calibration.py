import importlib.util
import pathlib
import unittest

spec = importlib.util.spec_from_file_location('pilot', pathlib.Path(__file__).with_name('pilot-calibration.py'))
pilot = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pilot)


class PilotTests(unittest.TestCase):
    def test_marker_blocks_never_cross_chromosome_cover_all_exactly_once(self):
        sites = [f'1:{i}:A:G' for i in range(7)] + [f'2:{i}:A:G' for i in range(9)]
        markers = [0, 2, 4, 6, 7, 8, 11, 13, 15]
        blocks = pilot.chromosome_blocks(markers, sites, 3)
        actual = []
        for chrom, values in blocks.items():
            for block in values:
                self.assertTrue(all(sites[markers[index]].startswith(chrom+':') for index in block))
                actual.extend(block.tolist())
        self.assertEqual(actual, list(range(len(markers))))


if __name__ == '__main__':
    unittest.main()
