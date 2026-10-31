"""Diagnostic-only original CLI invocation; no model or generation replacements."""
import argparse
import faulthandler
import json
import os
from pathlib import Path
import runpy
import sys
import time

parser = argparse.ArgumentParser(add_help=False)
parser.add_argument("--trace", required=True)
options, original = parser.parse_known_args()
if not original or original[0] != "pretrained":
    raise SystemExit("Only the original pretrained CLI is supported.")
if os.environ.get("HF_HUB_OFFLINE") != "1" or os.environ.get("TRANSFORMERS_OFFLINE") != "1":
    raise SystemExit("Offline model/cache prerequisites are required.")
script = Path(__file__).resolve().parents[2] / "ml" / "function_dna.py"
started = time.perf_counter()
print(json.dumps({"diagnostic": "original-pretrained-start", "python": sys.version.split()[0], "offline": True}), flush=True)
with Path(options.trace).open("w", encoding="utf-8") as trace:
    faulthandler.enable(file=trace)
    faulthandler.dump_traceback_later(20, repeat=True, file=trace)
    sys.argv = [str(script), *original]
    try:
        runpy.run_path(str(script), run_name="__main__")
    finally:
        faulthandler.cancel_dump_traceback_later()
        print(json.dumps({"diagnostic": "original-pretrained-finally", "elapsedSeconds": time.perf_counter() - started}), flush=True)
