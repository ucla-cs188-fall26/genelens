"""Private local inference using bundled numeric model and verified parity chain."""
import hashlib
import importlib.util
import json
import pathlib
import sys


def read_json(path,limit=4194304):
    with path.open('rb') as stream:raw=stream.read(limit+1)
    if len(raw)>limit:raise ValueError('Evidence exceeds bound')
    return json.loads(raw),hashlib.sha256(raw).hexdigest()


def infer(directory,payload):
    spec=importlib.util.spec_from_file_location('predictor',pathlib.Path(__file__).with_name('numeric-predictor.py'))
    numeric=importlib.util.module_from_spec(spec);spec.loader.exec_module(numeric)
    manifest,_=read_json(directory/'model-manifest.json',65536)
    validation,validation_hash=read_json(directory/'validation.json')
    parity,parity_hash=read_json(directory/'numeric-parity.json')
    identity=manifest['model']
    if payload.get('model')!=identity or identity['validationSha256']!=validation_hash or identity['paritySha256']!=parity_hash or parity.get('numericRuntimeParityVerified') is not True or parity.get('candidateValidationSha256')!=validation_hash or parity.get('candidateArtifactSha256')!=identity['artifactSha256'] or validation.get('artifactSha256')!=identity['artifactSha256'] or parity.get('goldArtifactSha256')!=validation.get('goldArtifactSha256') or parity.get('identityReportSha256')!=validation.get('identityReportSha256'):
        raise ValueError('Immutable model/validation/parity identity differs')
    outcomes=parity.get('outcomes',[])
    if len(outcomes)!=3 or [item.get('fraction') for item in outcomes]!=[0,.1,.25] or any(item.get('passed') is not True or item.get('samples')!=752 for item in outcomes) or parity.get('tolerances')!={'atol':1e-10,'rtol':1e-8}:raise ValueError('Complete numeric parity evidence required')
    markers=(directory/'GRCH37.sites').read_text().splitlines()
    # Verified flag is derived only from separately hashed successful evidence,
    # never accepted from scientific request JSON or patched into saved report.
    trusted={**validation,'numericRuntimeParityVerified':True}
    return numeric.predict(directory/'classifier.npz',trusted,payload.get('dosages'), 'GRCh37',markers)


if __name__=='__main__':
    if len(sys.argv)!=2:raise SystemExit('Bundled model directory required')
    try:
        raw=sys.stdin.buffer.read(524289)
        if len(raw)>524288:raise ValueError('Inference input exceeds bound')
        print(json.dumps(infer(pathlib.Path(sys.argv[1]).resolve(),json.loads(raw))))
    except Exception as error:
        print(str(error),file=sys.stderr)
        raise SystemExit(1)
