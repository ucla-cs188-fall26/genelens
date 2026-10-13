"""Independent saved-array parity check; never refits or rewrites candidates."""
import argparse
import hashlib
import io
import json
import pathlib
import zipfile
import importlib.util


def module(name,file):
    spec=importlib.util.spec_from_file_location(name,pathlib.Path(__file__).with_name(file))
    result=importlib.util.module_from_spec(spec);spec.loader.exec_module(result);return result


def bounded_json(path):
    with path.open('rb') as stream:raw=stream.read(4194305)
    if len(raw)>4194304:raise ValueError('JSON evidence exceeds bound')
    return json.loads(raw),hashlib.sha256(raw).hexdigest()


def parity(directory,identity_path,candidate):
    import numpy as np
    validator=module('validation','validate-classifier.py')
    numeric=module('numeric','numeric-predictor.py')
    report,report_hash=bounded_json(candidate/'validation.json')
    identity,identity_hash=bounded_json(identity_path)
    fresh=validator.inspector.inspect(directory,builds=('37',))
    samples=[line.split()[0] for line in (directory/'samples.panel').read_text().splitlines()[1:] if line.strip()]
    sites=(directory/'GRCH37.sites').read_text().splitlines()
    validator.require_identity(identity,fresh,samples,sites)
    if report['identityReportSha256']!=identity_hash or report['reference']!=fresh or report['markerOrderSha256']!=validator.digest(sites) or report['sampleOrderSha256']!=validator.digest(samples):raise ValueError('Fresh reference/input proof differs from candidate')
    arrays=numeric.load_numeric_model(candidate/'classifier.npz',report)
    rows=arrays['holdout_rows']
    if not validator.validation_gate(report['metrics'],report['criteria'],arrays['train_rows'].tolist(),rows.tolist()):raise ValueError('Candidate internal validation gates do not pass')
    if len(rows)!=752 or report['goldProtocol']!={'fractions':[0,.1,.25],'holdoutRows':rows.tolist(),'seed':report['seed'],'atol':1e-10,'rtol':1e-8}:raise ValueError('Predetermined gold protocol mismatch')
    with (candidate/'parity-gold.npz').open('rb') as stream:gold_bytes=stream.read(8388609)
    if len(gold_bytes)>8388608 or hashlib.sha256(gold_bytes).hexdigest()!=report['goldArtifactSha256']:raise ValueError('Gold bytes digest/size mismatch')
    with zipfile.ZipFile(io.BytesIO(gold_bytes)) as archive:
        if sum(item.file_size for item in archive.infolist())>8388608:raise ValueError('Gold inflated size bound')
    with np.load(io.BytesIO(gold_bytes),allow_pickle=False) as saved:gold={key:saved[key] for key in saved.files}
    if set(gold)!={'labels','probabilities','pcs','holdout_rows'} or gold['labels'].shape!=(3,752) or gold['probabilities'].shape!=(3,752,5) or gold['pcs'].shape!=(3,752,4) or not np.array_equal(gold['holdout_rows'],rows):raise ValueError('Gold dimensions/row identity mismatch')
    with validator.inspector.gzip.open(directory/'GRCH37.sites.bin.gz','rb') as stream:
        matrix=np.frombuffer(validator.inspector.bounded_read(stream,23770*2504),dtype=np.uint8).reshape(23770,2504).T
    outcomes=[]
    for index,fraction in enumerate((0,.1,.25)):
        values=matrix[rows].copy();rng=np.random.default_rng(report['seed']+int(fraction*1000))
        for row in range(len(values)):
            available=np.flatnonzero(values[row]!=3)
            count=validator.additional_missing_count(23770,int(np.sum(values[row]==3)),fraction)
            values[row,rng.choice(available,size=count,replace=False)]=3
        if hashlib.sha256(values.tobytes()).hexdigest()!=report['goldRowInputSha256'][index]:raise ValueError('Regenerated exact sample/mask input differs')
        if [hashlib.sha256(row.tobytes()).hexdigest() for row in values]!=report['goldSampleInputSha256'][index]:raise ValueError('Regenerated per-sample input differs')
        labels,probabilities,pcs=numeric.raw_numeric_prediction(arrays,values)
        assigned=probabilities[np.arange(752),labels]
        gold_assigned=gold['probabilities'][index,np.arange(752),gold['labels'][index]]
        rejected=(values!=3).mean(axis=1)<.9
        passed=np.array_equal(labels,gold['labels'][index]) and np.allclose(probabilities,gold['probabilities'][index],atol=1e-10,rtol=1e-8) and np.allclose(pcs,gold['pcs'][index],atol=1e-10,rtol=1e-8) and np.allclose(assigned,gold_assigned,atol=1e-10,rtol=1e-8) and (np.all(rejected) if fraction==.25 else not np.any(rejected))
        outcomes.append({'fraction':fraction,'samples':752,'passed':bool(passed),'maximumProbabilityError':float(np.max(np.abs(probabilities-gold['probabilities'][index]))),'maximumPCError':float(np.max(np.abs(pcs-gold['pcs'][index]))),'qcUnknownFraction':float(np.mean(rejected))})
    return {'schema':'biolens-numeric-classifier-parity/1','numericRuntimeParityVerified':all(item['passed'] for item in outcomes),'candidateValidationSha256':report_hash,'candidateArtifactSha256':report['artifactSha256'],'goldArtifactSha256':report['goldArtifactSha256'],'identityReportSha256':identity_hash,'reference':fresh,'outcomes':outcomes,'tolerances':{'atol':1e-10,'rtol':1e-8},'interpretation':'Internal numeric prediction parity only; classifier confidence is not admixture percentages.'}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory',type=pathlib.Path);parser.add_argument('identity_report',type=pathlib.Path);parser.add_argument('candidate',type=pathlib.Path);parser.add_argument('--report-output',type=pathlib.Path,required=True)
    args=parser.parse_args()
    if args.report_output.exists() or not args.report_output.parent.is_dir():parser.error('New exact output with existing parent required')
    try:result=parity(args.directory,args.identity_report,args.candidate)
    except Exception as error:result={'numericRuntimeParityVerified':False,'error':str(error)}
    with args.report_output.open('x') as stream:stream.write(json.dumps(result,indent=2))
    print(json.dumps({'reportOutput':str(args.report_output),'numericRuntimeParityVerified':result['numericRuntimeParityVerified'],'error':result.get('error')}))
    if not result['numericRuntimeParityVerified']:raise SystemExit(1)
