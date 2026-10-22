"""Pure typed authority and socket-stream admission; no process or artifact IO."""
import hashlib
import json
import math
import re

SCHEMA='biolens-socket-recovery6-diagnostic/1'
COUNTS={'v4-af3-declaration-recovery.spec.js':2,'v4-atlas-gene-recovery.spec.js':2,'v4-chromosome-gene-recovery.spec.js':2}
SETTINGS={'ack':'original default','renderer':'SwiftShader','diagnostics':'all8OFF','retries':0,'trace':'on','port':3114,'viewport':[1440,1000],'deadlines':'original unchanged'}
PREFIX='[biolens-socket-lifecycle]'
SOCKET_SCHEMA='biolens-server-socket-lifecycle/1'
REQUIRED_TOOLS={'problems/v4/'+name for name in ('audit-focused-ui34.py','socket-diagnostic-contract.py','socket-diagnostic-capture.py','socket-diagnostic-driver.js','socket-diagnostic-driver-flow.js','socket-diagnostic-owned-child.js','socket-diagnostic-playwright.config.js','native-phase-windows-job.py','private-socket-server-bootstrap.js','private-socket-stop-protocol.js','private-socket-fixture-retention.js')}
def require(value,label):
    if not value:raise ValueError(label)
def sha(value):return hashlib.sha256(value).hexdigest()
def exact_json(raw):
    def unique(pairs):
        result={}
        for key,value in pairs:
            require(key not in result,'Duplicate JSON key');result[key]=value
        return result
    def nonfinite(_):raise ValueError('Nonfinite JSON number')
    def finite(value):
        result=float(value);require(math.isfinite(result),'Nonfinite JSON number');return result
    return json.loads(raw,object_pairs_hook=unique,parse_constant=nonfinite,parse_float=finite)
def hex64(value):return isinstance(value,str) and re.fullmatch('[0-9a-f]{64}',value) is not None
def validate_plan(plan,base_plan,base_sha):
    keys={'schema','baseCapture','basePlanSha256','basePreparationSha256','runtimeCommit','captureName','diagnosticOnly','strictAcceptance','acceptance','serverSocketDiagnostic','originalDiagnostics','attempts','retries','fullCases','fullFiles','caseCounts','selected','toolPins','capacity','node'}
    require(type(plan)is dict and set(plan)==keys,'Typed plan shape changed')
    require(plan['schema']==SCHEMA and plan['diagnosticOnly']is True and plan['strictAcceptance']is False and plan['acceptance']is False,'Not diagnostic-only authority')
    require(plan['serverSocketDiagnostic']=='ON' and plan['originalDiagnostics']=='all8OFF' and type(plan['attempts'])is int and plan['attempts']==1 and type(plan['retries'])is int and plan['retries']==0,'Diagnostic mode/attempt changed')
    require(hex64(base_sha) and plan['basePlanSha256']==base_sha and hex64(plan['basePreparationSha256']),'Base pins changed')
    require(base_plan.get('serverSocketDiagnostic','OFF')=='OFF' and base_plan.get('selectionProfile')=='af3-atlas-detail6-v1','Base is not ordinary OFF recovery6')
    require(base_plan['settings']==SETTINGS,'Original settings changed')
    require(plan['runtimeCommit']==base_plan['runtimeCommit'] and re.fullmatch('[0-9a-f]{40}',plan['runtimeCommit'])is not None,'Runtime identity changed')
    require(plan['fullCases']==725 and type(plan['fullCases'])is int and plan['fullFiles']==187 and type(plan['fullFiles'])is int and plan['caseCounts']==COUNTS,'Typed census changed')
    require(all(type(value)is int for value in plan['caseCounts'].values()),'Case counts must be integers')
    require(base_plan['fullCases']==725 and base_plan['fullFiles']==187 and base_plan['expectedDiscovery']=={'fullCases':725,'fullFiles':187,'selectedCases':6,'caseCounts':COUNTS},'Base census changed')
    require(len(base_plan['caseFiles'])==3 and set(base_plan['caseFiles'])=={'e2e/'+name for name in COUNTS},'Base whole files changed')
    require(plan['selected']==base_plan['selected'] and len(plan['selected'])==6,'Selected identities changed')
    ids=set();counts={name:0 for name in COUNTS}
    for item in plan['selected']:
        require(type(item)is dict and set(item)=={'id','title','file','line'} and isinstance(item['id'],str) and item['id'] and item['id']not in ids and isinstance(item['title'],str) and item['title'] and type(item['line'])is int and item['line']>0 and item['file']in counts,'Invalid selected identity');ids.add(item['id']);counts[item['file']]+=1
    require(counts==COUNTS,'Whole-file counts changed')
    for name in ('baseCapture','captureName'):require(isinstance(plan[name],str) and re.fullmatch('[A-Za-z0-9][A-Za-z0-9._-]{0,120}',plan[name])is not None and '..'not in plan[name],'Unsafe capture name')
    require(plan['baseCapture']!=plan['captureName'],'Base capture must remain immutable')
    pins=plan['toolPins'];require(type(pins)is dict and set(pins)==REQUIRED_TOOLS,'Exact typed tool inventory required')
    for name,pin in pins.items():require(isinstance(name,str) and name.startswith('problems/v4/') and '\\'not in name and '..'not in name.split('/') and type(pin)is dict and set(pin)=={'sha256','bytes'} and hex64(pin['sha256']) and type(pin['bytes'])is int and 0<pin['bytes']<=1048576,'Invalid typed tool pin')
    require(plan['capacity']is None or type(plan['capacity'])is dict,'Invalid capacity declaration')
    node=plan['node'];require(type(node)is dict and set(node)=={'path','sha256','bytes'} and isinstance(node['path'],str) and node['path'] and hex64(node['sha256']) and type(node['bytes'])is int and 0<node['bytes']<=268435456,'Explicit pinned Node binary required')
    return plan
def capacity_admitted(capacity,free_bytes):
    require(type(capacity)is dict and set(capacity)=={'approvedArchive','minimumFreeBytes','unknownPeakAcknowledged','priorRetainedBytes','priorRoundedUpperBytes','priorSnapshotBytes'},'Explicit capacity authority required')
    require(isinstance(capacity['approvedArchive'],str) and capacity['approvedArchive'] and capacity['unknownPeakAcknowledged']is True,'Archive approval/unknown peak missing')
    require(type(capacity['minimumFreeBytes'])is int and capacity['minimumFreeBytes']>131928064 and type(free_bytes)is int and free_bytes>=capacity['minimumFreeBytes'],'Insufficient declared free capacity')
    require((capacity['priorRetainedBytes'],capacity['priorRoundedUpperBytes'],capacity['priorSnapshotBytes'])==(124181263,131928064,49391865),'Prior inventory changed')
    return True

def validate_execution_receipts(attempt,driver,job,cleanup,request_sha,plan_sha):
    require(attempt=={'schema':'biolens-socket-attempt/1','planSha256':plan_sha,'requestSha256':request_sha,'diagnosticOnly':True,'acceptance':False}and attempt.get('diagnosticOnly')is True and attempt.get('acceptance')is False,'Attempt authority changed')
    require(driver.get('schema')=='biolens-socket-driver/1' and driver.get('diagnosticOnly')is True and driver.get('acceptance')is False and driver.get('requestSha256')==request_sha and driver.get('healthRead')is True,'Driver/request authority changed')
    require(type(job.get('pid'))is int and job['pid']>0 and type(job.get('exitCode'))is int and job.get('timedOut')is False,'Actual Job identity/exit required')
    for name,value in [('ownedJobActiveProcessesAfterCleanup',0),('supervisedDeadlineSeconds',780),('ownedCleanupDeadlineSeconds',5)]:require(type(job.get(name))is int and job[name]==value,'Owned Job cleanup/deadline changed')
    require(type(cleanup)is dict and set(cleanup)=={'port','remainingListeners'}and type(cleanup['port'])is int and cleanup['port']==3114 and type(cleanup['remainingListeners'])is int and cleanup['remainingListeners']==0,'Actual port cleanup required')
    browser=driver.get('browser');require(type(browser)is dict and type(browser.get('exitCode'))is int and browser.get('signal')is None and browser.get('pipeEOF')is True,'Browser actual exit/EOF required')
    require(job['exitCode']==(0 if browser['exitCode']==0 else 1),'Driver Job/browser exit disagreement')
    return True

def admit_socket_stream(raw,exit_record,eof):
    require(type(raw)is bytes and len(raw)<=2097152,'Socket stderr bound exceeded')
    require(type(exit_record)is dict and set(exit_record)=={'code','signal'} and type(exit_record['code'])is int and exit_record['code']==0 and exit_record['signal']is None and eof is True,'Actual graceful exit and EOF required')
    rows=[]
    text=raw.decode('utf-8',errors='strict')
    require(not text or text.endswith('\n'),'Unterminated stderr tail')
    for line in text.splitlines():
        require(not line.startswith('[biolens-socket') or line.startswith(PREFIX),'Malformed diagnostic prefix')
        if line.startswith(PREFIX):
            require(len(line.encode('utf-8'))<=4096,'Diagnostic line bound exceeded');rows.append(exact_json(line[len(PREFIX):]))
    require(1<=len(rows)<=2049,'Diagnostic record count invalid')
    common={'schema','diagnosticOnly','strictAcceptance'}
    for row in rows:require(type(row)is dict and row.get('schema')==SOCKET_SCHEMA and row.get('diagnosticOnly')is True and row.get('strictAcceptance')is False,'Socket schema changed')
    summary=rows[-1];require(summary.get('kind')=='summary' and all(row.get('kind')=='event' for row in rows[:-1]),'Missing, duplicate or invalid final summary')
    summary_keys=common|{'enabled','accepted','records','droppedRecords','overflow','sinkFailed','reasons','socketsObserved','requestsObserved','remainingSockets','remainingRequests','kind','finishReason','elapsedMs','captureComplete','deliveryConfirmed'}
    require(set(summary)==summary_keys,'Summary fields changed')
    require(summary['captureComplete']is True and summary['accepted']is False and summary['deliveryConfirmed']is False and summary['enabled']is True,'Summary may not self-certify delivery')
    require(summary['overflow']is False and summary['sinkFailed']is False and summary['droppedRecords']==0 and summary['reasons']==[] and summary['remainingSockets']==0 and summary['remainingRequests']==0,'Incomplete socket capture')
    require(all(type(summary[name])is int and summary[name]>=0 for name in ('records','droppedRecords','socketsObserved','requestsObserved','remainingSockets','remainingRequests')),'Invalid summary counter types')
    require(summary['finishReason']in ('server-close','process-exit','explicit-stop'),'Unknown finish reason')
    events=rows[:-1];require(type(summary['records'])is int and len(events)==summary['records']<=2048,'Event sequence count mismatch')
    sockets={};requests={};elapsed=0
    extra={'socket-open':set(),'socket-end':set(),'socket-close':{'hadError'},'socket-error':{'code'},'server-error':{'code'},'request-ingress':{'requestId','method','routeClass'},'request-aborted':{'requestId'},'request-close':{'requestId','complete'},'request-error':{'requestId','code'},'response-error':{'requestId','code'},'response-finish':{'requestId','status'},'response-close':{'requestId','status','finished','writableFinished'}}
    methods={'GET','POST','HEAD','PUT','PATCH','DELETE','OPTIONS','OTHER'}
    routes={'health','auth-guest','auth-me','workspace-collection','organisms','af3-declaration','workspace-read','workspace-events','workspace-models','structure-evidence','computation-policies','af3-jobs','similarity-jobs','other-api','static-or-other','other'}
    codes={'ECONNRESET','EPIPE','ETIMEDOUT','ECONNABORTED','ECONNREFUSED','ENOTCONN','EADDRINUSE','EACCES','ABORT_ERR','ERR_STREAM_PREMATURE_CLOSE','ERR_HTTP_REQUEST_TIMEOUT','ERR_SOCKET_CLOSED','ERR_STREAM_DESTROYED','OTHER'}
    for index,row in enumerate(events,1):
        event=row.get('event');require(event in extra,'Unknown diagnostic event')
        keys=common|{'kind','sequence','event','elapsedMs'}|extra[event]|(set()if event=='server-error'else{'socketId'})
        require(set(row)==keys and type(row['sequence'])is int and row['sequence']==index,'Changed event fields or sequence')
        now=row['elapsedMs'];require(type(now)in(int,float) and elapsed<=now<1e12,'Nonmonotonic diagnostic clock');elapsed=now
        sid=row.get('socketId')
        if event=='socket-open':require(type(sid)is int and sid==len(sockets)+1<=256,'Socket identity changed');sockets[sid]=False
        elif event!='server-error':require(type(sid)is int and sid in sockets and (not sockets[sid] or event.startswith(('request-','response-')) and event!='request-ingress'),'Event outside observed socket')
        if event=='socket-close':require(type(row['hadError'])is bool,'Invalid socket close');sockets[sid]=True
        if event=='request-ingress':
            rid=row['requestId'];require(type(rid)is int and rid==len(requests)+1<=1024 and row['method']in methods and row['routeClass']in routes,'Request identity/class changed');requests[rid]={'socket':sid,'request':False,'response':False,'finished':False}
        elif 'requestId'in row:
            rid=row['requestId'];require(type(rid)is int and rid in requests and requests[rid]['socket']==sid,'Request owner changed')
            require(not(requests[rid]['request']and requests[rid]['response']),'Event after retired request')
            if event=='response-finish':require(not requests[rid]['finished'] and not requests[rid]['response'],'Duplicate or late response finish');requests[rid]['finished']=True
            if event=='request-close':require(not requests[rid]['request'] and type(row['complete'])is bool,'Duplicate request close');requests[rid]['request']=True
            if event=='response-close':require(not requests[rid]['response'] and type(row['finished'])is bool and row['finished']==requests[rid]['finished']and type(row['writableFinished'])is bool,'Duplicate/inconsistent response close');requests[rid]['response']=True
        if 'code'in row:require(row['code']in codes,'Unqualified error code')
        if 'status'in row:require(row['status']is None or type(row['status'])is int and 100<=row['status']<=599,'Invalid response status')
    require(type(summary['elapsedMs'])in(int,float) and elapsed<=summary['elapsedMs']<1e12,'Invalid final clock')
    require(all(sockets.values()) and all(item['request']and item['response']for item in requests.values()),'Incomplete lifecycle inventory')
    require(summary['socketsObserved']==len(sockets) and summary['requestsObserved']==len(requests),'Final lifecycle count mismatch')
    return {'diagnosticOnly':True,'strictAcceptance':False,'accepted':False,'retainedDeliveryVerified':True,'records':len(events),'stderrBytes':len(raw),'stderrSha256':sha(raw)}
