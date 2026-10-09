import hashlib
import importlib.metadata
import json
from pathlib import Path
from biolens_research import rare_experiments
from biolens_research.rare_evidence import MODEL_VERSION


def test_experiment_provenance_identifies_actual_scientific_sources_and_versions():
    result=rare_experiments.experiment_provenance()
    assert result['model_version']==MODEL_VERSION
    root=Path(rare_experiments.__file__).parent
    assert set(result['source_sha256'])=={'rare_experiments.py','rare.py','rare_evidence.py','rare_models.py','solver.py'}
    for name,digest in result['source_sha256'].items():
        assert digest==hashlib.sha256((root/name).read_bytes()).hexdigest()
    for name,version in result['libraries'].items():
        assert version==importlib.metadata.version(name)
    assert result['python'] and result['platform']
    assert 'not raw cumulative' in result['robust_radius_domain']
    assert json.loads(json.dumps(result))==result
