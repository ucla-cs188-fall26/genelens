"""Pure prospective diagnostic contracts. No process, browser or artifact IO."""
import copy
import importlib.util
import json
from pathlib import Path
import unittest
spec=importlib.util.spec_from_file_location('socket_contract',Path(__file__).with_name('socket-diagnostic-contract.py'));contract=importlib.util.module_from_spec(spec);spec.loader.exec_module(contract)
class Tests(unittest.TestCase):
    def plans(self):
        selected=[{'id':name+str(i),'title':name+str(i),'file':name,'line':i+1}for name,count in contract.COUNTS.items()for i in range(count)]
        base={'serverSocketDiagnostic':'OFF','selectionProfile':'af3-atlas-detail6-v1','settings':copy.deepcopy(contract.SETTINGS),'runtimeCommit':'b'*40,'fullCases':725,'fullFiles':187,'expectedDiscovery':{'fullCases':725,'fullFiles':187,'selectedCases':6,'caseCounts':copy.deepcopy(contract.COUNTS)},'caseFiles':['e2e/'+name for name in contract.COUNTS],'selected':selected}
        plan={'schema':contract.SCHEMA,'baseCapture':'original-base','basePlanSha256':'a'*64,'basePreparationSha256':'c'*64,'runtimeCommit':'b'*40,'captureName':'new-diagnostic','diagnosticOnly':True,'strictAcceptance':False,'acceptance':False,'serverSocketDiagnostic':'ON','originalDiagnostics':'all8OFF','attempts':1,'retries':0,'fullCases':725,'fullFiles':187,'caseCounts':copy.deepcopy(contract.COUNTS),'selected':copy.deepcopy(selected),'toolPins':{'problems/v4/typed.js':{'sha256':'d'*64,'bytes':10}},'capacity':None}
        plan['toolPins']={name:{'sha256':'d'*64,'bytes':10}for name in contract.REQUIRED_TOOLS};plan['node']={'path':'C:/approved/node.exe','sha256':'e'*64,'bytes':10}
        return plan,base
    def rows(self):
        common={'schema':contract.SOCKET_SCHEMA,'diagnosticOnly':True,'strictAcceptance':False}
        events=[('socket-open',{'socketId':1}),('request-ingress',{'socketId':1,'requestId':1,'method':'GET','routeClass':'health'}),('response-close',{'socketId':1,'requestId':1,'status':200,'finished':False,'writableFinished':False}),('socket-close',{'socketId':1,'hadError':False}),('request-close',{'socketId':1,'requestId':1,'complete':False})]
        rows=[{**common,'kind':'event','sequence':i,'event':event,'elapsedMs':i,**extra}for i,(event,extra)in enumerate(events,1)]
        rows.append({**common,'kind':'summary','enabled':True,'accepted':False,'records':len(events),'droppedRecords':0,'overflow':False,'sinkFailed':False,'reasons':[],'socketsObserved':1,'requestsObserved':1,'remainingSockets':0,'remainingRequests':0,'finishReason':'server-close','elapsedMs':6,'captureComplete':True,'deliveryConfirmed':False})
        return rows
    def admit(self,rows,exit=None,eof=True):
        raw=('\n'.join(contract.PREFIX+json.dumps(row)for row in rows)+'\n').encode()
        return contract.admit_socket_stream(raw,{'code':0,'signal':None}if exit is None else exit,eof)
    def test_exact_off_base_and_distinct_on_authority(self):
        plan,base=self.plans();self.assertIs(contract.validate_plan(plan,base,'a'*64),plan);self.assertEqual(base['serverSocketDiagnostic'],'OFF')
    def test_plan_identity_census_mode_retry_title_pin_and_base_negatives(self):
        for mutate in [lambda p,b:p.update(acceptance=True),lambda p,b:p.update(serverSocketDiagnostic='OFF'),lambda p,b:p.update(retries=1),lambda p,b:p.update(fullCases=724),lambda p,b:p.update(captureName='original-base'),lambda p,b:p['selected'][0].update(title='changed'),lambda p,b:p.update(basePlanSha256='e'*64),lambda p,b:b['settings'].update(trace='off'),lambda p,b:b.update(serverSocketDiagnostic='ON'),lambda p,b:p['toolPins']['problems/v4/socket-diagnostic-driver.js'].update(sha256='bad'),lambda p,b:p['toolPins'].pop('problems/v4/socket-diagnostic-driver.js'),lambda p,b:p['node'].update(sha256='bad')]:
            plan,base=self.plans();mutate(plan,base)
            with self.subTest(mutate=mutate),self.assertRaises(ValueError):contract.validate_plan(plan,base,'a'*64)
    def test_capacity_is_explicit_not_inferred_from_retained_bytes(self):
        with self.assertRaises(ValueError):contract.capacity_admitted(None,675160064)
        capacity={'approvedArchive':'D:/explicit','minimumFreeBytes':800000000,'unknownPeakAcknowledged':True,'priorRetainedBytes':124181263,'priorRoundedUpperBytes':131928064,'priorSnapshotBytes':49391865}
        with self.assertRaises(ValueError):contract.capacity_admitted(capacity,675160064)
        self.assertTrue(contract.capacity_admitted(capacity,900000000))
    def test_complete_request_tail_after_socket_close_is_admitted_not_acceptance(self):
        result=self.admit(self.rows());self.assertTrue(result['retainedDeliveryVerified']);self.assertFalse(result['accepted']);self.assertEqual(result['records'],5)
    def test_missing_duplicate_gap_unowned_extra_secret_and_summary_negatives(self):
        changes=[lambda r:r.pop(),lambda r:r.append(copy.deepcopy(r[-1])),lambda r:r[1].update(sequence=9),lambda r:r[2].update(requestId=2),lambda r:r[0].update(rawUrl='SECRET'),lambda r:r[-1].update(accepted=True),lambda r:r[-1].update(deliveryConfirmed=True),lambda r:r[-1].update(records=4),lambda r:r[-1].update(sinkFailed=True),lambda r:r[-1].update(reasons=['incomplete-lifecycle']),lambda r:r[4].update(complete='true')]
        for change in changes:
            rows=self.rows();change(rows)
            with self.subTest(change=change),self.assertRaises(ValueError):self.admit(rows)
    def test_exit_eof_duplicatejson_and_bytecap_fail_closed(self):
        with self.assertRaises(ValueError):self.admit(self.rows(),exit={'code':1,'signal':None})
        with self.assertRaises(ValueError):self.admit(self.rows(),eof=False)
        with self.assertRaises(ValueError):contract.exact_json('{"x":1,"x":2}')
        with self.assertRaises(ValueError):contract.admit_socket_stream(b'x'*2097153,{'code':0,'signal':None},True)
    def test_boolean_ids_counters_exit_and_nonfinite_or_malformed_tails_reject(self):
        for field in ('socketId','requestId'):
            rows=self.rows();rows[2][field]=True
            with self.subTest(field=field),self.assertRaises(ValueError):self.admit(rows)
        for field in ('records','droppedRecords','socketsObserved','requestsObserved','remainingSockets','remainingRequests'):
            rows=self.rows();rows[-1][field]=False if rows[-1][field]==0 else True
            with self.subTest(field=field),self.assertRaises(ValueError):self.admit(rows)
        with self.assertRaises(ValueError):self.admit(self.rows(),exit={'code':False,'signal':None})
        for raw in ('NaN','Infinity','-Infinity','1e999'):
            with self.subTest(raw=raw),self.assertRaises(ValueError):contract.exact_json(raw)
        for raw in (b'[biolens-socket',b'[biolens-socket-broken]\n',b'[biolens-socket-lifecycle]{\n'):
            with self.subTest(raw=raw),self.assertRaises(ValueError):contract.admit_socket_stream(raw,{'code':0,'signal':None},True)
    def test_retired_request_and_duplicate_response_finish_reject(self):
        for event in ['request-aborted','response-error']:
            rows=self.rows();extra={**rows[4],'event':event,'sequence':6,'elapsedMs':6};extra.pop('complete');
            if event=='response-error':extra['code']='OTHER'
            rows.insert(-1,extra);rows[-1].update(records=6,elapsedMs=7)
            with self.subTest(event=event),self.assertRaises(ValueError):self.admit(rows)
        rows=self.rows();finish={**rows[2],'event':'response-finish','status':200};finish.pop('finished');finish.pop('writableFinished');rows.insert(2,finish);rows.insert(3,copy.deepcopy(finish))
        for index,row in enumerate(rows[:-1],1):row.update(sequence=index,elapsedMs=index)
        rows[-1].update(records=7,elapsedMs=8)
        with self.assertRaises(ValueError):self.admit(rows)
    def test_attempt_job_browser_and_port_crossbinding_is_strict(self):
        attempt={'schema':'biolens-socket-attempt/1','planSha256':'a'*64,'requestSha256':'b'*64,'diagnosticOnly':True,'acceptance':False}
        driver={'schema':'biolens-socket-driver/1','diagnosticOnly':True,'acceptance':False,'requestSha256':'b'*64,'healthRead':True,'browser':{'exitCode':0,'signal':None,'pipeEOF':True}}
        job={'pid':77,'exitCode':0,'timedOut':False,'ownedJobActiveProcessesAfterCleanup':0,'supervisedDeadlineSeconds':780,'ownedCleanupDeadlineSeconds':5};cleanup={'port':3114,'remainingListeners':0}
        self.assertTrue(contract.validate_execution_receipts(attempt,driver,job,cleanup,'b'*64,'a'*64))
        for mutate in [lambda a,d,j,c:a.update(requestSha256='c'*64),lambda a,d,j,c:d.update(requestSha256='c'*64),lambda a,d,j,c:j.update(exitCode=False),lambda a,d,j,c:c.update(remainingListeners=False),lambda a,d,j,c:d['browser'].update(pipeEOF=False),lambda a,d,j,c:d['browser'].update(exitCode=1),lambda a,d,j,c:j.update(ownedJobActiveProcessesAfterCleanup=1)]:
            args=copy.deepcopy((attempt,driver,job,cleanup));mutate(*args)
            with self.subTest(mutate=mutate),self.assertRaises(ValueError):contract.validate_execution_receipts(*args,'b'*64,'a'*64)
if __name__=='__main__':unittest.main()
