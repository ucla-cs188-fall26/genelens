import base64, hashlib, json, pathlib, zipfile
root=pathlib.Path('D:/BioLens-Verification-Archive/captures/fb65e12-tutorial-archive-v1')
def specs(suite):
    yield from suite.get('specs', [])
    for child in suite.get('suites', []): yield from specs(child)
manifest=json.loads((root/'selected-discovery.json').read_text(encoding='utf-8-sig'))
report=json.loads((root/'report.json').read_text(encoding='utf-8-sig'))
expected={s['id'] for s in specs(manifest)}
observed=[]; statuses=[]; archives=[]
for spec in specs(report):
    observed.append(spec['id'])
    assert len(spec['tests'])==1
    results=spec['tests'][0]['results']; assert len(results)==1
    result=results[0]; assert result.get('retry',0)==0
    statuses.append({'id':spec['id'],'title':spec['title'],'status':result['status'],'duration':result['duration']})
    for attachment in result.get('attachments',[]):
        if attachment.get('name')=='trace':
            path=pathlib.Path(attachment['path'])
            with zipfile.ZipFile(path) as archive:
                assert archive.testzip() is None
                archives.append({'path':str(path),'entries':len(archive.infolist()),'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'fullCrc':'pass'})
assert len(observed)==6 and len(set(observed))==6 and set(observed)==expected
assert len(archives)==6
receipt={'caseIdentity':'exact6/noDuplicates/noMissing/noExtra','statuses':statuses,'traces':archives,'reportErrors':report.get('errors',[])}
with (root/'independent-report-crc-audit.json').open('x',encoding='utf-8') as stream:json.dump(receipt,stream,indent=2)
print(json.dumps(receipt))
