"""JSON stdin/stdout bridge for the BioLens web server."""
import importlib
import json
import sys
import contextlib
import numpy as np

def run(kind,payload):
    if kind not in ['rare','tissue','nanopore']:
        raise ValueError('Unknown research prototype.')
    module=importlib.import_module('.'+kind,__package__)
    return module.web_run(payload)

def plain(value):
    if isinstance(value,dict):return {str(k):plain(v) for k,v in value.items()}
    if isinstance(value,(list,tuple)):return [plain(v) for v in value]
    if isinstance(value,np.ndarray):return plain(value.tolist())
    if isinstance(value,(np.integer,np.floating,np.bool_)):return plain(value.item())
    if isinstance(value,float) and not np.isfinite(value):return None
    return value

if __name__=='__main__':
    try:
        request=json.load(sys.stdin)
        # Keep Pyomo and library logging off the JSON protocol.
        with contextlib.redirect_stdout(sys.stderr):
            result=run(sys.argv[1],request)
        print(json.dumps(plain(result),allow_nan=False))
    except Exception as error:
        print(json.dumps({'error':str(error)}))
        sys.exit(1)
