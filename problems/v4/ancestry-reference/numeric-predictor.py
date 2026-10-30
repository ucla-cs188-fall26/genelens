"""Offline numeric-array prediction candidate; blocked until parity is proved."""
import hashlib
import json
import pathlib
import zipfile
import io

# Trusted opt-in observer installed only by the original inference launcher.
_classifier_numeric_stage=None
_classifier_runtime='libsvm'


def numpy_runtime():
    import importlib.util
    path=pathlib.Path(__file__).with_name('numpy_svc_runtime.py')
    spec=importlib.util.spec_from_file_location('biolens_numpy_svc_runtime',path)
    runtime=importlib.util.module_from_spec(spec);spec.loader.exec_module(runtime)
    return runtime


def unknown(reason):
    return {'classification':'UNKNOWN','reason':reason,'interpretation':'No admixture percentages; categorical classifier only.'}


def assigned_confidence(probabilities,classification):
    return float(probabilities[classification])


def predict(artifact, report, dosages, assembly, ordered_markers):
    try:
        return _predict(artifact, report, dosages, assembly, ordered_markers)
    except (ValueError,TypeError,KeyError,IndexError,AttributeError,OSError,ImportError,zipfile.BadZipFile) as error:
        return unknown('Rejected numeric prediction inputs/artifact: '+str(error))


def load_numeric_model(artifact, report):
    # Original numeric-stage labels describe original sklearn/libsvm imports.
    # The alternate path keeps outer stage diagnostics, without mislabeling its
    # metadata-only version check as those imports.
    stage=_classifier_numeric_stage if _classifier_runtime=='libsvm' else None
    if stage:stage('numpy-begin')
    import numpy as np
    if stage:stage('numpy-end');stage('sklearn-begin')
    if _classifier_runtime=='numpy-v1':
        from importlib.metadata import version
        sklearn_version=version('scikit-learn')
    elif _classifier_runtime=='libsvm':
        import sklearn
        sklearn_version=sklearn.__version__
        if stage:stage('sklearn-end');stage('libsvm-begin')
        from sklearn.svm import _libsvm
        if stage:stage('libsvm-end')
    else:raise ValueError('Unsupported classifier numeric runtime')
    dependencies=report.get('dependencies',{})
    if dependencies.get('numpy')!=np.__version__ or dependencies.get('sklearn')!=sklearn_version:
        raise ValueError('Pinned numeric dependency versions differ')
    if stage:stage('artifact-begin')
    artifact=pathlib.Path(artifact)
    with artifact.open('rb') as stream:artifact_bytes=stream.read(8388609)
    if len(artifact_bytes)>8388608 or hashlib.sha256(artifact_bytes).hexdigest()!=report.get('artifactSha256'):
        raise ValueError('Numeric artifact digest/size mismatch')
    with zipfile.ZipFile(io.BytesIO(artifact_bytes)) as archive:
        if sum(item.file_size for item in archive.infolist())>8388608:
            raise ValueError('Numeric artifact inflated size exceeds bound')
    if stage:stage('artifact-end');stage('npz-begin')
    with np.load(io.BytesIO(artifact_bytes),allow_pickle=False) as saved:
        arrays={key:saved[key] for key in saved.files}
    if stage:stage('npz-end');stage('validation-begin')
    required={'pca_mean','pca_components','pca_variance','support_vectors','support_indices','dual_coef','intercept','classes','n_support','probA','probB','gamma','train_rows','holdout_rows'}
    if set(arrays)!=required or any(value.dtype.kind not in 'ifu' or not np.isfinite(value).all() for value in arrays.values()):
        raise ValueError('Malformed numeric model arrays')
    support=arrays['support_vectors'].shape[0]
    shapes={'pca_mean':(23770,),'pca_components':(4,23770),'pca_variance':(4,),'support_vectors':(support,4),'support_indices':(support,),'dual_coef':(4,support),'intercept':(10,),'classes':(5,),'n_support':(5,),'probA':(10,),'probB':(10,),'gamma':()}
    integer_keys=('support_indices','n_support','classes','train_rows','holdout_rows')
    if any(arrays[key].shape!=shape for key,shape in shapes.items()) or any(arrays[key].dtype.kind not in 'iu' for key in integer_keys) or not np.array_equal(arrays['classes'],np.arange(5)) or np.any(arrays['pca_variance']<=0) or not 1<=support<=2504 or arrays['n_support'].sum()!=support or np.any(arrays['n_support']<0) or np.any(arrays['support_indices']<0) or np.any(arrays['support_indices']>=len(arrays['train_rows'])) or float(arrays['gamma'])<=0:
        raise ValueError('Numeric model dimensions/classes invalid')
    if stage:stage('validation-end')
    return arrays


def raw_numeric_prediction(arrays, values):
    import numpy as np
    transformed=np.ascontiguousarray(((np.asarray(values,dtype=np.float64)-arrays['pca_mean'])@arrays['pca_components'].T/np.sqrt(arrays['pca_variance'])))
    if _classifier_runtime=='numpy-v1':
        labels,probabilities=numpy_runtime().predict_pcs(arrays,transformed)
        return labels,probabilities,transformed
    if _classifier_runtime!='libsvm':raise ValueError('Unsupported classifier numeric runtime')
    from sklearn.svm import _libsvm
    arguments=(transformed,arrays['support_indices'].astype(np.int32),np.ascontiguousarray(arrays['support_vectors']),arrays['n_support'].astype(np.int32),np.ascontiguousarray(arrays['dual_coef']),arrays['intercept'],arrays['probA'],arrays['probB'])
    parameters={'svm_type':0,'kernel':'rbf','degree':3,'cache_size':200,'coef0':0,'gamma':float(arrays['gamma'])}
    probabilities=_libsvm.predict_proba(*arguments,**parameters)
    labels=_libsvm.predict(*arguments,**parameters).astype(int)
    return labels,probabilities,transformed


def _predict(artifact, report, dosages, assembly, ordered_markers):
    if report.get('validated') is not True or report.get('numericRuntimeParityVerified') is not True:
        return unknown('Internal validation and numeric/libsvm parity proof required')
    if assembly not in ('hg19','GRCh37'):
        return unknown('Model is declared for GRCh37; incompatible build')
    marker_hash=hashlib.sha256(json.dumps(ordered_markers,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    if len(ordered_markers)!=23770 or marker_hash!=report.get('markerOrderSha256') or len(dosages)!=23770 or any(type(value) is not int or value not in (0,1,2,3) for value in dosages):
        return unknown('Exact ordered build/position/REF/ALT markers and diploid dosages required')
    if sum(value!=3 for value in dosages)/len(dosages)<.9:
        return unknown('Insufficient nonmissing genotype coverage')
    arrays=load_numeric_model(artifact,report)
    labels,probabilities,_=raw_numeric_prediction(arrays,[dosages])
    classification=int(labels[0])
    confidence=assigned_confidence(probabilities[0],classification)
    output={'classification':['AFR','AMR','EAS','EUR','SAS'][classification] if confidence>=.65 else 'UNKNOWN','classifierConfidence':confidence,'interpretation':'Class confidence is not an ancestry/admixture percentage.'}
    if _classifier_runtime=='numpy-v1':
        output['numericRuntime']={'id':'biolens-numpy-svc-v1','numpyVersion':report['dependencies']['numpy'],'implementationSha256':hashlib.sha256(pathlib.Path(__file__).with_name('numpy_svc_runtime.py').read_bytes()).hexdigest()}
    return output
