"""Verify installed research/test dependency closure against explicit pins."""
import argparse
import importlib.metadata as metadata
import json
import platform
from pathlib import Path
from packaging.requirements import Requirement
from packaging.utils import canonicalize_name


def audit(constraints):
    pins={}
    for line in Path(constraints).read_text().splitlines():
        line=line.strip()
        if not line or line.startswith('#'):
            continue
        requirement=Requirement(line)
        specs=list(requirement.specifier)
        if len(specs)!=1 or specs[0].operator!='==':
            raise ValueError(f'Expected exact version pin: {line}')
        pins[canonicalize_name(requirement.name)]=specs[0].version
    pending=[('biolens-research','test')]
    visited=set()
    installed={}
    failures=[]
    while pending:
        name,extra=pending.pop()
        name=canonicalize_name(name)
        if (name,extra) in visited:
            continue
        visited.add((name,extra))
        try:
            distribution=metadata.distribution(name)
        except metadata.PackageNotFoundError:
            failures.append(f'Missing installed dependency: {name}')
            continue
        installed[name]=distribution.version
        if name!='biolens-research' and pins.get(name)!=distribution.version:
            failures.append(f'{name}: installed {distribution.version}, pin {pins.get(name)}')
        for dependency in distribution.requires or []:
            requirement=Requirement(dependency)
            if requirement.marker and not requirement.marker.evaluate({'extra':extra}):
                continue
            try:
                actual=metadata.version(requirement.name)
                if actual not in requirement.specifier:
                    failures.append(f'Unsatisfied dependency: {name} requires {requirement}, installed {actual}')
            except metadata.PackageNotFoundError:
                pass  # The dependency traversal reports its missing distribution.
            pending.append((requirement.name,''))
            pending.extend((requirement.name,value) for value in requirement.extras)
    return {'python':platform.python_version(),'platform':platform.platform(),
        'installed_closure':dict(sorted(installed.items())),
        'unused_pins':sorted(set(pins)-set(installed)),
        'failures':sorted(set(failures)),'passed':not failures}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--constraints',default='problems/v4/research-constraints-py313-win64.txt')
    args=parser.parse_args()
    result=audit(args.constraints)
    print(json.dumps(result,indent=2))
    raise SystemExit(0 if result['passed'] else 1)
