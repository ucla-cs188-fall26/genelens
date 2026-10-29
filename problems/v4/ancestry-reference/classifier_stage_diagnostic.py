"""Opt-in fixed labels only; no scientific inputs, filesystem or process work."""
import json
import sys
import time

STAGES=('startup','stdin-begin','stdin-end','import-numeric-begin','import-numeric-end',
        'evidence-begin','evidence-end','array-load-begin','array-load-end',
        'predict-begin','predict-end','output-begin','output-end')


def create_stage_diagnostic(enabled=False,*,sink=None,clock=None):
 if not enabled:return lambda _stage:None
 clock=clock or time.perf_counter_ns
 def default_sink(value):
  sys.stderr.write(value);sys.stderr.flush()
 sink=sink or default_sink
 try:origin=clock()
 except Exception:return lambda _stage:None
 index=0;previous=0;active=True
 def emit(stage):
  nonlocal index,previous,active
  if not active or stage not in STAGES:return
  if index>=len(STAGES) or stage!=STAGES[index]:active=False;return
  try:
   elapsed=(clock()-origin)/1000000
   if elapsed<previous or elapsed<0:active=False;return
   value='BIOLENS_CLASSIFIER_STAGE '+json.dumps({'stage':stage,'elapsedMs':elapsed},separators=(',',':'),allow_nan=False)+'\n'
   if len(value)>256:active=False;return
   sink(value);previous=elapsed;index+=1
  except Exception:active=False
 return emit


# Separate bounded protocol: preserve the original13-stage contract unchanged.
NUMERIC_STAGES=('numpy-begin','numpy-end','sklearn-begin','sklearn-end',
                'libsvm-begin','libsvm-end','artifact-begin','artifact-end',
                'npz-begin','npz-end','validation-begin','validation-end')

def create_numeric_diagnostic(enabled=False,*,sink=None,clock=None):
 if not enabled:return lambda _stage:None
 clock=clock or time.perf_counter_ns
 def default_sink(value):
  sys.stderr.write(value);sys.stderr.flush()
 sink=sink or default_sink
 try:origin=clock()
 except Exception:return lambda _stage:None
 index=0;previous=0;active=True
 def emit(stage):
  nonlocal index,previous,active
  if not active or stage not in NUMERIC_STAGES:return
  if index>=len(NUMERIC_STAGES) or stage!=NUMERIC_STAGES[index]:active=False;return
  try:
   elapsed=(clock()-origin)/1000000
   if elapsed<previous or elapsed<0:active=False;return
   value='BIOLENS_CLASSIFIER_NUMERIC '+json.dumps({'stage':stage,'elapsedMs':elapsed},separators=(',',':'),allow_nan=False)+'\n'
   if len(value)>256:active=False;return
   sink(value);previous=elapsed;index+=1
  except Exception:active=False
 return emit
