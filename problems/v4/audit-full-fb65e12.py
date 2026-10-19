"""Offline full-census audit; run only after all original partitions terminate."""
import hashlib,json,pathlib,zipfile
ROOT=pathlib.Path('D:/BioLens-Verification-Archive/captures/v4-full-Die-LOHg-fb65e12')
def read(name):return json.loads((ROOT/name).read_text(encoding='utf-8-sig'))
def specs(suite):
    yield from suite.get('specs',[])
    for child in suite.get('suites',[]):yield from specs(child)
assert hashlib.sha256((ROOT/'plan.json').read_bytes()).hexdigest()=='4f353b867010b68b38aec2e353483824ced2ee9df7774f2632681fab7bfc9979'
plan=read('plan.json');full=list(specs(read('full-discovery.json')))
assert plan['runtimeCommit']=='fb65e12dc33d564d861892fcb1cc962893f38843'
assert plan['cases']==536 and plan['files']==127 and len(plan['parts'])==23
assert plan['diagnostics']=='all8OFF' and plan['renderer']=='functionalSwiftShader'
assert plan['ack']=='original defaults, override unset'
assert len(plan['sources'])==413 and len(plan['assets'])==3
for name,pin in plan['sources'].items():
    path=ROOT/'snapshot'/name
    assert path.resolve().is_relative_to((ROOT/'snapshot').resolve())
    with path.open('rb') as stream:assert hashlib.file_digest(stream,'sha256').hexdigest()==pin['rawSha256'].lower()
for name,pin in plan['assets'].items():
    with (ROOT/'snapshot'/'dist'/'assets'/name).open('rb') as stream:assert hashlib.file_digest(stream,'sha256').hexdigest()==pin.lower()
expected={s['id'] for s in full};assert len(full)==len(expected)==536
assert len({s['file'] for s in full})==127
observed=[];failures=[];traces=[];statuses={};report_errors=[];attempts=0
for index,part in enumerate(plan['parts'],1):
    discovery=list(specs(read(f'part{index}-discovery.json')))
    selected={s['id'] for s in discovery}
    assert len(discovery)==len(selected)==part['count'] and selected==set(part['ids'])
    report=read(f'part{index}-report.json');cases=list(specs(report))
    actual={s['id'] for s in cases}
    assert len(cases)==len(actual)==part['count'] and actual==selected
    assert report['config']['workers']==1
    for project in report['config']['projects']:assert project['retries']==0
    report_errors.extend({'part':index,'error':e} for e in report.get('errors',[]))
    for case in cases:
        observed.append(case['id']);assert len(case['tests'])==1
        results=case['tests'][0]['results'];assert len(results)==1
        result=results[0];attempts+=1;assert result.get('retry',0)==0
        status=result['status'];statuses[status]=statuses.get(status,0)+1
        if status!='passed':failures.append({'part':index,'id':case['id'],'title':case['title'],'status':status,'errors':result.get('errors',[])})
        attachments=[a for a in result.get('attachments',[]) if a.get('name')=='trace']
        assert len(attachments)==1
        path=pathlib.Path(attachments[0]['path'])
        assert path.resolve().is_relative_to(ROOT.resolve())
        with zipfile.ZipFile(path) as archive:
            assert archive.testzip() is None
            entries=len(archive.infolist())
        with path.open('rb') as raw:digest=hashlib.file_digest(raw,'sha256').hexdigest()
        traces.append({'part':index,'id':case['id'],'path':str(path),'entries':entries,'sha256':digest,'fullCrc':'pass'})
assert len(observed)==len(set(observed))==536 and set(observed)==expected
assert attempts==536 and len(traces)==536
receipt={'frozenCommit':plan['runtimeCommit'],'cases':536,'files':127,'partitions':23,'identity':'exact536/noMissing/noExtra/noDuplicate','attempts':attempts,'retries':0,'statuses':statuses,'failures':failures,'reportErrors':report_errors,'zipCount':len(traces),'zipEntries':sum(t['entries'] for t in traces),'traces':traces,'allCasesPassed':not failures and not report_errors}
with (ROOT/'independent-full-report-crc-audit.json').open('x',encoding='utf-8') as stream:json.dump(receipt,stream,indent=2)
print(json.dumps({k:v for k,v in receipt.items() if k!='traces'}))
raise SystemExit(0 if receipt['allCasesPassed'] else 1)
