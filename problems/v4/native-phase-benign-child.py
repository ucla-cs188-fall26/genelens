"""Tiny fixed benign children for supervisor ownership tests; no browser/data."""
import importlib.util
import os
import pathlib
import re
import subprocess
import sys
import time

HERE=pathlib.Path(__file__).resolve().parent
def main(arguments):
    spec=importlib.util.spec_from_file_location('benign_preflight',HERE/'native-phase-supervisor-preflight.py')
    harness=importlib.util.module_from_spec(spec);spec.loader.exec_module(harness);harness.approved()
    if len(arguments)!=2 or arguments[0] not in harness.ROLES or not re.fullmatch('[0-9a-f]{32}',arguments[1]): raise ValueError('Exact harmless role/nonce required')
    role,nonce=arguments
    if harness.read('preflight-start.json').get('nonce')!=nonce: raise ValueError('Wrong fixed-stage nonce')
    handle=harness.StableProcess(os.getpid())
    try:harness.publish(role+'.json',{'pid':os.getpid(),'creationTimeHex':handle.creation,'role':role,'nonce':nonce})
    finally:handle.close()
    print(role+' pid='+str(os.getpid()),flush=True)
    if role=='clean':return
    if role=='timeout-parent':
        subprocess.Popen([sys.executable,'-B',str(pathlib.Path(__file__).resolve()),'descendant',nonce],shell=False,creationflags=subprocess.CREATE_NO_WINDOW)
    deadline=time.monotonic()+35
    while time.monotonic()<deadline:
        if role=='sentinel':
            try:
                if harness.read('sentinel-stop.json')=={'nonce':nonce}:return
            except (FileNotFoundError,ValueError):pass # Exclusive stop receipt may still be in its one write/fsync.
        time.sleep(.05)
    raise TimeoutError('Benign child reached independent35s bound')

if __name__=='__main__': main(sys.argv[1:])
