"""Opt-in offline ancestry-group validation. Never estimates admixture fractions."""
import argparse
import hashlib
import importlib.util
import json
import pathlib
import platform
import re
import math

spec = importlib.util.spec_from_file_location('reference_inspector', pathlib.Path(__file__).with_name('inspect-reference.py'))
inspector = importlib.util.module_from_spec(spec)
spec.loader.exec_module(inspector)
IDENTITY_SCOPE = 'Exact unique ordered row fingerprints at 64 dispersed GRCh37 chromosome 1/22 markers; not whole-matrix call equivalence'


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def additional_missing_count(total,existing,fraction):
    if type(total) is not int or type(existing) is not int or not 0<=existing<=total or total<=0 or fraction not in (0,.1,.25):raise ValueError('Invalid predeclared missing-call stress')
    return max(0,int(total*fraction)-existing)


def require_identity(report, fresh, sample_ids, site_lines=None):
    if report.get('schema') != 'biolens-reference-fingerprint-check/1' or report.get('identityUnverified') is not False or report.get('identityScope') != IDENTITY_SCOPE:
        raise ValueError('Exact accepted fingerprint identity scope required')
    if fresh['upstreamCommit'] != inspector.COMMIT or report.get('reference', {}).get('upstreamCommit') != inspector.COMMIT:
        raise ValueError('Pinned reference version mismatch')
    for name, artifact in fresh['artifacts'].items():
        if report['reference'].get('artifacts', {}).get(name) != artifact:
            raise ValueError('Fresh artifact hash/provenance mismatch: ' + name)
    rows = report.get('comparison', {}).get('fingerprintRows', [])
    if len(rows) != 2504 or len(sample_ids) != 2504 or len(set(sample_ids)) != 2504:
        raise ValueError('All 2504 unique identities must be checked')
    for index, (row, sample) in enumerate(zip(rows, sample_ids)):
        if row != {'matrixRow': index, 'declaredSample': sample, 'matchedSamples': [sample], 'status': 'exact-ordered-match'}:
            raise ValueError('Incomplete/nonunique/reordered sample fingerprint proof')
    expected=[]
    for chrom in ('1','22'):
        subset=[site for site in (site_lines or []) if site.startswith(chrom+':')]
        if len(subset)<32:raise ValueError('Pinned marker order required')
        expected.extend(subset[index*(len(subset)-1)//31] for index in range(32))
    if report.get('availabilityPolicy')!='biolens-official-marker-availability/2-64':raise ValueError('Declared availability QC policy required')
    selections=report.get('slotSelections',[])
    if len(selections)!=64:raise ValueError('Exactly 64 declared slot decisions required')
    used=set()
    for planned,decision in zip(expected,selections):
        planned_row=site_lines.index(planned)
        candidates=sorted([row for row,key in enumerate(site_lines) if key.split(':')[0]==planned.split(':')[0] and row not in used],key=lambda row:(abs(row-planned_row),row))[:5]
        attempts=decision.get('candidates',[])
        if decision.get('plannedRow')!=planned_row or decision.get('plannedMarker')!=planned or not 1<=len(attempts)<=5:raise ValueError('Invalid deterministic slot plan')
        for ordinal,attempt in enumerate(attempts):
            row=candidates[ordinal]
            if attempt.get('row')!=row or attempt.get('marker')!=site_lines[row]:raise ValueError('Candidate order differs from declared QC policy')
            if ordinal<len(attempts)-1:
                if attempt.get('exclusion') not in ('absent-exact-position','incompatible-alleles','unsupported-official-diploid'):raise ValueError('Undeclared marker exclusion')
            elif attempt.get('selected') is not True or not re.fullmatch('[0-9a-f]{64}',attempt.get('officialColumnSha256','')):raise ValueError('Selected official column proof missing')
        selected=attempts[-1]['row']
        if decision.get('selectedRow')!=selected or decision.get('selectedMarker')!=site_lines[selected]:raise ValueError('Selected marker identity mismatch')
        used.add(selected)
    if report.get('markers')!=[decision['selectedMarker'] for decision in selections] or report.get('comparison',{}).get('allRowsExactUniqueOrdered') is not True or not report.get('ranges') or not report.get('validators'):
        raise ValueError('Independent marker acquisition provenance missing')
    for chrom in ('1','22'):
        header=report.get('headers',{}).get(chrom,{})
        if len(header.get('samples',[]))!=2504 or len(set(header['samples']))!=2504 or set(header['samples'])!=set(sample_ids) or not re.fullmatch('[0-9a-f]{64}',header.get('sha256','')):
            raise ValueError('Complete official sample-header provenance required')
    for evidence in report['ranges']:
        if not evidence.get('url', '').startswith('https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/release/20130502/') or not re.fullmatch('[0-9a-f]{64}', evidence.get('sha256', '')):
            raise ValueError('Invalid official acquisition evidence')
        validator=report['validators'].get(evidence['url'])
        if not isinstance(validator,(list,tuple)) or len(validator)!=3 or not any(isinstance(value,str) and value for value in validator[:2]) or type(validator[2]) is not int or not 0<=evidence.get('start',-1)<=evidence.get('end',-1)<validator[2] or evidence['end']-evidence['start']+1>262144:
            raise ValueError('Invalid resource validator/range bound')


def validation_gate(metrics, criteria, train=None, holdout=None):
    try:
        keys=('minBalancedAccuracy','maxBrierScore','minConfidentCoverage')
        if not isinstance(criteria,dict) or set(criteria)!=set(keys) or any(type(criteria[key]) not in (int,float) or not math.isfinite(criteria[key]) or not 0<=criteria[key]<=1 for key in keys):return False
        if not train or not holdout or len(set(train))!=len(train) or len(set(holdout))!=len(holdout) or set(train)&set(holdout) or set(train)|set(holdout)!=set(range(2504)):return False
        if len(metrics)!=3 or [item['markerDropoutFraction'] for item in metrics]!=[0,.1,.25]:return False
        if metrics[2].get('qcRejectedFraction')!=1 or metrics[2].get('confidentCoverage')!=0:return False
        return all(item['holdoutSamples']==len(holdout) and all(math.isfinite(item[key]) for key in ('balancedAccuracy','brierScore','confidentCoverage','logLoss')) for item in metrics) and all(item.get('qcRejectedFraction')==0 and item['balancedAccuracy']>=criteria[keys[0]] and item['brierScore']<=criteria[keys[1]] and item['confidentCoverage']>=criteria[keys[2]] for item in metrics[:2])
    except (KeyError,TypeError,ValueError):return False


def fit(directory, identity_path, destination, criteria, seed):
    if destination.exists():
        raise ValueError('Output directory exists; refusing to overwrite evidence')
    # Import ML libraries only after an explicit command, never on inspection.
    import numpy as np
    import sklearn
    from sklearn.decomposition import PCA
    from sklearn.svm import SVC
    from sklearn.pipeline import make_pipeline
    from sklearn.model_selection import train_test_split
    from sklearn.metrics import balanced_accuracy_score, confusion_matrix, log_loss

    fresh = inspector.inspect(directory,builds=('37',))
    with identity_path.open('rb') as stream:
        raw_report = inspector.bounded_read(stream,4194304)
    identity = json.loads(raw_report)
    samples = [line.split()[0] for line in (directory/'samples.panel').read_text().splitlines()[1:] if line.strip()]
    require_identity(identity, fresh, samples,(directory/'GRCH37.sites').read_text().splitlines())
    source = (directory/'pca.py').read_text()
    labels = np.array([int(value) for value in re.search(r'^_str = "([0-4|]+)"', source, re.MULTILINE)[1].split('|')])
    sites = (directory/'GRCH37.sites').read_text().splitlines()
    with inspector.gzip.open(directory/'GRCH37.sites.bin.gz', 'rb') as stream:
        matrix = np.frombuffer(inspector.bounded_read(stream, len(sites)*2504), dtype=np.uint8).reshape(len(sites),2504).T
    train, holdout = train_test_split(np.arange(2504), test_size=.3, random_state=seed, stratify=labels)
    def model():
        return make_pipeline(PCA(n_components=4,whiten=True,svd_solver='randomized',random_state=seed), SVC(C=2,probability=True,random_state=seed))
    fitted = model().fit(matrix[train],labels[train])
    metrics, gold_labels, gold_probabilities, gold_pcs, gold_input_hashes, gold_sample_hashes = [], [], [], [], [], []
    for fraction in (0.0, .1, .25):
        values = matrix[holdout].copy()
        # Exact dropout counts: <=10% is supported; 25% is negative QC stress.
        rng=np.random.default_rng(seed+int(fraction*1000))
        for row in range(len(values)):
            available=np.flatnonzero(values[row]!=3)
            additional=additional_missing_count(values.shape[1],int(np.sum(values[row]==3)),fraction)
            missing=rng.choice(available,size=additional,replace=False)
            values[row,missing]=3
        probabilities = fitted.predict_proba(values)
        prediction = fitted.predict(values)
        gold_labels.append(prediction)
        gold_probabilities.append(probabilities)
        gold_pcs.append(fitted.named_steps['pca'].transform(values))
        gold_input_hashes.append(hashlib.sha256(values.tobytes()).hexdigest())
        gold_sample_hashes.append([hashlib.sha256(row.tobytes()).hexdigest() for row in values])
        one_hot = np.eye(5)[labels[holdout]]
        confidence = probabilities[np.arange(len(prediction)),prediction]
        qc_rejected=(values!=3).mean(axis=1)<.9
        metrics.append({'markerDropoutFraction':fraction,'holdoutSamples':len(holdout),'balancedAccuracy':float(balanced_accuracy_score(labels[holdout],prediction)),'brierScore':float(np.mean(np.sum((probabilities-one_hot)**2,axis=1))),'logLoss':float(log_loss(labels[holdout],probabilities,labels=np.arange(5))),'confidentCoverage':float(np.mean((confidence>=.65)&~qc_rejected)),'qcRejectedFraction':float(np.mean(qc_rejected)),'confusionMatrix':confusion_matrix(labels[holdout],prediction,labels=np.arange(5)).tolist()})
    passed = validation_gate(metrics, criteria,train.tolist(),holdout.tolist())
    # Preserve evaluated train model; don't silently refit on holdout afterwards.
    pca, svc = fitted.named_steps['pca'], fitted.named_steps['svc']
    if destination.exists():
        raise ValueError('Output directory exists; refusing to overwrite evidence')
    destination.mkdir(parents=True)
    artifact = destination/'classifier.npz'
    with artifact.open('xb') as stream:
        np.savez_compressed(stream,pca_mean=pca.mean_,pca_components=pca.components_,pca_variance=pca.explained_variance_,support_vectors=svc.support_vectors_,support_indices=svc.support_,dual_coef=svc._dual_coef_,intercept=svc._intercept_,classes=svc.classes_,n_support=svc.n_support_,probA=svc.probA_,probB=svc.probB_,gamma=np.array(svc._gamma),train_rows=train,holdout_rows=holdout)
    gold_path=destination/'parity-gold.npz'
    with gold_path.open('xb') as stream:
        np.savez_compressed(stream,labels=np.array(gold_labels),probabilities=np.array(gold_probabilities),pcs=np.array(gold_pcs),holdout_rows=holdout)
    report = {'schema':'biolens-ancestry-classifier-validation/1','goldArtifactSha256':hashlib.sha256(gold_path.read_bytes()).hexdigest(),'goldRowInputSha256':gold_input_hashes,'goldSampleInputSha256':gold_sample_hashes,'goldProtocol':{'fractions':[0,.1,.25],'holdoutRows':holdout.tolist(),'seed':seed,'atol':1e-10,'rtol':1e-8},'modelVersion':'peddy-derived-seeded-heldout-1','validated':passed,'qcProtocol':{'minimumCallRate':.9,'supportedDropout':[0,.1],'negativeDropout':.25,'negativeExpectedUnknownFraction':1,'confidence':'Assigned decision class probability, not unrelated maximum'},'validationScope':'Internal stratified 70/30 holdout of pinned 1000 Genomes reference plus synthetic missing-call dropout; not worldwide or clinical validation','criteria':criteria,'metrics':metrics,'seed':seed,'dependencies':{'python':platform.python_version(),'numpy':np.__version__,'sklearn':sklearn.__version__},'reference':fresh,'identityReportSha256':hashlib.sha256(raw_report).hexdigest(),'markerOrderSha256':digest(sites),'sampleOrderSha256':digest(samples),'artifactSha256':hashlib.sha256(artifact.read_bytes()).hexdigest(),'model':{'pcaComponents':4,'whiten':True,'svdSolver':'randomized','C':2,'kernel':'rbf','probabilityCalibration':'SVC internal cross-validation within training rows only','unknownBelowConfidence':.65},'limitations':['Classifier confidence is not admixture percentages.','Reference identity is fingerprint-scoped, not full-matrix equivalence.','Dropout uses published missing code 3; this adaptation needs independent cohort/subpopulation validation.','NPZ contains numeric arrays only, not a pickle or ready-to-load sklearn estimator. A future predictor needs parity tests.','Build/allele mismatch or insufficient compatible markers must return UNKNOWN, not class confidence.']}
    with (destination/'validation.json').open('x') as stream:stream.write(json.dumps(report,indent=2))
    return report


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory',type=pathlib.Path)
    parser.add_argument('identity_report',type=pathlib.Path)
    parser.add_argument('destination',type=pathlib.Path)
    parser.add_argument('--fit-and-validate',action='store_true',required=True)
    parser.add_argument('--seed',type=int,default=42)
    parser.add_argument('--min-balanced-accuracy',type=float)
    parser.add_argument('--max-brier-score',type=float)
    parser.add_argument('--min-confident-coverage',type=float)
    args=parser.parse_args()
    values=(args.min_balanced_accuracy,args.max_brier_score,args.min_confident_coverage)
    criteria=None
    if any(value is not None for value in values):
        if any(value is None for value in values) or not all(0<=value<=1 for value in values):
            parser.error('Declare all three finite criteria within [0,1]')
        criteria=dict(zip(('minBalancedAccuracy','maxBrierScore','minConfidentCoverage'),values))
    print(json.dumps(fit(args.directory,args.identity_report,args.destination,criteria,args.seed),indent=2))
