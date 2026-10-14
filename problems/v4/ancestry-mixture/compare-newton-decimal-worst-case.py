"""Frozen200 numerical proof,10min process bound and flushed partial journal."""
import argparse
import hashlib
import importlib.util
import json
import os
import pathlib
import subprocess
import sys
import time

HERE = pathlib.Path(__file__).parent


def worker(args):
    spec = importlib.util.spec_from_file_location('comparison', HERE/'compare-newton-worst-case.py')
    comparison = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(comparison)
    original_load = comparison.load
    journal = args.output.with_suffix('.jsonl')
    with journal.open('x') as stream:
        stream.write(json.dumps({'kind': 'header', 'candidateSha256': hashlib.sha256((HERE/'newton-decimal.py').read_bytes()).hexdigest(),
                                 'scope': 'SAME frozen worst200; TEST untouched', 'wallSeconds': 600})+'\n')
        stream.flush()
        durations = []
        def candidate_load(name, path):
            result = original_load(name, HERE/'newton-decimal.py' if name == 'new' else path)
            if name == 'new':
                original_fit = result.fit
                def fit(frequencies, dosages):
                    started = time.monotonic()
                    fitted = original_fit(frequencies, dosages)
                    elapsed = time.monotonic()-started
                    durations.append(elapsed)
                    stream.write(json.dumps({'kind': 'replicate', 'replicate': len(durations)-1,
                                 'inputSha256': hashlib.sha256(dosages.tobytes()).hexdigest(),
                                 'frequenciesSha256': hashlib.sha256(frequencies.tobytes()).hexdigest(),
                                 'elapsedSeconds': elapsed, 'result': fitted}, allow_nan=False)+'\n')
                    stream.flush()
                    if len(durations) == 5 and sum(durations)/5*200 > 600:
                        raise TimeoutError('Five-case measuredprojection exceeds10min200 resource bound')
                    return fitted
                result.fit = fit
            return result
        comparison.load = candidate_load
        comparison.run(args.reference,args.identity,args.prepared,args.original,args.output)
        stream.write(json.dumps({'kind': 'footer', 'completed': len(durations),
                                 'reportSha256': hashlib.sha256(args.output.read_bytes()).hexdigest()})+'\n')
        stream.flush()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    for name in ('reference','identity','prepared','original','output'):
        parser.add_argument(name,type=pathlib.Path)
    parser.add_argument('--compare-one-frozen-case',action='store_true',required=True)
    parser.add_argument('--worker',action='store_true')
    args = parser.parse_args()
    if args.worker:
        worker(args)
    else:
        if args.output.exists() or args.output.with_suffix('.jsonl').exists():
            raise ValueError('No evidence overwrite')
        try:
            completed = subprocess.run([sys.executable,'-B',__file__,*sys.argv[1:],'--worker'],timeout=600,
                                       creationflags=0x08000000 if os.name == 'nt' else 0)
            sys.exit(completed.returncode)
        except subprocess.TimeoutExpired:
            print('HARD10min processbound; partial journal preserved; no successful complete report')
            sys.exit(124)
