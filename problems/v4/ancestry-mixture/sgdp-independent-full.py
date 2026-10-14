"""Explicit offline full semantic stage. Importing does not load DLLs or data.

Requires a separately reviewed full manifest and separate LIVE approval. Selection
uses the original producer cursor: this is NOT an independent absence census.
"""
import argparse
import collections
import hashlib
import importlib.util
import json
import os
import pathlib
import re
import struct
import subprocess
import sys
import time
import traceback

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('sgdp_pilot', HERE/'sgdp-independent-pilot.py')
pilot = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pilot)
DEST = pathlib.Path('D:/BioLens-Verification-Archive/ancestry-mixture-independent-semantic-full23770-v1')
PRELAUNCH = pathlib.Path('D:/BioLens-Verification-Archive/ancestry-mixture-independent-semantic-full23770-prelaunch-v1')
MAX_READ = 10 * 1024**3
MAX_WRITE = 1024**3
FINAL_RESERVE = 16 * 1024**2
SECONDS = 3600


class OutputBudget:
 def __init__(self, limit=MAX_WRITE, reserve=0): self.limit, self.bytes, self.reserve_bytes, self.finalizing = limit, 0, reserve, False
 def reserve(self, size):
  ceiling = self.limit if self.finalizing else self.limit-self.reserve_bytes
  if type(size) is not int or size < 0 or self.bytes + size > ceiling: raise ValueError('Full output byte budget')
  self.bytes += size
 def binary(self, path, payload):
  self.reserve(len(payload))
  with open(path, 'xb') as output:
   if output.write(payload) != len(payload): raise OSError('Short evidence write')
   output.flush(); os.fsync(output.fileno())


class Journal:
 def __init__(self, path, budget):
  self.path, self.budget, self.digest = path, budget, hashlib.sha256()
  self.bytes = self.records = 0
  self.output = open(path, 'xb')
 def append(self, value):
  raw = (json.dumps(value, separators=(',', ':'), allow_nan=False)+'\n').encode()
  if len(raw) > 2_000_000: raise ValueError('Individual evidence record bound')
  self.budget.reserve(len(raw))
  if self.output.write(raw) != len(raw): raise OSError('Short journal write')
  self.output.flush()
  self.digest.update(raw); self.bytes += len(raw); self.records += 1
 def close(self):
  self.output.flush(); os.fsync(self.output.fileno())
  self.output.close()
  return {'file': self.path.name, 'sha256': self.digest.hexdigest(), 'bytes': self.bytes, 'records': self.records}


def full_targets(sites):
 if len(sites) != 23770 or len(set(sites)) != 23770: raise ValueError('Exact original marker order required')
 targets = [{'row': row, 'marker': marker} for row, marker in enumerate(sites)]
 pilot.validate_targets(targets)
 return targets


def validate_original_census(report,targets,samples,footer):
 if report.get('schema') != 'biolens-sgdp-fixed-extraction-report/1' or report.get('state') != 'complete-fixed-extraction' or report.get('allFixedSiteStatusesResolved') is not True or report.get('sampleOrder') != samples: raise ValueError('Complete original sample/census proof required')
 rows = report.get('statuses')
 if not isinstance(rows,list) or len(rows) != 23770 or footer.get('kind') != 'footer' or type(footer.get('statusCount')) is not int or footer['statusCount'] != 23770: raise ValueError('All23770 original statuses required')
 counts = collections.Counter()
 for target,row in zip(targets,rows):
  if not isinstance(row,dict) or row.get('marker') != target['marker'] or row.get('status') not in ('present','absent'): raise ValueError('Exact original resolved marker/status order')
  counts[row['status']] += 1
 if report.get('statusCounts') != dict(counts) or any(type(n) is not int or n < 0 for n in report['statusCounts'].values()): raise ValueError('Original literal census totals required')
 return counts


class ComparisonTotals:
 """Bounded aggregate; every detailed comparison remains in the hashed journal."""
 def __init__(self):
  self.rows = set(); self.gt = collections.Counter(); self.fields = {tag: collections.Counter() for tag in ('GP','PL','AD')}
  self.examples = []
 def add(self, comparison, target):
  if type(comparison.get('row')) is not int or type(target.get('row')) is not int or not isinstance(comparison.get('marker'),str) or comparison.get('row') != target['row'] or comparison.get('marker') != target['marker'] or target['row'] in self.rows: raise ValueError('Exact unique comparison row-marker join')
  gt = comparison.get('GTcomparison', {})
  required = {'exactCount','documentedFirstPhaseNormalizationCount','mismatchCount','dosageMismatchCount'}
  if set(gt) != required or any(type(n) is not int or not 0 <= n <= 278 for n in gt.values()): raise ValueError('Literal GT counts required')
  if sum(gt[key] for key in required-{'dosageMismatchCount'}) != 278: raise ValueError('Every sample GT must be accounted')
  fields = comparison.get('fields', {})
  if set(fields) != set(self.fields): raise ValueError('All independent fields required')
  for tag, width in (('GP',3),('PL',3),('AD',2)):
   counts = fields[tag].get('counts', {})
   allowed = {'comparedCells','mask', 'float32-bits' if tag == 'GP' else 'integer-value'}
   if not isinstance(counts, dict) or 'comparedCells' not in counts or not set(counts) <= allowed or any(type(n) is not int or not 0 <= n <= 278*width for n in counts.values()): raise ValueError('Literal field counts required')
   if counts['comparedCells'] != 278*width or sum(n for key,n in counts.items() if key != 'comparedCells') > counts['comparedCells']: raise ValueError('Exact field comparison coverage required')
   self.fields[tag].update(counts)
  self.gt.update(gt); self.rows.add(target['row'])
  if len(self.examples) < 20 and (gt['mismatchCount'] or gt['dosageMismatchCount'] or any(any(n for key,n in fields[tag]['counts'].items() if key != 'comparedCells') for tag in fields)):
   self.examples.append(comparison)
 def clean(self):
  return not self.gt['mismatchCount'] and not self.gt['dosageMismatchCount'] and not any(n for counts in self.fields.values() for key,n in counts.items() if key != 'comparedCells')


def preflight(path):
 if path.resolve() != HERE/'sgdp-full-semantic-source-pins-v1.json': raise ValueError('Fixed reviewed full manifest required')
 pins = json.loads(path.read_bytes())
 if pins.get('schema') != 'biolens-sgdp-full-semantic-source-pins/1' or set(pins.get('derivedArraySha256', {})) != set(pilot.ARRAY_SPEC): raise ValueError('Full pin schema required')
 chromosomes = pins.get('chromosomes')
 if not isinstance(chromosomes,list) or [item.get('chromosome') for item in chromosomes] != [str(n) for n in range(1,23)]: raise ValueError('Natural all22 chromosome pins required')
 proof = json.loads(pilot.pinned_read(pathlib.Path('D:/BioLens-Verification-Archive/ancestry-mixture-independent-fixture-v3/native-fixture-report.json'), '0bd7e4400300b0ebcb91c626e395f23e9a6ae057d56fc25832620869799737d2', 1_000_000))
 if proof.get('status') != 'passed' or proof.get('records') != 4 or proof.get('requiredSymbolsBound') is not True: raise ValueError('Native fixture proof required')
 authority = json.loads(pilot.pinned_read(HERE/'sgdp-public-header-authority-v2.json', pins['publicAuthoritySha256'], 1_000_000))
 samples = [item['headerSample'] for item in authority['samples']]
 if len(samples) != 278 or len(set(samples)) != 278 or any(not isinstance(sample,str) or not sample for sample in samples) or any(item.get('permission') != 'FullyPublic/X' for item in authority['samples']): raise ValueError('Exact all278 public authority required')
 targets = full_targets(pilot.pinned_read(HERE/'../ancestry-reference/runtime-bundle/GRCH37.sites', pins['markerOrderSha256'], 1_000_000).decode().splitlines())
 selection_plan = json.loads(pilot.pinned_read(pilot.INDEX_ROOT/'plan.json',pins['originalSelectionPlanSha256'],2_000_000))
 if selection_plan.get('sitesSha256') != pins['markerOrderSha256'] or [item.get('chromosome') for item in selection_plan.get('chromosomes',[])] != [str(n) for n in range(1,23)]: raise ValueError('Exact original all22 selection plan')
 events = [json.loads(line) for line in pilot.pinned_read(pilot.SOURCE_ROOT/'journal.jsonl', pins['sourceJournalSha256'], 50_000_000).splitlines()]
 if not events or events[0].get('kind') != 'header' or events[-1].get('state') != 'complete-fixed-extraction' or events[0].get('planSha256') != pins['originalSelectionPlanSha256'] or events[0].get('sitesSha256') != pins['markerOrderSha256'] or events[0].get('publicAuthoritySha256') != pins['publicAuthoritySha256']: raise ValueError('Complete original extraction journal required')
 if not re.fullmatch(r'report-attempt-\d+\.json', pins['extractionReportFile']): raise ValueError('Fixed extraction report name')
 report = json.loads(pilot.pinned_read(pilot.SOURCE_ROOT/pins['extractionReportFile'],pins['extractionReportSha256'],8_000_000))
 validate_original_census(report,targets,samples,events[-1])
 if report.get('sampleOrder') != samples or report.get('arraySha256') != pins['derivedArraySha256']: raise ValueError('Original source array identity')
 for name,digest in events[0]['dependencySha256'].items():
  if pathlib.Path(name).name != name or pilot.sha(HERE/name) != digest: raise ValueError('Original selector dependency changed')
 if pilot.sha(HERE/'extract-sgdp-sites.py') != events[0]['extractorSha256']: raise ValueError('Original selector changed')
 for field,digest in pins['derivedArraySha256'].items():
  if pilot.sha(pilot.SOURCE_ROOT/(field+'.npy')) != digest: raise ValueError('Original array bytes changed')
 import numpy as np
 arrays = {field: np.load(pilot.SOURCE_ROOT/(field+'.npy'),mmap_mode='r',allow_pickle=False) for field in pilot.ARRAY_SPEC}
 if any(value.shape != pilot.ARRAY_SPEC[field][0] or str(value.dtype) != pilot.ARRAY_SPEC[field][1] for field,value in arrays.items()): raise ValueError('Array shape/dtype mismatch')
 # Pin every original header/index BEFORE any native execution.
 headers = {}
 for item,original in zip(chromosomes,selection_plan['chromosomes']):
  chrom = item['chromosome']
  csi = pilot.bcf.bgzf_prefix(pilot.pinned_read(pilot.INDEX_ROOT/f'chr{chrom}.bcf.csi',item['csiSha256'],4_000_000))
  raw = pilot.bcf.bgzf_prefix(pilot.pinned_read(pilot.INDEX_ROOT/f'chr{chrom}-header-0.bin',item['headerRangeSha256'],65536))
  header = raw[:9+struct.unpack_from('<I',raw,5)[0]]
  if item['csiSha256'] != original['csiSha256'] or hashlib.sha256(header[9:]).hexdigest() != original['headerTextSha256']: raise ValueError('Original index/header receipt mismatch')
  if pilot.native.header_samples(header) != samples: raise ValueError('Original chromosome sample order changed')
  headers[chrom] = header,csi
 return pins,samples,targets,arrays,events,headers,np


def execute(path):
 if DEST.exists() or not DEST.parent.is_dir(): raise ValueError('Exact NEW full destination required')
 pins,samples,targets,arrays,events,headers,np = preflight(path)
 DEST.mkdir(); start = time.monotonic(); budget = OutputBudget(reserve=FINAL_RESERVE)
 journals = {}
 try:
  for name in ('comparisons','outcomes','sourceReceipts','intervals','shards'): journals[name] = Journal(DEST/(name+'.jsonl'),budget)
 except Exception as error:
  budget.finalizing = True
  artifacts = {name:journal.close() for name,journal in journals.items()}
  budget.binary(DEST/'semantic-report.json',json.dumps({'schema':'biolens-sgdp-independent-semantics/1','stage':'full23770','status':'rejected','completeIndependentSemanticComparison':False,'scientificDecodeStarted':False,'artifacts':artifacts,'error':repr(error)},separators=(',',':')).encode())
  return 1
 totals = ComparisonTotals(); statuses = collections.Counter(); catalogued = set(); completed = set(); interval_id = shard_id = 0
 result = None; scientific_started = False; source = None
 try:
  source = pilot.RangeSource([event for event in events if event.get('kind') == 'range-complete'],budget=MAX_READ)
  scientific_started = True
  with pilot.native.NativeDecoder() as decoder:
   for chrom in map(str,range(1,23)):
    header,csi = headers[chrom]; planned = [target for target in targets if target['marker'].split(':')[0] == chrom]
    pairs = {target['row']: pilot.bcf.point_chunks(csi,int(target['marker'].split(':')[1]))[0] for target in planned}
    selected = {}; interval_keys = {}; outcomes = {target['row']: {**target,'status':'unresolved','observedAlleles':[]} for target in planned}
    for begin,end in pilot.merged_chunks([pair for values in pairs.values() for pair in values]):
     if time.monotonic()-start > SECONDS: raise TimeoutError('Full hard deadline')
     lower,finish = begin>>16,end>>16; upper = source.covered_end(chrom,lower,finish+65535)
     if upper < finish: raise ValueError('Missing exact virtual interval end')
     affected = [target for target in planned if any(lower <= a>>16 <= finish for a,b in pairs[target['row']])]
     source.interval_keys.clear()
     def payloads():
      for offset in range(lower,upper+1,1048576): yield source.read(chrom,offset,min(upper,offset+1048575))
     records,observations = pilot.select_opaque(payloads(),begin&65535,chrom,affected)
     receipt = pilot.interval_receipt(interval_id,chrom,begin,end,lower,upper,[target['row'] for target in affected],source.interval_keys)
     interval_keys[interval_id] = receipt['usedReceiptKeys']
     journals['intervals'].append(receipt)
     for key in sorted(source.interval_keys-catalogued): journals['sourceReceipts'].append(source.used[key]); catalogued.add(key)
     for record in records:
      old = selected.get(record['row'])
      if old and old['raw'] != record['raw']: raise ValueError('Conflicting unchanged original target record')
      record['selectionIntervalIds'] = (old['selectionIntervalIds'] if old else [])+[interval_id]
      selected[record['row']] = record
     for observation in observations:
      if outcomes[observation['row']]['status'] == 'selected' and observation['status'] != 'selected': continue
      outcomes[observation['row']] = observation
     interval_id += 1
    ordered = [selected[target['row']] for target in planned if target['row'] in selected]
    for offset in range(0,len(ordered),16):
     if time.monotonic()-start > SECONDS: raise TimeoutError('Full hard deadline')
     batch = ordered[offset:offset+16]; raw,receipt = pilot.native.reblock_opaque(header,[record['raw'] for record in batch]); shard = DEST/f'shard-{shard_id:05d}.bcf'
     budget.binary(shard,raw); receipt.update(path=str(shard.resolve()),targetRows=[record['row'] for record in batch],markers=[record['marker'] for record in batch],recordSelectionIntervalIds=[record['selectionIntervalIds'] for record in batch])
     receipt['usedReceiptKeys'] = sorted({key for record in batch for identifier in record['selectionIntervalIds'] for key in interval_keys[identifier]})
     # Receipt catalog is root-only. Shards refer to exact interval IDs, never duplicate all source receipts.
     decoded = decoder.read_shard(shard,receipt)
     if len(decoded) != len(batch): raise ValueError('Every native row required')
     for record,native_row in zip(batch,decoded):
      comparison = pilot.compare_selected(record,native_row,header,arrays); totals.add(comparison,record); journals['comparisons'].append(comparison)
     journals['shards'].append(receipt); shard_id += 1
    for target in planned:
     outcome = outcomes[target['row']]
     if outcome['status'] != 'selected' and (np.any(arrays['dosage'][target['row']] != 3) or any(np.any(arrays[field+'-mask'][target['row']] != 3) for field in ('GP','PL','AD'))): raise ValueError('Unselected target contains fabricated derived call')
     if outcome['status'] == 'absent-by-dependent-cursor': outcome['derivedMissingCounts'] = {'dosageUnknown':278,'GPfieldAbsentCells':834,'PLfieldAbsentCells':834,'ADfieldAbsentCells':556}
     journals['outcomes'].append(outcome); statuses[outcome['status']] += 1; completed.add(target['row'])
   passed = len(completed) == 23770 and sum(statuses.values()) == 23770 and len(totals.rows) == statuses['selected'] and totals.gt['exactCount']+totals.gt['documentedFirstPhaseNormalizationCount'] == 278*statuses['selected'] and all(totals.fields[tag]['comparedCells'] == statuses['selected']*278*width for tag,width in (('GP',3),('PL',3),('AD',2))) and statuses['selected'] > 0 and not statuses['unresolved'] and not statuses['allele-mismatch'] and totals.clean()
   result = {'status':'passed' if passed else 'rejected','completeIndependentSemanticComparison':passed}
 except Exception as error:
  result = {'status':'rejected','completeIndependentSemanticComparison':False,'error':repr(error)[:20000],'traceback':traceback.format_exc()[-20000:]}
 finally:
  budget.finalizing = True
  # Every original row survives a partial rejection too; no omitted target may
  # be mistaken for an independently absent call or a successful comparison.
  for target in targets:
   if target['row'] not in completed:
    journals['outcomes'].append({**target,'status':'unresolved','observedAlleles':[],'reason':'Stage failed before complete target publication'})
    statuses['unresolved'] += 1
  artifacts = {}; close_errors = {}
  for name,journal in journals.items():
   try: artifacts[name] = journal.close()
   except Exception as error:
    close_errors[name] = repr(error)[:2000]
    try: journal.output.close()
    except Exception: pass
  if close_errors: result.update(status='rejected',completeIndependentSemanticComparison=False,artifactCloseErrors=close_errors)
  result['scientificDecodeStarted'] = scientific_started
  result.update(schema='biolens-sgdp-independent-semantics/1',stage='full23770',allTargetCount=23770,allPublicSampleCount=278,plannedTargetCount=23770,completedTargetCount=len(completed),decodedPresentTargetCount=len(totals.rows),sampleOrder=samples,sampleOrderSha256=hashlib.sha256('\n'.join(samples).encode()).hexdigest(),scope='opaque-record-genotype-semantics',independentRecordSelection=False,independentAbsenceCensus=False,statusCounts=dict(statuses),GTcomparison=dict(totals.gt),fieldMismatchCounts={tag:dict(counts) for tag,counts in totals.fields.items()},mismatchExamples=totals.examples,artifacts=artifacts,sourcePins=pins,derivedArraySha256=pins['derivedArraySha256'],markerOrderSha256=pins['markerOrderSha256'],publicAuthoritySha256=pins['publicAuthoritySha256'],producerSourceSha256=pilot.sha(pathlib.Path(__file__)),pilotDependencySha256=pilot.sha(HERE/'sgdp-independent-pilot.py'),decoderSourceSha256=pilot.sha(HERE/'independent-bcf-semantics.py'),nativeAcquisitionReportSha256=pilot.native.REPORT_SHA,nativeDLLSha256=pilot.native.DLL_SHA,sourceBytesRead=source.bytes if source is not None else 0,newHttpRequests=0,elapsedSeconds=time.monotonic()-start,scientificallyValidatedReference=False,ancestryModelValidated=False,finalTestEvaluated=False,limits={'selectedInputBytes':MAX_READ,'newOutputBytes':MAX_WRITE,'seconds':SECONDS})
  budget.binary(DEST/'semantic-report.json',json.dumps(result,separators=(',',':'),allow_nan=False).encode())
 print(json.dumps({key:result[key] for key in ('status','completeIndependentSemanticComparison','completedTargetCount','sourceBytesRead','elapsedSeconds')}))
 return 0 if result['status'] == 'passed' else 1


def reject_prelaunch(error):
 if PRELAUNCH.exists() or not PRELAUNCH.parent.is_dir(): raise ValueError('Never overwrite prelaunch rejection')
 PRELAUNCH.mkdir()
 report = {'schema':'biolens-sgdp-independent-semantics-prelaunch/1','stage':'full23770','status':'rejected','completeIndependentSemanticComparison':False,'scientificDecodeStarted':'unknown' if DEST.exists() else False,'error':repr(error)[:20000],'traceback':traceback.format_exc()[-20000:],'newHttpRequests':0}
 with open(PRELAUNCH/'prelaunch-rejection.json','x') as output: json.dump(report,output,allow_nan=False)


if __name__ == '__main__':
 parser = argparse.ArgumentParser(); parser.add_argument('--pins',type=pathlib.Path,required=True); parser.add_argument('--run-exact23770',action='store_true',required=True); parser.add_argument('--child',action='store_true'); args = parser.parse_args()
 if args.child:
  try: code = execute(args.pins)
  except Exception as error: reject_prelaunch(error); code = 1
  raise SystemExit(code)
 if DEST.exists(): raise ValueError('Exact NEW full destination required; no automatic retry')
 env = dict(os.environ)
 for name in ('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','NUMEXPR_NUM_THREADS','VECLIB_MAXIMUM_THREADS','BLIS_NUM_THREADS'): env[name] = '1'
 try: process = subprocess.run([sys.executable,'-B',str(pathlib.Path(__file__).resolve()),'--child','--run-exact23770','--pins',str(args.pins)],env=env,timeout=SECONDS)
 except subprocess.TimeoutExpired:
  if DEST.is_dir():
   raw = json.dumps({'stage':'full23770','status':'rejected-hard-3600s-deadline','completeIndependentSemanticComparison':False,'partialArtifactsRetained':True},separators=(',',':')).encode()
   used = sum(item.stat().st_size for item in DEST.iterdir() if item.is_file())
   remaining = OutputBudget(); remaining.bytes = used; remaining.finalizing = True
   remaining.binary(DEST/'external-deadline-report.json',raw)
  else: reject_prelaunch(TimeoutError('Hard3600s prelaunch deadline'))
  raise
 raise SystemExit(process.returncode)
