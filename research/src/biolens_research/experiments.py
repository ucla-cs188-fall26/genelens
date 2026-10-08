"""Unified reproducible experiment entry point; each prototype owns its runner."""
import argparse
import importlib
import json
from pathlib import Path

def main():
    parser=argparse.ArgumentParser(description='BioLens simulation-based genetics research suite')
    parser.add_argument('project',choices=['rare','tissue','nanopore','all'])
    parser.add_argument('--config',type=Path)
    parser.add_argument('--output',type=Path,default=Path('research/results'))
    parser.add_argument('--quick',action='store_true',help='Run a short verification suite rather than the full configured benchmarks')
    args=parser.parse_args();config=json.loads(args.config.read_text()) if args.config else None
    projects=['rare','tissue','nanopore'] if args.project=='all' else [args.project]
    for project in projects:
        module=importlib.import_module('.'+project+'_experiments',__package__)
        print(f'Running {project}: simulated data, output={args.output}',flush=True)
        module.run(args.output,config=config,quick=args.quick)

if __name__=='__main__':main()
