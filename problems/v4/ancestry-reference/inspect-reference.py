"""Explicit bounded acquisition/inspection; no fitting and no personal DNA."""
import argparse
import gzip
import hashlib
import json
import pathlib
import re
import urllib.request
import collections

COMMIT = "1d340cd3e87623c8c58b4a82b18f33ba532101aa"
BASE = f"https://raw.githubusercontent.com/brentp/peddy/{COMMIT}/"
PANEL = "https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/release/20130502/integrated_call_samples_v3.20130502.ALL.panel"
FILES = {
    "pca.py": (BASE + "peddy/pca.py", 10468, "8a6c211afa8cbb27caf6a118720cb60d56276804"),
    "LICENSE": (BASE + "LICENSE", 1099, "4215738cf8da3cbb9fb6796a16b3dea8aa995464"),
    "GRCH37.sites": (BASE + "peddy/GRCH37.sites", 372425, "90046aed976bdd950f8df9bb03101630d1160bcf"),
    "GRCH38.sites": (BASE + "peddy/GRCH38.sites", 372354, "1bf0e88ce74eb4af212d24d6859c24d11b4adbfe"),
    "GRCH37.sites.bin.gz": (BASE + "peddy/GRCH37.sites.bin.gz", 5935085, "7acf72ee09f2fc2ca69acd5397891066828d8cba"),
    "GRCH38.sites.bin.gz": (BASE + "peddy/GRCH38.sites.bin.gz", 5935085, "7acf72ee09f2fc2ca69acd5397891066828d8cba"),
    "samples.panel": (PANEL, 100000, None),
}


def bounded_read(stream, limit):
    data = stream.read(limit + 1)
    if len(data) > limit:
        raise ValueError(f"Artifact exceeds {limit} byte bound")
    return data


def verify(name, data):
    _, bound, blob = FILES[name]
    if len(data) > bound:
        raise ValueError(f"{name}: size exceeds bound")
    actual_blob = hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()
    if blob and (len(data) != bound or actual_blob != blob):
        raise ValueError(f"{name}: pinned Git blob/size mismatch")
    return {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(), "gitBlobSha1": actual_blob, "url": FILES[name][0], "pinnedGitBlobVerified": blob is not None}


def marker_quality(lines):
    counts=collections.Counter(lines)
    duplicates=[{'marker':marker,'rows':[index for index,value in enumerate(lines) if value==marker]} for marker,count in counts.items() if count>1]
    invalid=[index for index,line in enumerate(lines) if not re.fullmatch(r"(?:[1-9]|1[0-9]|2[0-2]):[1-9][0-9]*:[ACGT]:[ACGT]",line) or line[-1]==line[-3]]
    return {'markers':len(lines),'unique':not duplicates,'duplicates':duplicates,'invalidRows':invalid,'accepted':len(lines)==23770 and not duplicates and not invalid}


def inspect(directory, builds=('37','38')):
    if not builds or any(build not in ('37','38') for build in builds) or len(set(builds))!=len(builds):
        raise ValueError('Select unique supported build 37 and/or 38 explicitly')
    selected_builds=tuple(builds)
    artifacts, raw = {}, {}
    for name, (_, bound, _) in FILES.items():
        with (directory / name).open("rb") as stream:
            raw[name] = bounded_read(stream, bound)
        artifacts[name] = verify(name, raw[name])
    match = re.search(r'^_str = "([0-4|]+)"', raw["pca.py"].decode(), re.MULTILINE)
    if not match:
        raise ValueError("Pinned population labels not found")
    labels = [int(value) for value in match.group(1).split("|")]
    rows = [line.split() for line in raw["samples.panel"].decode().splitlines() if line.strip()]
    if rows[0][:4] != ["sample", "pop", "super_pop", "gender"]:
        raise ValueError("Unexpected official panel schema")
    rows = rows[1:]
    if len(rows) != 2504 or len(labels) != 2504 or any(len(row) != 4 for row in rows) or len({row[0] for row in rows}) != 2504:
        raise ValueError("Panel/label sample shape or uniqueness mismatch")
    populations = ["AFR", "AMR", "EAS", "EUR", "SAS"]
    if any(row[2] != populations[label] for row, label in zip(rows, labels)):
        raise ValueError("Official ordered population labels differ from pinned kernel")
    build_quality={build:marker_quality(raw[f'GRCH{build}.sites'].decode().splitlines()) for build in ('37','38')}
    builds = {}
    for build in selected_builds:
        lines = raw[f"GRCH{build}.sites"].decode().splitlines()
        if not build_quality[build]['accepted']:
            raise ValueError(f"GRCH{build}: malformed marker set")
        expected = len(lines) * len(rows)
        # No archive extraction. Bounded decompression rejects bombs/trailing data.
        with gzip.open(directory / f"GRCH{build}.sites.bin.gz", "rb") as stream:
            matrix = bounded_read(stream, expected)
        if len(matrix) != expected or any(value > 3 for value in matrix):
            raise ValueError(f"GRCH{build}: invalid matrix shape/genotype code")
        builds[build] = {"markers": len(lines), "samples": len(rows), "uncompressedBytes": len(matrix), "matrixSha256": hashlib.sha256(matrix).hexdigest(), "encoding": "uint8 marker-major; 0=homREF,1=het,2=homALT,3=missing; VCF positions 1-based"}
    return {"schema": "biolens-ancestry-reference-inspection/1", "upstreamCommit": COMMIT, "artifacts": artifacts, "builds": builds, "selectedBuilds":list(selected_builds),"buildMarkerQuality":build_quality,"orderedPanelPopulationLabelsMatch": True, "identityUnverified": True, "identityReason": "Matching ordered population labels does not establish genotype row sample identities. Independent original-header evidence or genotype fingerprints required.", "validatedModel": False, "interpretation": "Reference preparation only; no classifier training, ancestry estimates or admixture percentages."}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["inspect", "acquire"])
    parser.add_argument("directory", type=pathlib.Path)
    parser.add_argument('--build',choices=['37','38','both'],default='both')
    parser.add_argument('--report-output',type=pathlib.Path)
    args = parser.parse_args()
    directory = args.directory.resolve()
    if args.report_output and (args.report_output.exists() or not args.report_output.resolve().parent.is_dir()):
        parser.error('Report requires an existing parent and a new exact file path')
    if args.mode == "acquire":
        directory.mkdir(parents=True, exist_ok=True)
        for name, (url, bound, _) in FILES.items():
            target = directory / name
            if target.exists():
                # Fail clearly on partial/corrupt previous writes, keeping their
                # bytes available for recovery rather than silently skipping.
                with target.open("rb") as stream:
                    verify(name, bounded_read(stream, bound))
                continue  # Never overwrite existing acquisition/recovery files.
            request = urllib.request.Request(url, headers={"User-Agent": "BioLens-reference-inspector/1"})
            with urllib.request.urlopen(request, timeout=30) as response:
                data = bounded_read(response, bound)
            verify(name, data)
            with target.open("xb") as stream:
                stream.write(data)
    failed=False
    selected=('37','38') if args.build=='both' else (args.build,)
    try:report=inspect(directory,builds=selected)
    except Exception as error:
        failed=True
        report={'schema':'biolens-ancestry-reference-inspection/1','upstreamCommit':COMMIT,'identityUnverified':True,'validatedModel':False,'selectedBuilds':list(selected),'error':str(error)}
    output=json.dumps(report,indent=2)
    if args.report_output:
        with args.report_output.resolve().open('x') as stream:stream.write(output)
        print(json.dumps({'reportOutput':str(args.report_output.resolve()),'identityUnverified':report['identityUnverified'],'selectedBuilds':report['selectedBuilds']}))
    else:print(output)
    if failed:raise SystemExit(1)


if __name__ == "__main__":
    main()
