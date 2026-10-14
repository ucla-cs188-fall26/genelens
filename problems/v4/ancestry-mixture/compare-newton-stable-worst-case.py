"""Replay identical frozen worst-case inputs with separate stable-delta candidate."""
import argparse
import hashlib
import importlib.util
import pathlib

local = pathlib.Path(__file__).parent
spec = importlib.util.spec_from_file_location('comparison_v1', local/'compare-newton-worst-case.py')
comparison = importlib.util.module_from_spec(spec)
spec.loader.exec_module(comparison)
original_load = comparison.load


def candidate_load(name, path):
    if name == 'new':
        return original_load(name, local/'newton-stable-delta.py')
    return original_load(name, path)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    for name in ('reference', 'identity', 'prepared', 'original', 'output'):
        parser.add_argument(name, type=pathlib.Path)
    parser.add_argument('--compare-one-frozen-case', action='store_true', required=True)
    args = parser.parse_args()
    comparison.load = candidate_load
    # Original comparison verifies reference, panel, exact input and all old failure IDs.
    comparison.run(args.reference, args.identity, args.prepared, args.original, args.output)
    print('Candidate source SHA256: '+hashlib.sha256((local/'newton-stable-delta.py').read_bytes()).hexdigest())
