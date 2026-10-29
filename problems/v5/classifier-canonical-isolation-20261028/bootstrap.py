"""Diagnostic experiment only; does not change the application runtime."""
import argparse
import importlib.metadata
import importlib.util
import json
import pathlib
import platform
import runpy
import site
import sys
import time

PINS = {
    'numpy': '2.4.3', 'scipy': '1.17.1', 'scikit-learn': '1.9.1',
    'joblib': '1.6.0', 'narwhals': '2.26.0', 'threadpoolctl': '3.7.0',
    'cloudpickle': '3.1.2',
}
MODULES = {'scikit-learn': 'sklearn', **{key: key for key in PINS if key != 'scikit-learn'}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--mode', choices=('inherited', 'isolated'), required=True)
    parser.add_argument('--site', type=pathlib.Path, required=True)
    parser.add_argument('--entry', choices=('inference', 'parity'), default='inference')
    parser.add_argument('arguments', nargs=argparse.REMAINDER)
    args = parser.parse_args()
    if platform.python_version() != '3.13.14':
        parser.error('This experiment requires the original selected Python 3.13.14.')
    isolated = args.mode == 'isolated'
    if bool(sys.flags.isolated) != isolated or bool(sys.flags.no_site) != isolated:
        parser.error('Use -I -S for the isolated arm only.')
    if any(name in sys.modules for name in MODULES.values()):
        parser.error('Scientific packages were already imported before this experiment.')
    started, cpu_started = time.perf_counter(), time.process_time()
    target = args.site.resolve(strict=True)
    if isolated:
        site.addsitedir(str(target))
    if any(name in sys.modules for name in MODULES.values()):
        parser.error('An installed site hook imported a scientific package before original inference.')
    for distribution, version in PINS.items():
        if importlib.metadata.version(distribution) != version:
            parser.error('Exact pinned canonical dependency version differs: ' + distribution)
        spec = importlib.util.find_spec(MODULES[distribution])
        if spec is None or not spec.origin:
            parser.error('Canonical package is unavailable: ' + distribution)
        if isolated and not pathlib.Path(spec.origin).resolve().is_relative_to(target):
            parser.error('Canonical package escaped the independently installed site: ' + distribution)
    root = pathlib.Path(__file__).resolve().parents[3]
    source = root / 'problems' / 'v4' / 'ancestry-reference'
    script = source / ('predict-classifier.py' if args.entry == 'inference' else 'check-numeric-parity.py')
    # Preserve the actual original diagnostic helper imports, not fake modules.
    sys.path.insert(0, str(source))
    arguments = args.arguments[1:] if args.arguments[:1] == ['--'] else args.arguments
    if not arguments and args.entry == 'inference':
        arguments = [str(source / 'runtime-bundle')]
    sys.argv = [str(script), *arguments]
    print('BIOLENS_SITE_EXPERIMENT ' + json.dumps({
        'mode': args.mode, 'entry': args.entry, 'versions': PINS,
        'setupMs': (time.perf_counter() - started) * 1000,
    }), file=sys.stderr, flush=True)
    try:
        runpy.run_path(str(script), run_name='__main__')
    finally:
        print('BIOLENS_SITE_EXPERIMENT_END ' + json.dumps({
            'mode': args.mode, 'wallMs': (time.perf_counter() - started) * 1000,
            'processCpuMs': (time.process_time() - cpu_started) * 1000,
        }), file=sys.stderr, flush=True)


if __name__ == '__main__':
    main()
