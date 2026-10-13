import importlib.util
import pathlib
import unittest
import numpy as np

spec = importlib.util.spec_from_file_location('kinship', pathlib.Path(__file__).with_name('kinship-screen.py'))
kinship = importlib.util.module_from_spec(spec)
spec.loader.exec_module(kinship)


class KinshipTests(unittest.TestCase):
    def test_direct_count_oracle_missing_and_unequal_heterozygosity(self):
        matrix = np.array([[0, 1, 2, 1, 3, 0, 1], [2, 1, 0, 0, 1, 3, 1]], dtype=np.uint8)
        a, b = matrix
        observed = (a != 3)&(b != 3)
        hi, hj = np.sum((a == 1)&observed), np.sum((b == 1)&observed)
        distance = np.sum((a[observed].astype(float)-b[observed])**2)
        bits = kinship.masks(matrix)
        between, common, _ = kinship.pair(bits, 0, 1)
        within, _, _ = kinship.pair(bits, 0, 1, True)
        self.assertAlmostEqual(between, .5-distance/(4*min(hi, hj)))
        self.assertAlmostEqual(within, .5-distance/(2*(hi+hj)))
        self.assertEqual(common, int(observed.sum()))
        self.assertLessEqual(between, within)

    def test_identical_half_and_allele_flip_invariance(self):
        matrix = np.array([[0, 1, 2, 3], [0, 1, 2, 3]], dtype=np.uint8)
        self.assertEqual(kinship.pair(kinship.masks(matrix), 0, 1)[0], .5)
        flipped = np.where(matrix == 3, 3, 2-matrix).astype(np.uint8)
        self.assertEqual(kinship.pair(kinship.masks(flipped), 0, 1)[0], .5)

    def test_unassessable_not_unrelated_and_scientific_types(self):
        self.assertIsNone(kinship.pair(kinship.masks(np.array([[0, 2], [2, 0]], dtype=np.uint8)), 0, 1)[0])
        for matrix in ([[True, 1], [0, 2]], [[1., 0.], [2., 1.]], [[4, 0], [1, 2]], 1):
            with self.assertRaises(ValueError):
                kinship.masks(matrix)


if __name__ == '__main__':
    unittest.main()
