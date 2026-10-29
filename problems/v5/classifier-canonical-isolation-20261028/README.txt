CONTROLLED DIAGNOSTIC ONLY -- not the application runtime or acceptance proof.

The original selected Python executable runs both arms. The inherited arm uses
its ordinary installed environment. The isolated arm uses -I -S and canonical
packages independently installed from seven exact, registry-hash-verified wheels
(the six primary packages plus joblib's required cloudpickle transitive).
site.addsitedir executes only the installed wheel .pth files; original trusted
classifier helper directory is retained. No fake parent modules or extension
leaf loading is used. Original model source, dependency checks, complete saved
parity identity chain, input QC, stdout and 30000ms inference deadline remain.

The experiment injects only a controlled execute transport into the original
server adapter, runs original public HG00096 inference once per arm and records
each result independently. It does not claim VCF/browser/full-suite acceptance.
It does not regenerate the full752x3 numeric parity; use original check script
through bootstrap.py --entry parity to produce that separately recorded proof.
Inherited-versus-isolated changes site hooks, locations AND optional package
availability. Timing differences cannot establish pandas/pyarrow causation.
No application environment, shared pythonRuntime or normal verifier is changed.

Exact mandatory pins: numpy2.4.3/scipy1.17.1/scikit-learn1.9.1/joblib1.6.0/
narwhals2.26.0/threadpoolctl3.7.0/cloudpickle3.1.2, Python3.13.14. Optional pandas3.0.3 and
pyarrow25.0.1 are present in the inherited baseline, absent from isolated site.
This is WindowsCPython313-specific experimental installation, not portable setup.

Actual wheel/install evidence and new reports are under
D:/BioLens-Verification-Archive/experiments/classifier-canonical-20261028-a/.
No package was uninstalled/upgraded in the user's existing Python environment.

Recorded outcomes (all retained, no retry replacing failures):
- comparison-a rejected before inference because the initial diagnostic input
  lacked compact provenance. It is invalid timing evidence.
- comparison-b inherited inference passed in16914.7692ms; isolated failed because
  the initial six-package site omitted required transitive cloudpickle.
- diagnosis-c confirmed missing cloudpickle, not a model result.
- complete-closure-d with all seven packages passed original public inference
  in19417.5241ms, confidence0.9957118549752025,23770matched markers. It was slower
  in observed wall time than inherited, so no startup mitigation is established.
- original-parity-e ran the unchanged check-numeric-parity.py against original
  reference, identity report, candidate and saved gold. All752samples at each
  of0/.1/.25missingness passed, with original atol1e-10/rtol1e-8 and original
  UNKNOWN QC at25percent missing. Wrapper wall7141.7205ms/CPU6187.5ms.
  This internal parity does not establish browser/deadline reliability.

Reproduction requires a separately installed seven-wheel site, original selected
Windows Python and original reference/candidate/gold artifacts. Install ONLY into
a new explicit target with pip --no-index --no-deps --require-hashes --target,
using the independently verified wheels and requirements.lock. Do not replace the
application environment. Wheel-lock registry URLs and hashes describe the exact
experiment, not a general platform-independent dependency recommendation.

Root rechecked all seven actual wheel SHA256 hashes against wheel-lock.json and
Node syntax for run-experiment.mjs before recording this harness. No new timing
run was performed for that check. Files here are not imported by application or
normal test verifier; artifacts and experiment failures remain in the D archive.

Primary references: https://scikit-learn.org/stable/install
https://docs.python.org/3.13/using/cmdline.html
https://docs.python.org/3.13/library/site.html
