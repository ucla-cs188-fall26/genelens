"""Read-only import timing; not inference, parity, or acceptance evidence."""
import importlib
import json
import time

started = time.perf_counter()
for name in ("numpy", "sklearn", "sklearn.svm._libsvm"):
    before = time.perf_counter()
    print(json.dumps({"diagnosticOnly": True, "stage": "import-begin", "module": name}), flush=True)
    module = importlib.import_module(name)
    print(json.dumps({"diagnosticOnly": True, "stage": "import-end", "module": name,
                      "version": getattr(module, "__version__", None),
                      "durationMs": (time.perf_counter() - before) * 1000,
                      "elapsedMs": (time.perf_counter() - started) * 1000}), flush=True)
