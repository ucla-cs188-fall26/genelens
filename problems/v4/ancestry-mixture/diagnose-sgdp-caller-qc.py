"""Offline pilot QC only; compare imputedGT with originalcaller likelihoods."""
import argparse
import collections
import hashlib
import json
import pathlib


def run(source,authority,output):
    if output.exists():
        raise ValueError('No QC evidence overwrite')
    report=json.loads(source.read_bytes())
    public=json.loads(authority.read_bytes())
    selected={row['headerSample'] for row in public['samples'] if row['region']=='America'}
    result={'schema':'biolens-sgdp-caller-QC-pilot/1','sourceSha256':hashlib.sha256(source.read_bytes()).hexdigest(),
            'diagnosticRule':'PL smallest dosage index, runner-up minus minimum>=20 AND AD total>=10; GPmax>=.9 separately. NOT final scientific gate or pureNative authority.',
            'groups':{},'validatedReference':False,'validatedModel':False}
    for group in ('all-public','America-metadata22'):
        counts=collections.Counter()
        for target in report['targets']:
            if target['status']!='present':
                continue
            quality=target['quality']
            fields=quality['rawFields']
            for index,sample in enumerate(quality['samples']):
                if group=='America-metadata22' and sample['id'] not in selected:
                    continue
                counts['observedImputedGT']+=int(sample['dosage'] is not None)
                gp=fields.get('7',{}).get('values',[[]]*278)[index]
                pl=fields.get('9',{}).get('values',[[]]*278)[index]
                ad=fields.get('10',{}).get('values',[[]]*278)[index]
                if len(gp)==3 and all(value is not None for value in gp):
                    counts['GPmaxAtLeastPoint9']+=int(max(gp)>=.9)
                if len(pl)!=3 or any(value is None for value in pl):
                    counts['callerPLMissing']+=1
                    continue
                ordered=sorted(range(3),key=lambda row:pl[row])
                if len(ad)!=2 or any(value is None for value in ad):
                    counts['callerADMissing']+=1
                    continue
                if pl[ordered[1]]-pl[ordered[0]]>=20 and sum(ad)>=10:
                    counts['PL20AD10Informative']+=1
                    counts['PL20AD10AgreesImputedGT']+=int(ordered[0]==sample['dosage'])
                else:
                    counts['PL20AD10Uninformative']+=1
        result['groups'][group]=dict(counts)
    with output.open('x') as stream:
        json.dump(result,stream,indent=2,allow_nan=False)
    print(json.dumps(result['groups']))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    for name in ('source','authority','output'):
        parser.add_argument(name,type=pathlib.Path)
    args=parser.parse_args()
    run(args.source,args.authority,args.output)
