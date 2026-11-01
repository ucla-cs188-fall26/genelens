"""Opt-in server-child stack observation; no model or argument replacements."""
import atexit
import faulthandler
import json
import os
from pathlib import Path
import sys
import time

destination = os.environ.get("BIOLENS_PRETRAINED_STACK_OUTPUT")
if destination and Path(destination).is_absolute() and Path(sys.argv[0]).name == "function_dna.py" and sys.argv[1:2] == ["pretrained"]:
    directory = Path(destination)
    directory.mkdir(parents=True, exist_ok=True)
    trace = (directory / (str(os.getpid()) + ".stack.txt")).open("w", encoding="utf-8", buffering=1)
    started = time.perf_counter()
    trace.write(json.dumps({"phase": "python-site-start", "pid": os.getpid(), "parentPid": os.getppid(), "wallTime": time.time(), "command": "pretrained"}) + "\n")
    faulthandler.enable(file=trace)
    faulthandler.dump_traceback_later(20, repeat=True, file=trace)

    def finish():
        faulthandler.cancel_dump_traceback_later()
        trace.write(json.dumps({"phase": "python-site-exit", "elapsedSeconds": time.perf_counter() - started}) + "\n")
        trace.close()

    atexit.register(finish)
