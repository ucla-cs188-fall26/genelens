import importlib.util
from pathlib import Path
from types import SimpleNamespace


def audit_module():
    path=Path(__file__).resolve().parents[2]/'problems'/'v4'/'audit-research-environment.py'
    spec=importlib.util.spec_from_file_location('research_environment_audit',path)
    module=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_dependency_closure_includes_transitive_and_test_extra_but_not_optional_docs(tmp_path,monkeypatch):
    module=audit_module()
    packages={
        'biolens-research':SimpleNamespace(version='0.1.0',requires=['runtime>=1','pytest>=8; extra == "test"','sphinx; extra == "docs"']),
        'runtime':SimpleNamespace(version='1.0',requires=['transitive>=2']),
        'transitive':SimpleNamespace(version='2.0',requires=['runtime>=1']),
        'pytest':SimpleNamespace(version='9.0',requires=[]),
    }
    monkeypatch.setattr(module.metadata,'distribution',lambda name:packages[name])
    monkeypatch.setattr(module.metadata,'version',lambda name:packages[name].version)
    pins=tmp_path/'constraints.txt'
    pins.write_text('runtime==1.0\ntransitive==2.0\npytest==9.0\nsetuptools==70.2.0\n')
    result=module.audit(pins)
    assert result['passed'] and set(result['installed_closure'])==set(packages)
    assert result['unused_pins']==['setuptools']
    pins.write_text('runtime==1.0\npytest==9.0\n')
    result=module.audit(pins)
    assert not result['passed'] and any('transitive' in failure for failure in result['failures'])


def test_mismatched_pin_and_unsatisfied_installed_requirement_both_fail(tmp_path,monkeypatch):
    module=audit_module()
    packages={'biolens-research':SimpleNamespace(version='0.1.0',requires=['runtime>=2']),
              'runtime':SimpleNamespace(version='1.0',requires=[])}
    monkeypatch.setattr(module.metadata,'distribution',lambda name:packages[name])
    monkeypatch.setattr(module.metadata,'version',lambda name:packages[name].version)
    pins=tmp_path/'constraints.txt';pins.write_text('runtime==2.0\n')
    result=module.audit(pins)
    assert not result['passed'] and len(result['failures'])==2
