import {useStagedSceneEvidence} from '../src/use-staged-scene-evidence.js';
import {mountedSceneEvidence} from './helpers/staged-scene-fixture.js';
import {readSceneProjectionGate} from '../src/staged-scene-evidence.js';
import {signalObservationOwner,signalObservationVisualGate} from '../src/scene-signal-observation-manager.js';
import {selectedPrimerTracks} from '../shared/primer-pair-selection.js';
import {canonicalSpanGeometry,setCanonicalSpanVisualContext} from '../src/owned-canonical-transcript-presentation.js';
import {transcriptSourceIdentity} from '../shared/transcript-display.js';
import {useCanonicalTranscriptSpanScene} from '../src/use-canonical-transcript-span-scene.js';
import {actualReferenceMolecularCaller} from './helpers/reference-molecular-caller.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act, useMemo, useLayoutEffect } from 'react';
import { createRoot } from '@react-three/fiber';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { parse } from '@babel/parser';
import { useTranscriptReadScope } from '../src/use-transcript-read-scope.js';
import { bindSelectedEvidenceRecord, EVIDENCE_DEPENDENCY_SOURCE as sourceBrand } from '../shared/evidence-selected-source.js';
import { useTranscriptToolDependency } from '../src/use-transcript-tool-dependency.js';
import { useWorkspaceFieldReceipt } from '../src/use-workspace-field.js';
import { activateWorkspaceFieldActor } from '../src/workspace-field-owner.js';
import { createSelectionIntent } from '../shared/selection-intent.js';
import { useEvidenceTracks } from '../src/useEvidenceTracks.js';
import * as ownedEvidence from '../src/use-owned-evidence-tracks.js';
import {prepareOwnedTranscriptCatalogue,estimateTranscriptEnumeration} from '../src/owned-transcript-catalogue-preparation.js';
import {prepareOwnedReferenceImportProjection} from '../src/owned-reference-import-projection.js';
import {prepareOwnedWorkspaceCanonicalCatalogue,prepareOwnedReferenceCanonicalCatalogue,prepareOwnedCanonicalViewport,continuesOwnedCanonicalOriginalPlan} from '../src/owned-workspace-canonical-catalogue.js';
import {api} from '../src/api.js';
import {createWorkspacePublicationOwner,workspacePublicationScope,readOwnedWorkspacePublication} from '../src/owned-workspace-publication.js';
import {useOwnedWorkspaceCanonical} from '../src/use-owned-workspace-canonical.js';
import {useOwnedTranscriptPresentation} from '../src/use-owned-transcript-presentation.js';
import {browsingState} from '../shared/browsing.js';
import {projectEvidenceData,projectOverviewTracks} from '../shared/automatic-presentation.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {prepareOwnedCanonicalTranscriptParts} from '../src/owned-canonical-transcript-parts.js';
import {transcriptContextModels,transcriptContextParts} from '../shared/transcript-context.js';
import {projectImportedTracks} from '../shared/import-source-context.js';
import { createTranscriptCatalogReader, selectTranscriptCatalog, selectTranscriptPrioritySource } from '../shared/transcript-catalog.js';
import { createAutomaticProjectionReader } from '../shared/automatic-projection-reader.js';
import { evidenceWireResponse } from './helpers/evidence-wire-response.js';
import { initialState, applyAction } from '../shared/model.js';
import { useReferenceScientificScope } from '../src/use-reference-scientific-scope.js';
import { useEvidenceDependencySourceOwner } from '../src/use-evidence-dependency-source-owner.js';
import { evidenceDependencyCanonicalKey } from '../shared/evidence-dependency-source-receipt.js';
import { useReferenceViewport } from '../src/use-reference-viewport.js';
import { evidenceRuntimePolicy } from '../shared/evidence-runtime-policy.js';
import { createEvidenceResourceGovernor, createGovernedEvidenceResourceLedger } from '../shared/evidence-resource-governor.js';
import { runAutomaticAnalysis, automaticSource, transcriptModel } from '../shared/automatic-analysis.js';
import { transcriptSelectionKey } from '../shared/transcript-selection.js';
const url = new URL('../src/AutomaticAnalysis.jsx', import.meta.url),
  source = await readFile(url, 'utf8'),
  ast = parse(source, {
    sourceType: 'module',
    plugins: ['jsx']
  }),
  require = createRequire(import.meta.url),
  shared = ast.program.body.filter(node => node.type === 'ImportDeclaration' && node.source.value.startsWith('../shared/')).map(node => source.slice(node.start, node.end).replace(node.source.extra.raw, JSON.stringify(new URL(node.source.value, url).href))).join('\n'),
  start = source.indexOf('export function useAutomaticAnalysis('),
  end = source.indexOf('export default function AutomaticAnalysis('),
  module = `import {useCallback,useMemo,useState,useRef,useEffect,useLayoutEffect} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};\nimport {useNavigationLayerProducer} from ${JSON.stringify(new URL('../src/use-navigation-layer-producer.js',import.meta.url).href)};\n${shared}\nconst EMPTY_MODELS=[],EMPTY_SEGMENTS=[];\n${source.slice(start, end).replace("new URL('./automatic-analysis.worker.js',import.meta.url)", "'controlled-worker'")}`,
  {
    useAutomaticAnalysis
  } = await import('data:text/javascript;base64,' + Buffer.from(module).toString('base64'));
const flush = async () => {
    for (let i = 0; i < 320; i++) await Promise.resolve();
  },
  zero = {
    readers: 0,
    transientBytes: 0,
    retainedBytes: 0,
    rowSlots: 0,
    keySlots: 0
  };
async function fixture(run, {
  actualChild = false,
  twoModels = false,
  qualifiedReads = true,
  claimedReadScope = null,
  coldSupport = false,
  completeEvidence = false,
  holdEvidenceNeighbors = false,
  holdEvidenceFrom = Infinity,
  neighborVersion = undefined,
  neighborVersionFrom = 1,
  observeEvidenceRequest = null,
  isolateOwnedSource = false,
  secondGeneSource = false,
  secondIntervalSource = false,
  initialWireVersion = 'v1',
  renderEvidence = null
} = {}) {
  let actorLive = true;
  let selected = null;
  const selectionIntent = createSelectionIntent();
  const previous = {
      fetch: globalThis.fetch,
      Worker: globalThis.Worker,
      act: globalThis.IS_REACT_ACT_ENVIRONMENT,
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout
    },
    policy = evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),
    scope = {
      actorId: 'actor',
      sessionToken: {},
      isCurrent: () => actorLive
    },
    governor = createEvidenceResourceGovernor(policy.aggregate),
    ledger = createGovernedEvidenceResourceLedger({
      ...scope,
      ...policy.reference,
      governor
    }),
    originalEvidenceLedger = createGovernedEvidenceResourceLedger({
      ...scope,
      ...policy.evidence,
      governor
    }),
    evidenceLedger = observeEvidenceRequest?Object.freeze({...originalEvidenceLedger,request:input=>observeEvidenceRequest(input,originalEvidenceLedger,governor,policy)}):originalEvidenceLedger,
    evidenceResources = {
      ...policy.evidence,
      ledger: evidenceLedger,
      preparationSupport: coldSupport
    },
    resources = {
      ...policy.reference,
      ledger
    },
    readScope = {
      workspaceId: 'workspace',
      isCurrent: scope.isCurrent
    },
    owner = {},
    scientificOwner = {},
    selectedToken = {},
    taskOwner = {},
    referenceSource = {
      provider: 'UCSC',
      assembly: 'hg38',
      hubUrl: null,
      version: null
    },
    catalog = [],
    a = {
      id: 'a',
      source: 'UCSC',
      assembly: 'hg38',
      sourceTrack: 'provider-a',
      kind: 'genes',
      type: 'bigGenePred',
      features: []
    },
    b = {
      id: 'b',
      source: 'UCSC',
      assembly: 'hg38',
      sourceTrack: 'provider-b',
      kind: secondGeneSource?'genes':secondIntervalSource?'custom':'conservation',
      type: secondGeneSource?'bigGenePred':secondIntervalSource?'bed':'bigWig',
      features: []
    },
    state = applyAction(initialState(), {
      id: 'load',
      type: 'load',
      payload: {
        genome: 'hg38',
        chrom: 'chr1',
        start: 20,
        sequence: 'N'.repeat(20),
        source: 'UCSC',
        tracks: [a, b]
      }
    }),
    initial = {
      id: 'workspace',
      owner: 'actor',
      members: ['actor'],
      roles: {
        actor: 'owner'
      },
      initial: state,
      state,
      revision: 0,
      events: []
    },
    workRef = {
      current: initial
    },
    models = [{
      schema: 'biolens-transcript-model/1',
      id: 'chosen',
      genome: 'hg38',
      chrom: 'chr1',
      strand: '+',
      exons: [{
        start: 0,
        end: 30
      }, {
        start: 40,
        end: 60
      }],
      cdsStart: 0,
      cdsEnd: 60,
      geneticCode: 1
    }],
    settings = {
      motifs: false,
      primers: true,
      primerTemplate: 'transcript',
      layers: {}
    },
    requests = [],
    workers = [],
    evidenceBodies = [],evidenceRequests=[],preparationObservations=[],
    timers = new Map();
  let timerSerial = 0,chromosomeSize=1000000,evidenceObserver=null;const heldEvidenceNeighbors=[];
  let root,
    current,
    work = initial;
  const noop = () => {},
    view = {
      center: 30,
      span: 10
    },
    chromosomes = [{
      name: 'chr1',
      size: 1000000
    }],
    tileCache = {
      current: new Map()
    };
  a.features.push({
    id: 'chosen',
    start: 0,
    end: 60,
    score: 0,
    details: {
      transcriptModel: models[0]
    }
  });
  if(twoModels)a.features.push({
    ...a.features[0],id:'chosen-b',end:100,
    details:{transcriptModel:{...models[0],id:'chosen-b',exons:[{start:0,end:30},{start:80,end:100}],cdsEnd:100}}
  });
  let wireFeatures = a.features,wireFeaturesB=[], wireSignedZero = false, wireFetchedAt='2026-10-22T00:00:00Z',wireMetadata=null,wireVersion=initialWireVersion;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.setTimeout = (callback, delay, ...args) => {
    if (delay !== 100) return previous.setTimeout(callback, delay, ...args);
    const id = {
      timer: ++timerSerial
    };
    timers.set(id, () => callback(...args));
    return id;
  };
  globalThis.clearTimeout = id => timers.delete(id) || previous.clearTimeout(id);
  globalThis.fetch = (raw, {
    signal
  }) => new Promise((resolve, reject) => {
    const url = new URL(raw, 'http://fixture');
    if (url.pathname === '/api/genome/hg38/chromosomes') {
      resolve(new Response(JSON.stringify(chromosomes), {
        headers: {
          'content-type': 'application/json'
        }
      }));
      return;
    }
    if (url.pathname === '/api/track') {
      evidenceRequests.push(url.href);
      const intent = url.searchParams.get('id') === 'a' ? a : b;
      const wire = evidenceWireResponse(url.href, {
        ...wireMetadata,
        sourceVersion: neighborVersion!==undefined&&Number(url.searchParams.get('start'))>=neighborVersionFrom?neighborVersion:wireVersion,
        fetchedAt: wireFetchedAt,
        features: intent === a ? wireFeatures : wireFeaturesB
      }, {
        sourceTrack: intent.sourceTrack,pageMetadata:wireMetadata
      });
      wire.text().then(text => {
        if(completeEvidence){const deliver=()=>resolve(new Response(text,{headers:wire.headers}));if(holdEvidenceNeighbors&&Number(url.searchParams.get('start'))>0||Number(url.searchParams.get('start'))>=holdEvidenceFrom){heldEvidenceNeighbors.push(deliver);signal.addEventListener('abort',()=>reject(new DOMException('Held evidence retired','AbortError')),{once:true});}else deliver();return;}
        const row = {
          url,
          signal,
          cancelled: false
        };
        evidenceBodies.push(row);
        resolve(new Response(new ReadableStream({
          start(controller) {
            const frame=text.split('\n')[0];
            controller.enqueue(new TextEncoder().encode((intent===a&&wireSignedZero?frame.replace('"score":0','"score":-0'):frame) + '\n'));
          },
          cancel() {
            row.cancelled = true;
          }
        }), {
          headers: wire.headers
        }));
      });
      return;
    }
    assert.equal(url.pathname, '/api/region');
    const request = {
      url,
      signal,
      resolve
    };
    requests.push(request);
    signal.addEventListener('abort', () => reject(new DOMException('Pending reference retired', 'AbortError')), {
      once: true
    });
  });
  globalThis.Worker = class {
    constructor() {
      workers.push(this);
      this.sent = [];
    }
    postMessage(message) {
      if (message.type === 'cancel') {
        queueMicrotask(() => this.onmessage?.({
          data: {
            type: 'cancelled',
            id: message.id,
            key: message.key
          }
        }));
        return;
      }
      this.sent.push(message);
      queueMicrotask(() => {
        if (!this.terminated) this.onmessage?.({
          data: {
            id: message.id,
            key: message.key,
            result: runAutomaticAnalysis(message.input)
          }
        });
      });
    }
    terminate() {
      this.terminated = true;
    }
  };
  function Probe() {
    const scientific = useReferenceScientificScope({
        owner: scientificOwner,
        work,
        historyIndex: null,
        readWork: () => workRef.current,
        isCurrent: scope.isCurrent
      }),
      readScientific = useReferenceScientificScope({
        owner: scientificOwner,
        work,
        historyIndex: null,
        readWork: () => workRef.current,
        isCurrent: scope.isCurrent,
        mode: 'sequence'
      }),
      sourceOwner = useEvidenceDependencySourceOwner({
        owner,
        work,
        assembly: 'hg38',
        catalog,
        historyIndex: null,
        workRef,
        isCurrent: scope.isCurrent
      }),
      pair = useReferenceViewport({
        ...scope,
        work,
        state: work.state,
        view,
        sceneLevel: 'chromosome',
        chromosomes,
        historyIndex: null,
        accessMode: 'paired',
        readOwner: readScientific,
        scientificOwner: scientific,
        referenceSource,
        evidenceContextOwner: 'source-intent',
        resources,
        dependencyScope: readScope,
        prefetch: {
          enabled: false
        },
        tileCache,
        setChromosomeAssembly: noop,
        setChromosomes: noop,
        setStream: noop,
        setLoadingTiles: noop,
        fail(error) {
          throw Error(error);
        }
      }),
      evidence = useEvidenceTracks(work.state, {
        genome: 'hg38',
        chrom: 'chr1',
        size: chromosomeSize
      }, view, true, 'workspace', null, {
        ...scope,
        catalog,
        resources: evidenceResources,
        dependencyScope: readScope,
        dependencySourceOwner: sourceOwner
      }),
      projection = useMemo(() => createAutomaticProjectionReader(), []),
      automatic = useMemo(() => projection({
        sourceData: work.state,
        state: work.state,
        historyIndex: null,
        draftPending: false,
        workspaceId: 'workspace',
        analyses: [],
        evidenceTracks: evidence.tracks,
        hasEvidenceIntent: evidence.hasIntent
      }, null), [projection, work.state, evidence.tracks, evidence.hasIntent]),
      readCatalog = useMemo(() => createTranscriptCatalogReader(transcriptModel), []),
      catalogModels = isolateOwnedSource&&wireFeatures!==a.features?[]:readCatalog(automatic.tracks),
      parsedModels = useMemo(() => selectTranscriptCatalog(catalogModels, twoModels?transcriptModel(selected):null, {
        genome: 'hg38',
        chrom: 'chr1',
        start: 20,
        end: 40
      }), [catalogModels,selected]),
      access = pair.read,
      qualifiedTrack = automatic.tracks.find(track => track.id === 'a'),
      requiredRead = useTranscriptReadScope({
        models: parsedModels,
        sources: readCatalog.sources(),
        workspaceId: 'workspace',
        fallback: pair.scientific
      }),
      local = automaticSource({
        state: work.state,
        owner: 'workspace',
        actorId: 'actor'
      }),
      dependency = useMemo(() => access ? {
        actorId: 'actor',
        source: access.source,
        token: selectedToken,
        isCurrent: access.isCurrent
      } : null, [access]),
      preferredReceipt = actualChild ? useWorkspaceFieldReceipt('workspace', 'preferred-transcript', 'input', '') : null,
      candidate = actualChild ? selectTranscriptPrioritySource(readCatalog.sources(), {
        workspaceId: 'workspace',
        selectedModel: transcriptModel(selected),
        genome: 'hg38',
        chrom: 'chr1',
        start: 20,
        end: 40
      }) : null,
      childDependency = actualChild ? useTranscriptToolDependency({
        referenceOwner: access,
        remoteCurrent: access?.isCurrent,
        workspaceId: 'workspace',
        actorId: 'actor',
        preferredReceipt,
        selectionIntent,
        selected,
        candidate
      }) : dependency,
      analysis = useAutomaticAnalysis({
        state: local.state,
        owner: 'workspace',
        taskOwner,
        transcripts: parsedModels,
        selected,
        parsedSelected: transcriptModel(selected),
        preferredTranscript: actualChild ? '' : transcriptSelectionKey(models[0]),
        settings,
        domain: 'project',
        referenceAccess: pair.scientific,
        referenceReadAccess: access,
        referenceReadScope: qualifiedReads?(claimedReadScope??requiredRead):null,
        referenceDependency: childDependency
      });
    current = {
      canonicalState:local.state,
      scientific,
      scientificAccess: pair.scientific,
      sourceOwner,
      access,
      requiredRead,
      analysis,
      evidence,
      catalogModels,
      parsedModels,
      candidate,
      childDependency
    };
    useLayoutEffect(()=>{evidenceObserver?.(current);});
    if(coldSupport){const features=evidence.tracks.find(track=>track.id==='a')?.features;if(features?.length)preparationObservations.push(ownedEvidence.readOwnedEvidencePreparationInput(features,{ledger:evidenceLedger,actorId:scope.actorId,sessionToken:scope.sessionToken})!==null);}
    return renderEvidence?.(current,{ledger:evidenceLedger,actorId:scope.actorId,sessionToken:scope.sessionToken},view)??null;
  }
  const render = async () => act(async () => {
      root.render(React.createElement(Probe));
      await flush();
    }),
    append = (type, payload) => {
      const event = {
        id: 'event-' + (work.revision + 1),
        type,
        payload
      };
      work = {
        ...work,
        state: applyAction(work.state, event),
        events: [...work.events, event],
        revision: work.revision + 1
      };
      workRef.current = work;
    };
  try {
    if (actualChild) activateWorkspaceFieldActor('actor');
    root = createRoot({
      width: 20,
      height: 20
    });
    await root.configure({
      gl: {
        render() {},
        setSize() {},
        setPixelRatio() {}
      },
      size: {
        width: 20,
        height: 20,
        top: 0,
        left: 0
      },
      frameloop: 'never',
      dpr: 1
    });
    await render();
    for (let round = 0; round < 4; round++) await act(async () => {
      for (const [id, callback] of [...timers]) {
        timers.delete(id);
        callback();
      }
      await flush();
    });
    if (actualChild) {
      const track = current.evidence.tracks.find(track => track.id === 'a');
      selected = bindSelectedEvidenceRecord(track.features[0], track);
      selectionIntent.invalidate();
      await render();
    }
    assert.equal(current.access?.isCurrent(), true);
    if(!claimedReadScope){
      assert.ok(requests.some(row => !row.url.searchParams.has('context')));
      assert.ok(requests.some(row => row.url.searchParams.get('context') === 'transcript-tool'));
    }
    await run({
      get current() {
        return current;
      },
      get work() {
        return work;
      },
      workRef,
      retireActor: () => {
        actorLive = false;
      },
      append,
      render,
      selectModel: async id => {
        const track=current.evidence.tracks.find(track=>track.id==='a');
        selected=bindSelectedEvidenceRecord(track.features.find(feature=>feature.id===id),track);
        selectionIntent.invalidate();
        await render();
      },
      settleEvidence: async () => {
        for (let round = 0; round < 4; round++) await act(async () => {
          for (const [id, callback] of [...timers]) {
            timers.delete(id);
            callback();
          }
          await flush();
        });
      },
      requests,
      workers,
      observeEvidence:callback=>{evidenceObserver=callback;callback?.(current);},
      releaseEvidenceNeighbors:async()=>{for(const release of heldEvidenceNeighbors.splice(0))release();await act(async()=>{await flush();});},
      setSourceExtent:async size=>{chromosomeSize=size;chromosomes[0].size=size;await render();},
      setView: async patch=>{Object.assign(view,patch);await render();},
      setWireFeatures: (features, signedZero=false) => { wireFeatures = features; wireSignedZero=signedZero; },
      setSecondSourceFeatures:features=>{wireFeaturesB=features;},
      setWireFetchedAt: value => { wireFetchedAt=value; },
      setWireVersion: value=>{wireVersion=value;},
      setWireMetadata: value => {wireMetadata=value;},
      usage: () => ({...governor.diagnostics().used}),
      fundingScope: {ledger:evidenceLedger,actorId:scope.actorId,sessionToken:scope.sessionToken},
      fundingScope: {ledger:evidenceLedger,actorId:scope.actorId,sessionToken:scope.sessionToken},
      preparationObservations,evidenceRequests,
      queueEvidenceTransientAfterRelease: releasedUnits => {
        const remaining=Math.min(
          policy.evidence.capacity.transientBytes-policy.evidence.foregroundReserve.transientBytes-policy.evidence.structureReserve.transientBytes-evidenceLedger.diagnostics().used.transientBytes,
          policy.aggregate.capacity.transientBytes-policy.aggregate.foregroundReserve.transientBytes-policy.aggregate.structureReserve.transientBytes-governor.diagnostics().used.transientBytes
        )+releasedUnits;
        return evidenceLedger.request({key:evidenceLedger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...zero,transientBytes:remaining}});
      },
      blockEvidenceRetained: async () => {
        const remaining=Math.min(
          policy.evidence.capacity.retainedBytes-policy.evidence.foregroundReserve.retainedBytes-policy.evidence.structureReserve.retainedBytes-evidenceLedger.diagnostics().used.retainedBytes,
          policy.aggregate.capacity.retainedBytes-policy.aggregate.foregroundReserve.retainedBytes-policy.aggregate.structureReserve.retainedBytes-governor.diagnostics().used.retainedBytes
        );
        const ticket=evidenceLedger.request({key:evidenceLedger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...zero,retainedBytes:remaining}});
        await ticket.ready;
        return ()=>{const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring'].includes(status))ticket.finish();};
      },
      unmount:async()=>{await act(async()=>root.unmount());root=null;},
      a,
      key: evidenceDependencyCanonicalKey(a, 'hg38', 'workspace')
    });
  } finally {
    if (root) await act(async () => root.unmount());
    ledger.dispose();
    evidenceLedger.dispose();
    governor.dispose();
    globalThis.setTimeout = previous.setTimeout;
    globalThis.clearTimeout = previous.clearTimeout;
    if (actualChild) activateWorkspaceFieldActor(null);
    assert.deepEqual(governor.diagnostics().used, zero);
    globalThis.fetch = previous.fetch;
    globalThis.Worker = previous.Worker;
    if (previous.act === undefined) delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT = previous.act;
  }
}
test('actual governed E catalogue initial publication retains ordinary and selected P demands once each appears', () => fixture(async f => {
  assert.ok(f.requests.length >= 2);
  assert.ok(f.current.parsedModels.length);
  assert.ok(f.requests.every(row => !row.signal.aborted), 'initial private registration/publication handover cancelled real P demand: ' + JSON.stringify(f.requests.map(row => ({
    context: row.url.searchParams.get('context'),
    start: row.url.searchParams.get('start'),
    aborted: row.signal.aborted
  }))));
}));
test('actual governed E catalogue B overlay retains original A P demand through automatic projection and read scope', () => fixture(async f => {
  const requests = [...f.requests];
  f.append('overlay', {
    key: 'b',
    enabled: false
  });
  await f.render();
  assert.ok(requests.every(row => !row.signal.aborted), 'unrelated B catalogue handover retired A P demands: ' + JSON.stringify({
    models: f.current.parsedModels.length,
    qualified: f.current.requiredRead.qualified,
    requests: f.requests.map(row => ({
      context: row.url.searchParams.get('context'),
      aborted: row.signal.aborted
    }))
  }));
  assert.equal(f.requests.length, requests.length);
}));
for (const reason of ['hide', 'remove-readd', 'version', 'actor', 'locus-ABA']) test('actual E continuity still retires original P demand for ' + reason, () => fixture(async f => {
  const requests = [...f.requests];
  if (reason === 'hide') f.append('overlay', {
    key: 'a',
    enabled: false
  });else if (reason === 'remove-readd') {
    f.append('removeTrack', {
      id: 'a'
    });
    f.append('track', f.a);
  } else if (reason === 'version') f.append('track', {
    ...f.a,
    sourceVersion: 'new-pin'
  });else if (reason === 'actor') f.retireActor();else {
    f.append('browse', {
      genome: 'hg38',
      chrom: 'chr2',
      start: 20,
      end: 40
    });
    f.append('browse', {
      genome: 'hg38',
      chrom: 'chr1',
      start: 20,
      end: 40
    });
  }
  await f.render();
  assert.ok(requests.every(row => row.signal.aborted), 'old scope must not be preserved across ' + reason);
},{actualChild:true,twoModels:true}));
test('actual child preferred/selection/source guard preserves selected A P delivery through unrelated B routing update', () => fixture(async f => {
  const old = f.current.childDependency,
    selected = f.requests.filter(row => row.url.searchParams.get('context') === 'transcript-tool'),
    ordinary = f.requests.filter(row => !row.url.searchParams.has('context'));
  assert.equal(old.isCurrent(), true);
  f.append('overlay', {
    key: 'b',
    enabled: false
  });
  await f.render();
  await f.settleEvidence();
  assert.equal(old.isCurrent(), true, 'B update should retain the original child owner: ' + JSON.stringify({
    ordinary: ordinary.map(row => row.signal.aborted),
    selected: selected.map(row => row.signal.aborted),
    selectedCount: f.requests.filter(row => row.url.searchParams.get('context') === 'transcript-tool').length
  }));
  assert.ok(ordinary.every(row => !row.signal.aborted));
  assert.ok(selected.every(row => !row.signal.aborted), 'valid actual child A source remint retired selected P delivery');
  assert.equal(f.requests.filter(row => row.url.searchParams.get('context') === 'transcript-tool').length, selected.length);
}, {
  actualChild: true
}));

test('unchanged repeated ROOT delivery retains one fixed feature owner with bounded live funding',()=>fixture(async f=>{
  const features=f.current.evidence.tracks.find(track=>track.id==='a').features,usages=[];
  for(let index=0;index<10;index++){
    await act(async()=>{f.current.evidence.retry('a');await flush();});
    await f.settleEvidence();
    assert.equal(f.current.evidence.tracks.find(track=>track.id==='a').features,features);
    usages.push(f.usage());
  }
  for(const field of Object.keys(usages[0]))assert.equal(usages.at(-1)[field],usages[2][field],field+' must not accumulate prior generation ownership');
},{actualChild:true}));

for(const change of ['model','provenance','signed-zero'])test('new ROOT '+change+' replaces features instead of preserving stale identity',()=>fixture(async f=>{
  const previous=f.current.evidence.tracks.find(track=>track.id==='a').features;
  const next=structuredClone(f.a.features);
  if(change==='model')next[0].details.transcriptModel.geneticCode=2;
  else if(change==='provenance')f.setWireFetchedAt('2026-10-25T00:00:00Z');
  else next[0].score=-0;
  f.setWireFeatures(next,change==='signed-zero');
  await act(async()=>{f.current.evidence.retry('a');await flush();});
  await f.settleEvidence();
  assert.notEqual(f.current.evidence.tracks.find(track=>track.id==='a').features,previous);
  if(change==='signed-zero')assert.ok(Object.is(f.current.evidence.tracks.find(track=>track.id==='a').features[0].score,-0));
  if(change==='provenance')assert.equal(f.current.evidence.tracks.find(track=>track.id==='a').features[0].provenance.fetchedAt,'2026-10-25T00:00:00Z');
}));

test('actual selected model ordering preserves the same complete ordinary reference union lifetime',()=>fixture(async f=>{
  const ordinary=f.requests.filter(row=>!row.url.searchParams.has('context'));
  const before=f.current.parsedModels.map(model=>model.id);
  assert.deepEqual(before,['chosen','chosen-b']);
  assert.equal(f.current.requiredRead.qualified,true);
  const workerBefore=f.workers.flatMap(worker=>worker.sent).at(-1);
  assert.deepEqual(workerBefore.input.transcripts.map(model=>model.id),before);
  const selectedBefore=f.requests.filter(row=>row.url.searchParams.get('context')==='transcript-tool');
  await f.selectModel('chosen-b');
  assert.deepEqual(f.current.parsedModels.map(model=>model.id),['chosen-b','chosen'],'original scientific selection ordering remains observable');
  assert.equal(f.current.requiredRead.qualified,true);
  assert.ok(ordinary.every(row=>!row.signal.aborted),'same complete models with a new selected order must retain the original ordinary physical demand');
  assert.equal(f.requests.filter(row=>!row.url.searchParams.has('context')).length,ordinary.length);
  assert.ok(selectedBefore.every(row=>row.signal.aborted),'the old selected demand still retires');
  assert.equal(f.current.candidate.model.id,'chosen-b');
  assert.equal(f.current.childDependency.isCurrent(),true);
  assert.ok(f.requests.some(row=>row.url.searchParams.get('context')==='transcript-tool'&&!selectedBefore.includes(row)&&!row.signal.aborted),'B owns a fresh selected demand; its first missing interval remains deliberately held');
  const workerAfter=f.workers.flatMap(worker=>worker.sent).at(-1);
  assert.deepEqual(workerAfter.input.transcripts.map(model=>model.id),['chosen-b','chosen']);
  assert.notEqual(workerAfter.key,workerBefore.key,'scientific worker identity retains ordered catalogue semantics');
},{actualChild:true,twoModels:true}));

for(const change of ['model-change','model-removal'])test('ordinary neutral lifetime retires on '+change,()=>fixture(async f=>{
  const ordinary=f.requests.filter(row=>!row.url.searchParams.has('context'));
  const next=structuredClone(f.a.features);
  if(change==='model-change')next[1].details.transcriptModel.geneticCode=2;
  else next.pop();
  f.setWireFeatures(next);
  await act(async()=>{f.current.evidence.retry('a');await flush();});
  await f.settleEvidence();
  assert.ok(ordinary.every(row=>row.signal.aborted));
},{actualChild:true,twoModels:true}));

test('unqualified paired input retains original ordered full-scientific physical lifetime',()=>fixture(async f=>{
  const ordinary=f.requests.filter(row=>!row.url.searchParams.has('context'));
  await f.selectModel('chosen-b');
  assert.deepEqual(f.current.parsedModels.map(model=>model.id),['chosen-b','chosen']);
  assert.ok(ordinary.every(row=>row.signal.aborted),'unqualified path must retain its original ordered request lifetime');
},{actualChild:true,twoModels:true,qualifiedReads:false}));

for(const [name,claimedReadScope] of [
  ['missing',{qualified:true}],
  ['null',{qualified:true,isCurrent:null}],
  ['boolean',{qualified:true,isCurrent:true}],
  ['string',{qualified:true,isCurrent:'current'}]
])test('claimed-qualified '+name+' read predicate refuses actual remote IO without full fallback',()=>fixture(async f=>{
  assert.equal(f.current.scientificAccess.isCurrent(),true,'full scientific access remains valid, so absence of fallback is meaningful');
  assert.equal(f.current.requiredRead.qualified,true,'actual producer scope is complete; malformed prop is isolated to the hook boundary');
  assert.equal(f.requests.length,0,'claimed qualification without a callable read owner cannot borrow scientific acquire');
},{actualChild:true,twoModels:true,claimedReadScope}));

test('actual complete catalogue growth preserves the still-required current ordinary A interval',()=>fixture(async f=>{
  const ordinary=f.requests.filter(row=>!row.url.searchParams.has('context')),oldRead=f.current.requiredRead;
  assert.deepEqual(f.current.parsedModels.map(model=>model.id),['chosen']);
  const second=structuredClone(f.a.features[0]);
  second.id='chosen-b';second.end=100;
  second.details.transcriptModel={...second.details.transcriptModel,id:'chosen-b',exons:[{start:0,end:30},{start:80,end:100}],cdsEnd:100};
  f.setSecondSourceFeatures([second]);
  await act(async()=>{f.current.evidence.retry('b');await flush();});await f.settleEvidence();
  assert.deepEqual(f.current.parsedModels.map(model=>model.id),['chosen','chosen-b']);
  assert.equal(oldRead.isCurrent(),true,'old A source/model qualification still current');
  assert.equal(f.current.requiredRead.qualified,true,'new complete A+B catalogue source qualification is current');
  assert.deepEqual(f.workers.flatMap(worker=>worker.sent).at(-1).input.transcripts.map(model=>model.id),['chosen','chosen-b']);
  assert.ok(ordinary.every(row=>!row.signal.aborted),'growth must retain a current required ordinary A interval');
},{actualChild:true,secondGeneSource:true}));
test('actual owned E producer exposes a funded preparation support input only for its original feature array',()=>fixture(async f=>{
  const track=f.current.evidence.tracks.find(track=>track.id==='a'),before=f.usage();
  const read=ownedEvidence.readOwnedEvidencePreparationInput;
  const receipt=read?.(track.features,f.fundingScope)??null;
  assert.ok(receipt,'actual cold-opted producer must supply an original construction/support receipt');
  assert.equal(receipt.counts.rows,2);
  assert.ok(receipt.counts.frameBytes>0);
  assert.equal(typeof receipt.acquire,'function');
  assert.ok(f.preparationObservations.includes(false),'actual visible pre-ACK publication must not expose support');
  assert.ok(f.preparationObservations.includes(true),'post-ACK update must expose readiness');
  assert.deepEqual(f.usage(),before,'readonly lookup cannot retain or reserve');
  assert.equal(read([...track.features],f.fundingScope),null,'manual array cannot borrow construction provenance');
  assert.equal(read(track.features,{...f.fundingScope,sessionToken:{}}),null);
  assert.equal(read(track.features,{...f.fundingScope,actorId:'other-actor'}),null);
  assert.equal(read(track.features,{...f.fundingScope,ledger:{owns(){throw Error('wrong ledger must not be invoked');}}}),null);
  let probes=0;
  const proxy=new Proxy(track.features,{get(){probes++;throw Error('must not inspect unknown proxy');},getPrototypeOf(){probes++;throw Error('must not inspect unknown proxy');},ownKeys(){probes++;throw Error('must not inspect unknown proxy');},getOwnPropertyDescriptor(){probes++;throw Error('must not inspect unknown proxy');}});
  assert.equal(read(proxy,f.fundingScope),null);
  assert.equal(probes,0);
  const support=await receipt.acquire({signal:new AbortController().signal});
  assert.ok(support);
  support.release();support.release();
},{twoModels:true,coldSupport:true}));

for(const field of ['cdsStart','cdsEnd','transl_table'])test('stage2 actual owned JSON numeric coercion prices fitting '+field+' array scratch',()=>fixture(async f=>{
 const details={genome:'hg38',chrom:'chr1',exonStarts:[0,20],exonEnds:[10,65],cdsStart:0,cdsEnd:65,[field]:Array(10000).fill('0')};
 f.setWireFeatures([{id:'SIMULATED-coercion',name:'SIMULATED-coercion',start:0,end:65,strand:'+',details}]);
 await act(async()=>{f.current.evidence.retry('a');await flush();});await f.settleEvidence();
 const track=f.current.evidence.tracks.find(track=>track.id==='a'),before=f.usage();assert.equal(track.features.length,1);assert.equal(track.features[0].details[field].length,10000);
 let returned;
 try{returned=await prepareOwnedTranscriptCatalogue(track.features,{scope:f.fundingScope,isCurrent:f.current.scientificAccess.isCurrent,schedule:()=>Promise.resolve()});assert.deepEqual(returned.models,createTranscriptCatalogReader(transcriptModel)([track]));assert.ok(returned.counts.coercionUnits>0);assert.ok(returned.counts.coercionSlots>=10000);assert.ok(f.usage().retainedBytes>before.retainedBytes);}
 finally{returned?.release();assert.deepEqual(f.usage(),before);}
},{coldSupport:true}));

for(const field of ['cdsStart','cdsEnd','transl_table'])test('stage2 actual owned native TypeError refunds '+field+' coercion',()=>fixture(async f=>{
 const details={genome:'hg38',chrom:'chr1',exonStarts:[0,20],exonEnds:[10,65],cdsStart:0,cdsEnd:65,[field]:{toString:'not callable',valueOf:0}};
 f.setWireFeatures([{id:'SIMULATED-coercion-error',name:'SIMULATED-coercion-error',start:0,end:65,strand:'+',details}]);
 await act(async()=>{f.current.evidence.retry('a');await flush();});await f.settleEvidence();
 const track=f.current.evidence.tracks.find(track=>track.id==='a'),before=f.usage();
 assert.throws(()=>transcriptModel(track.features[0]),TypeError);
 await assert.rejects(prepareOwnedTranscriptCatalogue(track.features,{scope:f.fundingScope,isCurrent:f.current.scientificAccess.isCurrent,schedule:()=>Promise.resolve()}),TypeError);
 assert.deepEqual(f.usage(),before);
 // Isolate actual producer/endpoint: the unchanged old AA parser would throw
 // before the new endpoint can be reached in this intentionally invalid input.
},{coldSupport:true,isolateOwnedSource:true}));

for(const field of ['cdsStart','cdsEnd','transl_table'])test('stage2 small valid owned numeric array preserves legacy '+field+' model',()=>fixture(async f=>{
 const details={genome:'hg38',chrom:'chr1',exonStarts:[0,20],exonEnds:[10,65],cdsStart:0,cdsEnd:65,[field]:[field==='cdsEnd'?'65':field==='transl_table'?'1':'0']};
 f.setWireFeatures([{id:'SIMULATED-valid-coercion',name:'SIMULATED-valid-coercion',start:0,end:65,strand:'+',details}]);
 await act(async()=>{f.current.evidence.retry('a');await flush();});await f.settleEvidence();
 const track=f.current.evidence.tracks.find(track=>track.id==='a'),before=f.usage(),expected=createTranscriptCatalogReader(transcriptModel)([track]);
 assert.equal(expected.length,1,'original supported JSON array produces a real complete model');
 let result;
 try{result=await prepareOwnedTranscriptCatalogue(track.features,{scope:f.fundingScope,isCurrent:f.current.scientificAccess.isCurrent,schedule:()=>Promise.resolve()});assert.deepEqual(result.models,expected);}
 finally{result?.release();assert.deepEqual(f.usage(),before);}
},{coldSupport:true}));

test('stage2 valid numeric coercion waits for real derived quota before model construction',()=>fixture(async f=>{
 const details={genome:'hg38',chrom:'chr1',exonStarts:[0,20],exonEnds:[10,65],cdsStart:['0'],cdsEnd:['65'],transl_table:['1']};
 f.setWireFeatures([{id:'SIMULATED-queued-coercion',name:'SIMULATED-queued-coercion',start:0,end:65,strand:'+',details}]);
 await act(async()=>{f.current.evidence.retry('a');await flush();});await f.settleEvidence();
 const track=f.current.evidence.tracks.find(track=>track.id==='a'),before=f.usage(),waiting=f.fundingScope.ledger.diagnostics().waiting,caller=new AbortController(),phases=[];let unblock,settled=false;
 const operation=prepareOwnedTranscriptCatalogue(track.features,{scope:f.fundingScope,signal:caller.signal,isCurrent:f.current.scientificAccess.isCurrent,workQuantum:1,schedule:async receipt=>{phases.push(receipt.phase);if(!unblock)unblock=await f.blockEvidenceRetained();}});
 operation.then(()=>{settled=true;},()=>{settled=true;});
 try{
  await flush();assert.ok(unblock);assert.equal(settled,false);assert.ok(phases.includes('catalogue-coercion-count'));
  assert.ok(f.fundingScope.ledger.diagnostics().waiting>waiting);assert.equal(phases.includes('catalogue-property-copy'),false);
  caller.abort();await assert.rejects(operation,{name:'AbortError'});
 }finally{unblock?.();}
 assert.deepEqual(f.usage(),before);
},{coldSupport:true}));

for(const method of ['test','exec'])test('stage2 verified accession refuses changed regex '+method+' before callback probe',()=>fixture(async f=>{
 const accession='P12345',details={genome:'hg38',chrom:'chr1',exonStarts:[0,20],exonEnds:[10,65],cdsStart:0,cdsEnd:65,verifiedAccession:true,accession};
 f.setWireFeatures([{id:'SIMULATED-regex',name:'SIMULATED-regex',start:0,end:65,strand:'+',details}]);
 await act(async()=>{f.current.evidence.retry('a');await flush();});await f.settleEvidence();
 const track=f.current.evidence.tracks.find(track=>track.id==='a'),before=f.usage(),descriptor=Object.getOwnPropertyDescriptor(RegExp.prototype,method);let changed=false,probes=0,result,error;
 try{
  await prepareOwnedTranscriptCatalogue(track.features,{scope:f.fundingScope,isCurrent:f.current.scientificAccess.isCurrent,workQuantum:1,schedule:()=>{
   if(!changed){changed=true;Object.defineProperty(RegExp.prototype,method,{...descriptor,value(...args){if(args[0]===accession)probes++;return Reflect.apply(descriptor.value,this,args);}});}
   return Promise.resolve();
  }}).then(value=>{result=value;},failure=>{error=failure;});
 }finally{Object.defineProperty(RegExp.prototype,method,descriptor);result?.release();assert.deepEqual(f.usage(),before);}
 assert.equal(changed,true);assert.equal(error?.name,'UnpreparableInputError');assert.equal(probes,0,'no verified-accession callback may run under changed regex semantics');
},{coldSupport:true}));

test('stage2 actual owned output co-admits separately and releases its exact derived funding',()=>fixture(async f=>{
 const track=f.current.evidence.tracks.find(track=>track.id==='a'),before=f.usage();
 const result=await prepareOwnedTranscriptCatalogue(track.features,{scope:f.fundingScope,isCurrent:f.current.scientificAccess.isCurrent,workQuantum:1,schedule:()=>Promise.resolve()});
 assert.deepEqual(result.models,createTranscriptCatalogReader(transcriptModel)([track]));assert.equal(result.models.length,2);assert.equal(result.isCurrent(),true);
 assert.ok(f.usage().retainedBytes>before.retainedBytes);assert.ok(Object.isFrozen(result.models));
 result.release();result.release();assert.equal(result.isCurrent(),false);assert.deepEqual(f.usage(),before);
},{twoModels:true,coldSupport:true}));

test('owned reference/import constructor preserves actual source track overflow and complete reference output',()=>fixture(async f=>{
 const features=f.current.evidence.tracks.find(track=>track.id==='a').features,before=f.usage(),state=f.current.canonicalState;
 const source=await ownedEvidence.readOwnedEvidencePreparationInput(features,f.fundingScope).acquire({});
 const expected=projectImportedTracks([source.track],state);source.release();
 const result=await prepareOwnedReferenceImportProjection(features,{scope:f.fundingScope,readState:()=>f.current.canonicalState,isCurrent:f.current.scientificAccess.isCurrent,workQuantum:1,schedule:()=>Promise.resolve()});
 assert.deepEqual(result.tracks,expected);assert.equal(result.isCurrent(),true);
 result.release();result.release();assert.equal(result.isCurrent(),false);assert.deepEqual(f.usage(),before);
},{twoModels:true,coldSupport:true}));

test('owned reference canonical source preserves complete actual E catalogue viewport and full parts',()=>fixture(async f=>{
 const features=f.current.evidence.tracks.find(track=>track.id==='a').features,before=f.usage(),state=f.current.canonicalState,options={scope:f.fundingScope,readState:()=>f.current.canonicalState,isCurrent:f.current.scientificAccess.isCurrent,workQuantum:8,schedule:()=>Promise.resolve()};
 const source=await ownedEvidence.readOwnedEvidencePreparationInput(features,f.fundingScope).acquire({});const expected=transcriptContextModels(projectImportedTracks([source.track],state),{min:-1e9,max:1e9,overlays:state.overlays});source.release();
 const catalogue=await prepareOwnedReferenceCanonicalCatalogue(features,options);let viewport,parts;
 try{assert.deepEqual(catalogue.models,expected);assert.equal(catalogue.models.length,2);viewport=await prepareOwnedCanonicalViewport(catalogue,{...options,min:20,max:30});assert.equal(viewport.sourceModels,catalogue.models);parts=await prepareOwnedCanonicalTranscriptParts(catalogue,catalogue.models.at(-1),options);assert.deepEqual(parts.parts,transcriptContextParts(catalogue.models.at(-1)));assert.equal(parts.isCurrent(),true);}
 finally{parts?.release();viewport?.release();catalogue.release();}assert.deepEqual(f.usage(),before);
},{twoModels:true,coldSupport:true}));

test('owned mixed canonical composition keeps actual native and E sources with independent physical leases',()=>fixture(async f=>{
 const features=f.current.evidence.tracks.find(track=>track.id==='a').features,state={...f.current.canonicalState,tracks:[{id:'native-genes',kind:'genes',source:'SIMULATED native',features:[{id:'native',start:1,end:9,details:{genome:'hg38',chrom:'chr1',exonStarts:[1],exonEnds:[9],cdsStart:1,cdsEnd:9}}]}]},raw={id:'workspace',owner:'actor',members:[{id:'actor'}],initial:state,state,events:[]},policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),workRef={current:{id:raw.id}},owner=createWorkspacePublicationOwner({actorId:'actor',sessionToken:{},authRef:{current:{phase:'verified',userId:'actor'}},statusRef:{current:{userId:'actor'}},workRef,loadRef:{current:0},governor,policy:policy.evidence,priority:'foreground',schedule:()=>Promise.resolve()}),scope=workspacePublicationScope(owner),originalFetch=globalThis.fetch;let cap,catalogue;
 state.tracks.push({...state.tracks[0],id:'a',features:[{...state.tracks[0].features[0],id:'suppressed-native'}]});
 const before=f.usage();try{cap=await owner.beginRead({workspaceId:raw.id,isCurrent:()=>true});const text=JSON.stringify(raw);globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});const workspace=await api('/workspaces/'+raw.id,undefined,{workspacePublication:cap}),token=owner.prepareAccept(workspace);workRef.current=workspace;assert.equal(token.commit(),true);owner.finishRead(cap);cap=null;globalThis.fetch=originalFetch;
  const support=await ownedEvidence.readOwnedEvidencePreparationInput(features,f.fundingScope).acquire({}),ordered=[...new Map([...workspace.state.tracks,support.track].map(track=>[track.id,track])).values()],expected=transcriptContextModels(projectImportedTracks(ordered,workspace.state),{min:-1e9,max:1e9,overlays:workspace.state.overlays});support.release();
  const reference={features,scope:f.fundingScope,readState:()=>f.current.canonicalState,isCurrent:f.current.scientificAccess.isCurrent},group={...reference,tracks:[f.current.evidence.tracks.find(track=>track.id==='a')]};
  for(const composition of [{referenceSources:[reference]},{referenceTrackGroups:[group,group]}]){catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(workspace,{scope,isCurrent:f.current.scientificAccess.isCurrent,schedule:()=>Promise.resolve(),workQuantum:8,projectionTracks:ordered,...composition});assert.deepEqual(catalogue.models,expected);assert.equal(catalogue.models.length,3);assert.ok(f.usage().retainedBytes>before.retainedBytes);assert.equal(catalogue.isCurrent(),true);catalogue.release();catalogue=null;assert.deepEqual(f.usage(),before);}
  const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),sourceStart=app.indexOf('  const sourceData=useMemo('),sourceEnd=app.indexOf('  const transcriptSource =',sourceStart),canonicalStart=app.indexOf('  const fundedOverviewSource='),canonicalEnd=app.indexOf('  const transcriptPresentation=',canonicalStart),appState=browsingState(workspace.state),evidence={contextTracks:group.tracks,tracks:group.tracks,contextSourceTracks:f.current.evidence.contextSourceTracks,sourceTracks:f.current.evidence.sourceTracks,hasIntent:true,contextResolution:'ready'},sourceData={...appState,tracks:[...appState.tracks,...group.tracks]},trackData=projectEvidenceData({sourceData,state:appState,historyIndex:null,draftPending:false,workspaceId:workspace.id,analyses:[],evidenceTracks:evidence.tracks,hasEvidenceIntent:true},null);let actual,legacyCalls=0;
  const sourceExpected=transcriptContextModels(projectImportedTracks([...new Map([...workspace.state.tracks,...f.current.evidence.sourceTracks].map(track=>[track.id,track])).values()],workspace.state),{min:-1e9,max:1e9,overlays:workspace.state.overlays});
  const bindings={useMemo,useOwnedWorkspaceCanonical,useOwnedTranscriptPresentation,historyIndex:null,draftPending:false,state:appState,stream:null,evidence,referenceCatalog:{status:'ready'},work:workspace,publicationOwner:{readSupport(value){const descriptor=readOwnedWorkspacePublication(value,scope);return descriptor?{scope,descriptor}:null;}},sceneLevel:'sequence',matchingOverview:null,overviewPublicationScope:f.fundingScope,wideTrackView:false,referenceAuthority:{isCurrent:f.current.scientificAccess.isCurrent},referenceIntent:{isCurrent:f.current.scientificAccess.isCurrent},trackData,automaticResult:null,sceneState:{analyses:[]},transcriptContextModels(...args){legacyCalls++;return transcriptContextModels(...args);}};
  const run=new Function(...Object.keys(bindings),'shownView','selected',app.slice(sourceStart,sourceEnd)+app.slice(canonicalStart,canonicalEnd)+';return {fundedTranscriptOrigin,canonicalTranscripts,transcriptPreparation};'),root=createRoot({width:20,height:20});
  function Probe({selected,center=40}){actual=run(...Object.values(bindings),{center,span:80,geneView:false},selected);return null;}
  try{await root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Probe,{})));assert.equal(actual.fundedTranscriptOrigin,true);assert.equal(actual.canonicalTranscripts.sourceAdmitted,true);assert.equal(actual.transcriptPreparation.status,'ready');assert.deepEqual(actual.canonicalTranscripts.sourceModels,sourceExpected);const originalCatalogue=actual.canonicalTranscripts.catalogue,selected=actual.canonicalTranscripts.sourceModels.at(-1),calls=legacyCalls;
   // Actual App creates a fresh display-state wrapper after scalar VIEW updates.
   // Original E source backing, native document and biological mapping stay exact.
   bindings.state={...appState,view:{...appState.view,center:40.01,span:80}};
   await act(async()=>root.render(React.createElement(Probe,{center:40.01})));
   assert.equal(actual.canonicalTranscripts.catalogue,originalCatalogue,'same admitted reference descriptors and native source must survive a scalar VIEW wrapper');
   assert.equal(legacyCalls,calls,'actual owned source must never escape to legacy during reference source revalidation');
   const currentGroup={tracks:f.current.evidence.sourceTracks,scope:f.fundingScope,readState:()=>bindings.state,isCurrent:f.current.scientificAccess.isCurrent};
   const continues=(groups,plan=trackData.tracks,extra={})=>continuesOwnedCanonicalOriginalPlan(originalCatalogue,workspace,scope,plan,{referenceTrackGroups:groups,includeWorking:true,...extra});
   assert.equal(continues([currentGroup]),true,'fresh wrappers retain only exact original descriptor/source proof');
   const scientificSource={domain:'reference',sequence:sourceData.sequence,start:sourceData.start,genome:bindings.state.genome,chrom:bindings.state.chrom};
   const motifPlan=projectEvidenceData({sourceData:{...sourceData,tracks:trackData.tracks},state:bindings.state,historyIndex:null,draftPending:false,workspaceId:workspace.id,analyses:[],evidenceTracks:[],hasEvidenceIntent:false},{owner:workspace.id,source:scientificSource,motifs:{hits:[]}});
   assert.ok(motifPlan.tracks.some(track=>track.id==='automatic-motifs'),'actual original producer adds non-gene layer');
   assert.equal(continues([currentGroup],motifPlan.tracks),true,'exact reference gene descriptors survive unrelated authentic motif arrival');
   assert.equal(continues([{...currentGroup,readState:()=>({...bindings.state,start:bindings.state.start+1})}]),false,'coordinate remapping must retire');
   assert.equal(continues([{...currentGroup,isCurrent:()=>false}]),false,'current source callback cannot be bypassed');
   assert.equal(continues([{...currentGroup,tracks:currentGroup.tracks.map(track=>({...track,features:[...track.features]}))}]),false,'equal cloned features are not the original admitted descriptor');
   assert.equal(continues([{...currentGroup,tracks:currentGroup.tracks.map(track=>({...track,sourceVersion:'replaced-version'}))}]),false,'source version replacement must retire');
   assert.equal(continues([currentGroup],trackData.tracks,{includeWorking:false}),false);
   const changedPlan=projectEvidenceData({sourceData:{...sourceData,tracks:[]},state:bindings.state,historyIndex:null,draftPending:false,workspaceId:workspace.id,analyses:[],evidenceTracks:[],hasEvidenceIntent:false},null);
   assert.equal(continues([currentGroup],changedPlan.tracks),false,'actual original producer plan replacement must retire');
   await act(async()=>root.render(React.createElement(Probe,{selected,center:50})));assert.equal(actual.canonicalTranscripts.catalogue,originalCatalogue);assert.equal(legacyCalls,calls,'once real source admission succeeds, pan/inspection cannot invoke legacy construction');assert.deepEqual(actual.transcriptPreparation.fullPartsFor(selected).parts,transcriptContextParts(selected));}
  finally{await act(async()=>root.unmount());}assert.deepEqual(f.usage(),before);
 }finally{catalogue?.release();if(cap)owner.finishRead(cap);owner.retire();governor.dispose();globalThis.fetch=originalFetch;}
},{twoModels:true,coldSupport:true}));

test('owned reference/import constructor preserves exact mapped fragments from actual canonical edit',()=>fixture(async f=>{
 f.setWireMetadata({importDataset:{id:'SIMULATED-owned-import',context:{assembly:'hg38',coordinatePolicy:'declared-assembly'}},overflow:[{id:'SIMULATED-overflow',start:20,end:40}]});
 f.setWireFeatures([{id:'SIMULATED-import-record',name:'SIMULATED-import-record',start:20,end:40,strand:'+',details:{genome:'hg38',chrom:'chr1',exonStarts:[20],exonEnds:[40],cdsStart:20,cdsEnd:40}}]);
 await act(async()=>{f.current.evidence.retry('a');await flush();});await f.settleEvidence();
 f.append('edit',{start:10,end:10,sequence:'AAAAA'});await f.render();await f.settleEvidence();
 const features=f.current.evidence.tracks.find(track=>track.id==='a').features,before=f.usage();
 const source=await ownedEvidence.readOwnedEvidencePreparationInput(features,f.fundingScope).acquire({});
 const expected=projectImportedTracks([source.track],f.current.canonicalState);source.release();
 assert.equal(expected[0].features.length,2,'actual inserted canonical sequence splits retained source mapping');
 const result=await prepareOwnedReferenceImportProjection(features,{scope:f.fundingScope,readState:()=>f.current.canonicalState,isCurrent:f.current.scientificAccess.isCurrent,workQuantum:1,schedule:()=>Promise.resolve()});
 assert.deepEqual(result.tracks,expected);assert.equal(result.counts.outputRows,2);assert.deepEqual(result.tracks[0].overflow,[{id:'SIMULATED-overflow',start:20,end:40}]);
 result.release();assert.deepEqual(f.usage(),before);
},{coldSupport:true}));

test('owned reference/import constructor waits for real quota without constructor work and refunds cancellation',()=>fixture(async f=>{
 const features=f.current.evidence.tracks.find(track=>track.id==='a').features,before=f.usage(),caller=new AbortController(),phases=[];let unblock;
 const pending=prepareOwnedReferenceImportProjection(features,{scope:f.fundingScope,signal:caller.signal,readState:()=>f.current.canonicalState,isCurrent:f.current.scientificAccess.isCurrent,workQuantum:1,schedule:async receipt=>{phases.push(receipt.phase);if(!unblock)unblock=await f.blockEvidenceRetained();}});
 try{await flush();assert.ok(unblock);assert.ok(f.fundingScope.ledger.diagnostics().waiting>0);assert.ok(phases.includes('import-source-count'));assert.equal(phases.includes('import-constructor-admitted'),false);caller.abort();await assert.rejects(pending,{name:'AbortError'});}
 finally{unblock?.();}
 assert.deepEqual(f.usage(),before);
},{coldSupport:true}));

test('owned reference/import constructor denies source ABA during cooperative census',()=>fixture(async f=>{
 const features=f.current.evidence.tracks.find(track=>track.id==='a').features,before=f.usage();let changed=false;
 await assert.rejects(prepareOwnedReferenceImportProjection(features,{scope:f.fundingScope,readState:()=>f.current.canonicalState,isCurrent:f.current.scientificAccess.isCurrent,workQuantum:1,schedule:()=>{
  if(!changed){changed=true;f.append('overlay',{key:'a',enabled:false});f.append('overlay',{key:'a',enabled:true});}return Promise.resolve();
 }}),{name:'AbortError'});
 assert.equal(changed,true);assert.deepEqual(f.usage(),before);
},{coldSupport:true}));

test('owned reference/import constructor cannot acquire public clones or inspect unknown Proxy arrays',()=>fixture(async f=>{
 const features=f.current.evidence.tracks.find(track=>track.id==='a').features,before=f.usage();let probes=0;
 const proxy=new Proxy([],{get(){probes++;throw Error('unknown array probe');}});
 for(const input of [Object.freeze([...features]),proxy])await assert.rejects(prepareOwnedReferenceImportProjection(input,{scope:f.fundingScope,readState:()=>{throw Error('unowned mapping read');},isCurrent:()=>{throw Error('unowned scientific read');}}),{name:'UnpreparableInputError'});
 assert.equal(probes,0);assert.deepEqual(f.usage(),before);
},{coldSupport:true}));

test('owned reference/import constructor refuses changed Set before importing identity strings',()=>fixture(async f=>{
 const features=f.current.evidence.tracks.find(track=>track.id==='a').features,before=f.usage(),original=globalThis.Set;let changed=false,probes=0;
 function replacement(...args){if(Array.isArray(args[0])&&args[0].includes('hg38'))probes++;return Reflect.construct(original,args);}
 replacement.prototype=original.prototype;
 try{
  await assert.rejects(prepareOwnedReferenceImportProjection(features,{scope:f.fundingScope,readState:()=>f.current.canonicalState,isCurrent:f.current.scientificAccess.isCurrent,workQuantum:1,schedule:()=>{if(!changed){changed=true;globalThis.Set=replacement;}return Promise.resolve();}}),{name:'UnpreparableInputError'});
 }finally{globalThis.Set=original;}
 assert.equal(changed,true);assert.equal(probes,0);assert.deepEqual(f.usage(),before);
},{coldSupport:true}));

test('owned reference/import constructor hides published result when final canonical read retires source',()=>fixture(async f=>{
 const features=f.current.evidence.tracks.find(track=>track.id==='a').features,before=f.usage();let armed=false,reads=0;
 const readState=()=>{if(armed&&++reads===2)f.append('overlay',{key:'a',enabled:false});return f.current.canonicalState;};
 const result=await prepareOwnedReferenceImportProjection(features,{scope:f.fundingScope,readState,isCurrent:f.current.scientificAccess.isCurrent,workQuantum:1,schedule:()=>Promise.resolve()});
 assert.equal(result.isCurrent(),true);armed=true;assert.equal(result.isCurrent(),false);assert.equal(reads,2);
 result.release();assert.deepEqual(f.usage(),before);
},{coldSupport:true}));

test('owned reference/import constructor refuses changed Math.min after census before construction',()=>fixture(async f=>{
 const features=f.current.evidence.tracks.find(track=>track.id==='a').features,before=f.usage(),original=Math.min;let changed=false,probes=0;
 try{
  await assert.rejects(prepareOwnedReferenceImportProjection(features,{scope:f.fundingScope,readState:()=>f.current.canonicalState,isCurrent:f.current.scientificAccess.isCurrent,workQuantum:1,schedule:receipt=>{
   if(receipt.phase==='import-constructor-admitted'){changed=true;Math.min=()=>{probes++;return 0;};}return Promise.resolve();
  }}),{name:'UnpreparableInputError'});
 }finally{Math.min=original;}
 assert.equal(changed,true);assert.equal(probes,0);assert.deepEqual(f.usage(),before);
},{coldSupport:true}));

test('stage2 separately prepays own enumeration and ignores unrelated inherited enumerable fields',()=>fixture(async f=>{
 const details={genome:'hg38',chrom:'chr1',exonStarts:[0,20],exonEnds:[10,65],cdsStart:['0'],cdsEnd:['65']};
 f.setWireFeatures([{id:'SIMULATED-enumeration',name:'SIMULATED-enumeration',start:0,end:65,strand:'+',details}]);
 await act(async()=>{f.current.evidence.retry('a');await flush();});await f.settleEvidence();
 const track=f.current.evidence.tracks.find(track=>track.id==='a'),before=f.usage(),expected=createTranscriptCatalogReader(transcriptModel)([track]);
 const support=await ownedEvidence.readOwnedEvidencePreparationInput(track.features,f.fundingScope).acquire({});
 const scratch=estimateTranscriptEnumeration(support.enumerationBounds);support.release();
 const inherited='__SIMULATED_unrelated_enumeration__';let probes=0,sawCounter=false,result;
 Object.defineProperty(Object.prototype,inherited,{configurable:true,enumerable:true,get(){probes++;return 1;}});
 try{
  result=await prepareOwnedTranscriptCatalogue(track.features,{scope:f.fundingScope,isCurrent:f.current.scientificAccess.isCurrent,workQuantum:1,schedule:receipt=>{
   if(receipt.phase==='catalogue-property-count'){sawCounter=true;assert.ok(f.usage().transientBytes>=before.transientBytes+scratch.transientBytes);}
   return Promise.resolve();
  }});
  assert.deepEqual(result.models,expected);assert.equal(sawCounter,true);assert.equal(probes,0);
 }finally{delete Object.prototype[inherited];result?.release();assert.deepEqual(f.usage(),before);}
},{coldSupport:true}));

test('stage2 queued own enumeration performs no count and cancels its real scratch grant',()=>fixture(async f=>{
 const track=f.current.evidence.tracks.find(track=>track.id==='a'),before=f.usage(),ledger=f.fundingScope.ledger,caller=new AbortController();
 let blocker;const phases=[],controllerTransient=136192;
 const current=()=>{
  if(!blocker&&f.usage().transientBytes>=before.transientBytes+controllerTransient)blocker=f.queueEvidenceTransientAfterRelease(controllerTransient);
  return f.current.scientificAccess.isCurrent();
 };
 const pending=prepareOwnedTranscriptCatalogue(track.features,{scope:f.fundingScope,signal:caller.signal,isCurrent:current,workQuantum:1,schedule:receipt=>{phases.push(receipt.phase);return Promise.resolve();}});
 try{
  await flush();assert.ok(blocker);assert.ok(ledger.diagnostics().waiting>0);assert.deepEqual(phases,[]);
  caller.abort();await assert.rejects(pending,{name:'AbortError'});
 }finally{blocker?.release();blocker?.finish();}
 assert.deepEqual(f.usage(),before);
},{twoModels:true,coldSupport:true}));

for(const retirement of ['caller','source'])test('stage2 queued derived admission cancels on '+retirement+' without parsing or leaking',()=>fixture(async f=>{
 const track=f.current.evidence.tracks.find(track=>track.id==='a'),before=f.usage(),caller=new AbortController(),waitingBefore=f.fundingScope.ledger.diagnostics().waiting;
 let unblock,finished=false;const phases=[];
 const operation=prepareOwnedTranscriptCatalogue(track.features,{scope:f.fundingScope,isCurrent:f.current.scientificAccess.isCurrent,signal:caller.signal,workQuantum:1,schedule:async receipt=>{
  phases.push(receipt.phase);if(!unblock)unblock=await f.blockEvidenceRetained();
 }});
 const observed=operation.then(value=>{finished=true;return value;},error=>{finished=true;throw error;});observed.catch(()=>{});
 await flush();assert.ok(unblock);assert.equal(finished,false);assert.ok(f.fundingScope.ledger.diagnostics().waiting>waitingBefore,'actual derived ticket waits on the filled same actor ledger');assert.equal(phases.includes('catalogue-model'),false);
 if(retirement==='caller')caller.abort();else await act(async()=>{f.current.evidence.cancel('a');await flush();});
 await assert.rejects(observed,{name:'AbortError'});unblock();
 assert.equal(phases.includes('catalogue-model'),false);assert.equal(f.current.evidence.tracks.find(track=>track.id==='a').features.length,2);
 if(retirement==='caller')assert.deepEqual(f.usage(),before);
},{twoModels:true,coldSupport:true}));

test('stage2 captured source ABA before grant cannot publish using a later owner',()=>fixture(async f=>{
 const track=f.current.evidence.tracks.find(track=>track.id==='a');let unblock;const phases=[];
 const operation=prepareOwnedTranscriptCatalogue(track.features,{scope:f.fundingScope,isCurrent:f.current.scientificAccess.isCurrent,workQuantum:1,schedule:async receipt=>{phases.push(receipt.phase);if(!unblock)unblock=await f.blockEvidenceRetained();}});
 operation.catch(()=>{});await flush();assert.ok(unblock);
 f.append('overlay',{key:'a',enabled:false});f.append('overlay',{key:'a',enabled:true});unblock();
 await assert.rejects(operation,{name:'AbortError'});assert.equal(phases.includes('catalogue-model'),false);
},{twoModels:true,coldSupport:true}));

test('stage2 completed output retires immediately but retains physical funding until explicit release',()=>fixture(async f=>{
 const track=f.current.evidence.tracks.find(track=>track.id==='a'),before=f.usage();
 const result=await prepareOwnedTranscriptCatalogue(track.features,{scope:f.fundingScope,isCurrent:f.current.scientificAccess.isCurrent,schedule:()=>Promise.resolve()});
 const retained=f.usage();f.append('overlay',{key:'a',enabled:false});
 assert.equal(result.isCurrent(),false);assert.deepEqual(f.usage(),retained);
 result.release();assert.deepEqual(f.usage(),before);
},{twoModels:true,coldSupport:true}));

test('stage2 unknown manual and Proxy arrays cannot gain admission or trigger inspection',()=>fixture(async f=>{
 const features=f.current.evidence.tracks.find(track=>track.id==='a').features,before=f.usage();let probes=0;
 const proxy=new Proxy(features,{get(){probes++;throw Error('unowned proxy probe');},getPrototypeOf(){probes++;throw Error('unowned proxy probe');}});
 for(const input of [[...features],proxy])await assert.rejects(prepareOwnedTranscriptCatalogue(input,{scope:f.fundingScope,isCurrent:f.current.scientificAccess.isCurrent}),{name:'ResourceLimitError'});
 assert.equal(probes,0);assert.deepEqual(f.usage(),before);
},{coldSupport:true}));

test('stage2 actual4000 genePred records co-admit and preserve the complete legacy catalogue',t=>fixture(async f=>{
 const rows=Array.from({length:4000},(_,index)=>({id:'SIMULATED-'+index,name:'SIMULATED-'+index,start:0,end:65,strand:'+',details:{genome:'hg38',chrom:'chr1',exonStarts:[0,20,40],exonEnds:[10,30,65],cdsStart:0,cdsEnd:65}}));
 f.setWireFeatures(rows);await act(async()=>{f.current.evidence.retry('a');await flush();});await f.settleEvidence();
 const track=f.current.evidence.tracks.find(track=>track.id==='a');assert.equal(track.features.length,4000);
 const before=f.usage(),phases=[],began=performance.now();
 const result=await prepareOwnedTranscriptCatalogue(track.features,{scope:f.fundingScope,isCurrent:f.current.scientificAccess.isCurrent,workQuantum:128,schedule:receipt=>{phases.push(receipt.phase);return Promise.resolve();}});
 t.diagnostic('Controlled4000 endpoint only '+(performance.now()-began).toFixed(3)+'ms; '+phases.length+' yielded slices; no timing acceptance threshold.');
 assert.equal(result.models.length,4000);assert.ok(phases.includes('catalogue-property-copy'));assert.ok(phases.includes('catalogue-exon-build'));
 assert.deepEqual(result.models,createTranscriptCatalogReader(transcriptModel)([track]));result.release();assert.deepEqual(f.usage(),before);
},{coldSupport:true}));

test('stage2 scheduler failures after admission refund original support and every derived ticket',()=>fixture(async f=>{
 const track=f.current.evidence.tracks.find(track=>track.id==='a'),before=f.usage();
 for(const phase of ['catalogue-row-count','catalogue-model'])await assert.rejects(prepareOwnedTranscriptCatalogue(track.features,{scope:f.fundingScope,isCurrent:f.current.scientificAccess.isCurrent,workQuantum:1,schedule:receipt=>{
  if(receipt.phase===phase)throw Error('SIMULATED controlled scheduler failure');return Promise.resolve();
 }}),/SIMULATED controlled scheduler failure/);
 assert.deepEqual(f.usage(),before);assert.equal(track.features.length,2);
},{twoModels:true,coldSupport:true}));

test('stage2 repeated generations retain no historical model owner or ordinary quota',()=>fixture(async f=>{
 const track=f.current.evidence.tracks.find(track=>track.id==='a'),before=f.usage();
 for(let generation=0;generation<8;generation++){
  const result=await prepareOwnedTranscriptCatalogue(track.features,{scope:f.fundingScope,isCurrent:f.current.scientificAccess.isCurrent,schedule:()=>Promise.resolve()});
  assert.equal(result.models.length,2);result.release();assert.deepEqual(f.usage(),before);
 }
},{twoModels:true,coldSupport:true}));

test('stage2 missing or refused captured scientific scope cannot allocate a catalogue',()=>fixture(async f=>{
 const features=f.current.evidence.tracks.find(track=>track.id==='a').features,before=f.usage();
 await assert.rejects(prepareOwnedTranscriptCatalogue(features,{scope:f.fundingScope}),TypeError);
 await assert.rejects(prepareOwnedTranscriptCatalogue(features,{scope:f.fundingScope,isCurrent:()=>false}),{name:'AbortError'});
 assert.deepEqual(f.usage(),before);
},{coldSupport:true}));

test('stage2 exposed lifetime signal observes real retirement rather than synthetic abort events',()=>fixture(async f=>{
 const features=f.current.evidence.tracks.find(track=>track.id==='a').features,descriptor=ownedEvidence.readOwnedEvidencePreparationInput(features,f.fundingScope),held=await descriptor.acquire({}),unblock=await f.blockEvidenceRetained();
 let settled=false;const waiting=descriptor.acquire({});waiting.then(()=>{settled=true;},()=>{settled=true;});
 try{
  assert.ok(held.retirementSignal instanceof AbortSignal);assert.equal(held.retirementSignal.aborted,false);
  held.retirementSignal.dispatchEvent(new Event('abort'));await flush();
  assert.equal(settled,false);assert.equal(held.isCurrent(),true);
  await act(async()=>{f.current.evidence.cancel('a');await flush();});
  await assert.rejects(waiting,{name:'AbortError'});assert.equal(held.retirementSignal.aborted,true);
 }finally{unblock();held.release();}
},{coldSupport:true}));

test('default-off original E publication grants no preparation registration',()=>fixture(async f=>{
  assert.equal(ownedEvidence.readOwnedEvidencePreparationInput(f.current.evidence.tracks.find(track=>track.id==='a').features,f.fundingScope),null);
}));

test('preparation descriptors retire on identical ROOT republish without following the new owner',()=>fixture(async f=>{
  const features=f.current.evidence.tracks.find(track=>track.id==='a').features;
  const old=ownedEvidence.readOwnedEvidencePreparationInput(features,f.fundingScope),support=await old.acquire({});
  assert.equal(support.isCurrent(),true);
  await act(async()=>{f.current.evidence.retry('a');await flush();});await f.settleEvidence();
  assert.equal(f.current.evidence.tracks.find(track=>track.id==='a').features,features);
  assert.equal(support.isCurrent(),false);
  await assert.rejects(old.acquire({}),{name:'AbortError'});
  const next=ownedEvidence.readOwnedEvidencePreparationInput(features,f.fundingScope);
  assert.ok(next);assert.notEqual(next,old);
  const fresh=await next.acquire({});assert.equal(fresh.isCurrent(),true);
  fresh.release();support.release();
},{coldSupport:true}));

test('preparation waiting admission aborts without leaking its wrapper or borrowing quota',()=>fixture(async f=>{
  const descriptor=ownedEvidence.readOwnedEvidencePreparationInput(f.current.evidence.tracks.find(track=>track.id==='a').features,f.fundingScope);
  const unblock=await f.blockEvidenceRetained(),before=f.usage(),controller=new AbortController();
  try{
    let settled=false;
    const pending=descriptor.acquire({signal:controller.signal}).finally(()=>{settled=true;});
    await flush();assert.equal(settled,false);
    controller.abort();await assert.rejects(pending,{name:'AbortError'});
    assert.deepEqual(f.usage(),before);
  }finally{unblock();}
},{coldSupport:true}));

test('preparation acquired support retires on actual unmount and releases all physical funding',()=>fixture(async f=>{
  const descriptor=ownedEvidence.readOwnedEvidencePreparationInput(f.current.evidence.tracks.find(track=>track.id==='a').features,f.fundingScope),handle=await descriptor.acquire({});
  await f.unmount();
  assert.equal(handle.isCurrent(),false);
  await assert.rejects(descriptor.acquire({}),{name:'AbortError'});
  handle.release();
  assert.deepEqual(f.usage(),zero);
},{coldSupport:true}));

test('actual strict wire owned support exposes source-bound primitive enumeration bounds',()=>fixture(async f=>{
  const features=f.current.evidence.tracks.find(track=>track.id==='a').features;
  const descriptor=ownedEvidence.readOwnedEvidencePreparationInput(features,f.fundingScope),support=await descriptor.acquire({});
  try{
    const bounds=support.enumerationBounds;
    assert.ok(bounds,'exact decoder construction certificate required');
    assert.ok(Object.isFrozen(bounds));
    assert.deepEqual(Object.keys(bounds),['maxOwnStringKeys','maxOwnKeyUnits','maxOwnSymbols']);
    assert.equal(bounds.maxOwnSymbols,0);
    for(const feature of features)for(const object of [feature,feature.details]){
      const keys=Object.keys(object);
      assert.ok(Number.isSafeInteger(bounds.maxOwnStringKeys)&&bounds.maxOwnStringKeys>=keys.length);
      assert.ok(Number.isSafeInteger(bounds.maxOwnKeyUnits)&&bounds.maxOwnKeyUnits>=keys.reduce((sum,key)=>sum+key.length,0));
    }
    assert.equal(ownedEvidence.readOwnedEvidencePreparationInput(Object.freeze([...features]),f.fundingScope),null);
  }finally{support.release();}
},{coldSupport:true}));

test('preparation actor retirement while admission waits refuses captured support',()=>fixture(async f=>{
  const descriptor=ownedEvidence.readOwnedEvidencePreparationInput(f.current.evidence.tracks.find(track=>track.id==='a').features,f.fundingScope),unblock=await f.blockEvidenceRetained();
  let settled=false;const pending=descriptor.acquire({}).finally(()=>{settled=true;});
  await flush();assert.equal(settled,false);
  f.retireActor();unblock();
  await assert.rejects(pending,{name:'AbortError'});
},{coldSupport:true}));

test('preparation support repeated ROOT acquisition stays bounded and aborted admission releases its wrapper',()=>fixture(async f=>{
  const usages=[];
  for(let index=0;index<10;index++){
    const features=f.current.evidence.tracks.find(track=>track.id==='a').features,descriptor=ownedEvidence.readOwnedEvidencePreparationInput(features,f.fundingScope);
    const controller=new AbortController();controller.abort();
    await assert.rejects(descriptor.acquire({signal:controller.signal}),{name:'AbortError'});
    const handle=await descriptor.acquire({});handle.release();
    await act(async()=>{f.current.evidence.retry('a');await flush();});await f.settleEvidence();
    usages.push(f.usage());
  }
  assert.deepEqual(usages.at(-1),usages[2]);
  const descriptor=ownedEvidence.readOwnedEvidencePreparationInput(f.current.evidence.tracks.find(track=>track.id==='a').features,f.fundingScope);
  f.retireActor();
  await assert.rejects(descriptor.acquire({}),{name:'AbortError'});
},{coldSupport:true}));

for(const reason of ['hide','remove-readd','version','locus-ABA'])test('captured preparation source refuses '+reason+' before React commit',()=>fixture(async f=>{
  const features=f.current.evidence.tracks.find(track=>track.id==='a').features,descriptor=ownedEvidence.readOwnedEvidencePreparationInput(features,f.fundingScope),support=await descriptor.acquire({});
  if(reason==='hide')f.append('overlay',{key:'a',enabled:false});
  else if(reason==='remove-readd'){f.append('removeTrack',{id:'a'});f.append('track',f.a);}
  else if(reason==='version')f.append('track',{...f.a,sourceVersion:'new-pin'});
  else{f.append('browse',{genome:'hg38',chrom:'chr2',start:20,end:40});f.append('browse',{genome:'hg38',chrom:'chr1',start:20,end:40});}
  assert.equal(support.isCurrent(),false);
  await assert.rejects(descriptor.acquire({}),{name:'AbortError'});
  support.release();await f.render();
},{coldSupport:true}));



test('real evidence hook keeps full raw gene source across tiny same-tile view retirement',()=>fixture(async f=>{
 const current=f.current.evidence,viewport=current.tracks.find(track=>track.id==='a'),source=current.sourceTracks?.find(track=>track.id==='a')??viewport;
 const original=ownedEvidence.readOwnedEvidencePreparationInput(source.features,f.fundingScope),viewDescriptor=ownedEvidence.readOwnedEvidencePreparationInput(viewport.features,f.fundingScope);
 assert.ok(original);assert.ok(viewDescriptor);const loan=await original.acquire({}),requests=f.evidenceRequests.length;
 try{
  await f.setView({center:30.5,span:9});
  assert.equal(ownedEvidence.readOwnedEvidencePreparationInput(viewport.features,f.fundingScope),null,'actual old viewport descriptor must retire');
  assert.equal(loan.isCurrent(),true,'full raw source must not inherit viewport cancellation');
  await f.settleEvidence();const next=f.current.evidence.sourceTracks?.find(track=>track.id==='a');assert.ok(next);
  assert.equal(ownedEvidence.readOwnedEvidencePreparationInput(next.features,f.fundingScope),original,'original paid raw source descriptor is reused across scalar pan '+JSON.stringify({beforeStatus:source.status,afterStatus:next.status,oldCurrent:loan.isCurrent(),before:source.features.length,after:next.features.length,requestsBefore:requests,requestsAfter:f.evidenceRequests.length}));
  assert.equal(f.evidenceRequests.length,requests,'same raw tile needs no new transport');
  assert.notEqual(next.features,viewport.features,'full source and clipped viewport have separate publication boundaries');
  f.retireActor();await f.render();assert.equal(loan.isCurrent(),false,'actual actor retirement still revokes source');
 }finally{loan.release();}
},{twoModels:true,coldSupport:true,completeEvidence:true}));


test('actual raw source version replacement retires permission while captured old backing waits for its ACK',()=>fixture(async f=>{
 const track=f.current.evidence.sourceTracks.find(track=>track.id==='a'),descriptor=ownedEvidence.readOwnedEvidencePreparationInput(track.features,f.fundingScope),loan=await descriptor.acquire({});
 try{
  f.setWireVersion('v2');await act(async()=>{f.current.evidence.retry('a');await flush();});await f.settleEvidence();
  const replacement=f.current.evidence.sourceTracks.find(track=>track.id==='a');assert.ok(replacement);assert.equal(replacement.sourceVersion,'v2');
  assert.notEqual(ownedEvidence.readOwnedEvidencePreparationInput(replacement.features,f.fundingScope),descriptor);assert.equal(loan.isCurrent(),false);
  const paid=f.usage().retainedBytes;assert.ok(paid>0);loan.release();assert.ok(f.usage().retainedBytes<paid,'actual old source and borrower wrapper refund only after release');
  assert.equal(loan.isCurrent(),false,'later source availability cannot revive old source permission');
 }finally{loan.release();}
},{twoModels:true,coldSupport:true,completeEvidence:true}));

test('actual source removal and reenable never revive an old raw gene descriptor',()=>fixture(async f=>{
 const track=f.current.evidence.sourceTracks.find(track=>track.id==='a'),descriptor=ownedEvidence.readOwnedEvidencePreparationInput(track.features,f.fundingScope),loan=await descriptor.acquire({});
 try{
  f.append('overlay',{key:'a',enabled:false});await f.render();await f.settleEvidence();assert.equal(loan.isCurrent(),false);assert.equal(f.current.evidence.sourceTracks.some(track=>track.id==='a'),false);
  const paid=f.usage().retainedBytes;loan.release();assert.ok(f.usage().retainedBytes<paid,'captured removed-source backing stays charged to its own ACK');
  f.append('overlay',{key:'a',enabled:true});await f.render();await f.settleEvidence();
  const replacement=f.current.evidence.sourceTracks.find(track=>track.id==='a');assert.ok(replacement);assert.notEqual(ownedEvidence.readOwnedEvidencePreparationInput(replacement.features,f.fundingScope),descriptor);assert.equal(loan.isCurrent(),false);
 }finally{loan.release();}
},{twoModels:true,coldSupport:true,completeEvidence:true}));


test('waiting optional full-source grant cannot block the original committed viewport',async()=>{
 let blocker,blocked=false,armed=false,smallTransient=0,observedVector=null,oldLoan;
 const observeEvidenceRequest=(input,ledger,governor,policy)=>{
  const r=input.reservation;
  if(r.readers===0&&r.retainedBytes<500000)smallTransient=Math.max(smallTransient,r.transientBytes);
  if(armed&&!blocked&&r.readers===0&&r.retainedBytes>=500000&&r.rowSlots>8000){
   blocked=true;observedVector=r;const local=ledger.diagnostics(),aggregate=governor.diagnostics();
   const headroom=2*smallTransient;assert.ok(headroom>0&&headroom<r.transientBytes,'observed original viewport/control work fits below full source requirement');
   const remaining=Math.min(local.capacity.transientBytes-policy.evidence.foregroundReserve.transientBytes-policy.evidence.structureReserve.transientBytes-local.used.transientBytes,policy.aggregate.capacity.transientBytes-policy.aggregate.foregroundReserve.transientBytes-policy.aggregate.structureReserve.transientBytes-aggregate.used.transientBytes)-headroom;
   blocker=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...zero,transientBytes:remaining}});
  }
  return ledger.request(input);
 };
 try{await fixture(async f=>{
  try{const source=f.current.evidence.sourceTracks.find(track=>track.id==='a');oldLoan=await ownedEvidence.readOwnedEvidencePreparationInput(source.features,f.fundingScope).acquire({});armed=true;await f.setSourceExtent(1000001);await f.settleEvidence();
  assert.equal(blocked,true,'actual separately priced full-source request was observed');
  assert.ok(f.fundingScope.ledger.diagnostics().waiting>0,'genuine original capacity pressure holds optional source admission '+JSON.stringify({observedVector,smallTransient,blocker:blocker.snapshot(),usage:f.usage()}));
  const viewport=f.current.evidence.tracks.find(track=>track.id==='a');assert.ok(viewport.features.length>0,'original viewport publication completed first');
  assert.equal(f.current.scientificAccess.isCurrent(),true,'original scientific source permission remains independent/current');
  for(const track of f.current.evidence.sourceTracks)assert.ok(ownedEvidence.readOwnedEvidencePreparationInput(track.features,f.fundingScope),'only independently admitted source descriptors may remain');
  await f.setView({center:30.5,span:9});await f.settleEvidence();assert.ok(f.current.evidence.tracks.find(track=>track.id==='a').features.length>0,'new small viewport must pass a canceled old optional source head');
  await f.unmount();
  }finally{oldLoan?.release();oldLoan=null;if(blocker){blocker.release();blocker.finish();blocker=null;}await f.settleEvidence();}
 },{coldSupport:true,completeEvidence:true,observeEvidenceRequest});}
 finally{if(blocker){blocker.release();blocker.finish();}}
});


test('canceling separately admitted source-control demand never retracts the committed viewport',async()=>{
 let canceled=0;
 const observeEvidenceRequest=(input,ledger)=>{
  const ticket=ledger.request(input),r=input.reservation,A=(r.rowSlots-32)/32;
  if(Number.isInteger(A)&&A>=13&&A<=20&&r.transientBytes===2*r.retainedBytes-1024){canceled++;ticket.release();}
  return ticket;
 };
 await fixture(async f=>{
  assert.ok(canceled>0);const track=f.current.evidence.tracks.find(track=>track.id==='a');assert.ok(track.features.length>0);
  assert.equal(f.current.scientificAccess.isCurrent(),true);assert.equal(f.current.evidence.sourceTracks.length,0,'canceled control cannot create source metadata or a descriptor');
 },{coldSupport:true,completeEvidence:true,observeEvidenceRequest});
});


test('definite raw version change revokes prior source before refused optional replacement, same-version progress does not',async()=>{
 let armed=false,canceled=0;
 const observeEvidenceRequest=(input,ledger)=>{const ticket=ledger.request(input),r=input.reservation,A=(r.rowSlots-32)/32;if(armed&&Number.isInteger(A)&&A>=13&&A<=20&&r.transientBytes===2*r.retainedBytes-1024){canceled++;ticket.release();}return ticket;};
 await fixture(async f=>{
  const original=f.current.evidence.sourceTracks.find(track=>track.id==='a'),descriptor=ownedEvidence.readOwnedEvidencePreparationInput(original.features,f.fundingScope),loan=await descriptor.acquire({});
  try{
   armed=true;f.setWireFetchedAt('2026-10-23T00:00:00Z');await act(async()=>{f.current.evidence.retry('a');await flush();});await f.settleEvidence();
   assert.ok(canceled>0);assert.equal(loan.isCurrent(),true,'same known version progress keeps the exact old admitted snapshot while optional control is canceled');
   f.setWireVersion('v2');await act(async()=>{f.current.evidence.retry('a');await flush();});await f.settleEvidence();
   assert.equal(loan.isCurrent(),false,'known different version revokes at original raw publication before optional source admission');
   assert.equal(f.current.evidence.sourceTracks.some(track=>track.id==='a'),false,'no replacement descriptor can be fabricated under canceled control');
   const paid=f.usage().retainedBytes;loan.release();assert.ok(f.usage().retainedBytes<paid,'retired raw source backing remains paid until actual borrower ACK');
  }finally{loan.release();}
 },{coldSupport:true,completeEvidence:true,observeEvidenceRequest});
});


for(const [ending,projectionChain] of [['unknown-enrichment',true],['include-working-change',true],['view-unversioned',true],['empty',false],['disabled',false],['empty',true],['dom-context',false],['dom-v2',false],['dom-unknown',false],['dom-removal',false]])test('same-version real raw enrichment retains existing App and Molecule structure while source replacement is queued then '+ending+(projectionChain?' through actual App projection':''),async()=>{
 const {Mounted}=await actualReferenceMolecularCaller();let streamed=null;let shown={center:30,span:10,geneView:false};let armed=false,blocker,smallTransient=0;const blockers=[];
 const preparationErrors=[];globalThis.__sameVersionPreparationError=(phase,error)=>preparationErrors.push({phase,name:error?.name,message:String(error?.message??error).slice(0,240),stack:String(error?.stack??'').split('\n').slice(0,3).map(line=>line.slice(0,260))});
 const observeHook=async file=>{const url=new URL('../src/'+file,import.meta.url);let text=await readFile(url,'utf8');text=text.replace("if(current())setSourceResult({source,status:'unavailable',admitted,error});","if(current()){globalThis.__sameVersionPreparationError?.('source',error);setSourceResult({source,status:'unavailable',admitted,error});}").replace("if(current())setViewResult({view,status:'unavailable',error});","if(current()){globalThis.__sameVersionPreparationError?.('view',error);setViewResult({view,status:'unavailable',error});}").replace("if(current())setResult({intent,error});","if(current()){globalThis.__sameVersionPreparationError?.('presentation',error);setResult({intent,error});}");text=text.replace(/from '([^']+)'/g,(_,path)=>'from '+JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href));return import('data:text/javascript;base64,'+Buffer.from(text).toString('base64'));};
 const observedCanonical=(await observeHook('use-owned-workspace-canonical.js')).useOwnedWorkspaceCanonical,observedPresentation=(await observeHook('use-owned-transcript-presentation.js')).useOwnedTranscriptPresentation;
 const observeEvidenceRequest=(input,ledger,governor,policy)=>{
  const r=input.reservation;if(r.readers===0&&r.retainedBytes<500000)smallTransient=Math.max(smallTransient,r.transientBytes);
  if(armed&&r.readers===0&&r.retainedBytes>=500000&&r.rowSlots>8000){
   const local=ledger.diagnostics(),aggregate=governor.diagnostics(),headroom=2*smallTransient;assert.ok(headroom<r.transientBytes);
   const remaining=Math.min(local.capacity.transientBytes-policy.evidence.foregroundReserve.transientBytes-policy.evidence.structureReserve.transientBytes-local.used.transientBytes,policy.aggregate.capacity.transientBytes-policy.aggregate.foregroundReserve.transientBytes-policy.aggregate.structureReserve.transientBytes-aggregate.used.transientBytes)-headroom;
   if(remaining>0){assert.ok(blockers.length<32,'bounded original grant observations');blocker=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...zero,transientBytes:remaining}});blockers.push(blocker);}
  }
  return ledger.request(input);
 };
 await fixture(async f=>{
  let loan,domLoan;
  const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),workRef={current:{id:'arrival-native'}},owner=createWorkspacePublicationOwner({actorId:'actor',sessionToken:{},authRef:{current:{phase:'verified',userId:'actor'}},statusRef:{current:{userId:'actor'}},workRef,loadRef:{current:0},governor,policy:policy.evidence,priority:'foreground',schedule:()=>Promise.resolve()}),scope=workspacePublicationScope(owner),previousFetch=globalThis.fetch;
  let cap,appRoot,native,actual,originalGeneKey=null;const observations=[];
  try{
   const nativeState=ending==='include-working-change'?{...f.current.canonicalState,tracks:[...f.current.canonicalState.tracks,{id:'working-visual-negative',kind:'genes',source:'SIMULATED native working',features:[{id:'working-gene',name:'SIMULATED working gene',start:25,end:28,details:{name:'working-gene',genome:'hg38',chrom:'chr1',strand:'+',txStart:25,txEnd:28,exonStarts:[25],exonEnds:[28],cdsStart:25,cdsEnd:28}}]}]}:f.current.canonicalState;const raw={id:'arrival-native',owner:'actor',members:[{id:'actor'}],revision:0,initial:nativeState,state:nativeState,events:[]},text=JSON.stringify(raw);
   cap=await owner.beginRead({workspaceId:raw.id,isCurrent:()=>true});globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});
   native=await api('/workspaces/'+raw.id,undefined,{workspacePublication:cap});const accepted=owner.prepareAccept(native);workRef.current=native;assert.equal(accepted.commit(),true);owner.finishRead(cap);cap=null;globalThis.fetch=previousFetch;
   const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),a=app.indexOf('  const sourceData=useMemo('),b=app.indexOf('  const transcriptSource =',a),c=app.indexOf('  const fundedOverviewSource='),d=app.indexOf('  const transcriptPresentation=',c),ep=app.indexOf('  const evidenceProjection=useMemo('),ee=app.indexOf('  const [readAutomaticProjection]',ep),ap=app.indexOf('  const automaticData=useMemo('),ae=app.indexOf('  const browsingOutsideProject',ap),tp=app.indexOf('  const trackData=useMemo('),te=app.indexOf('\n',tp),body=app.slice(a,b)+(projectionChain?app.slice(ep,ee)+app.slice(ap,ae)+app.slice(tp,te):'')+app.slice(c,d)+';return {canonicalTranscripts,transcriptPreparation,fundedTranscriptOrigin,trackData};',readAutomaticProjection=createAutomaticProjectionReader(),publicationOwner={readSupport(work){return readOwnedWorkspacePublication(work,scope)?{scope}:null;}},authority={isCurrent:f.current.scientificAccess.isCurrent};
   function App({snapshot}){
    const state=useMemo(()=>browsingState(native.state),[]),evidence=snapshot.evidence,bindings={useMemo,useOwnedWorkspaceCanonical:observedCanonical,useOwnedTranscriptPresentation:observedPresentation,historyIndex:null,draftPending:false,state,stream:streamed,evidence,referenceCatalog:{status:'ready'},work:native,publicationOwner,sceneLevel:'sequence',matchingOverview:null,overviewPublicationScope:f.fundingScope,wideTrackView:false,referenceAuthority:authority,referenceIntent:authority,automaticResult:null,sceneState:{analyses:native.state.analyses},readAutomaticProjection,selectedPrimerTracks,primerPairSelection:null,automaticPublisher:null,projectOverviewTracks,transcriptContextModels};
    if(!projectionChain){const sourceData={...state,tracks:[...state.tracks,...evidence.contextTracks]};bindings.trackData=projectEvidenceData({sourceData,state,historyIndex:null,draftPending:false,workspaceId:native.id,analyses:[],evidenceTracks:evidence.tracks,hasEvidenceIntent:evidence.hasIntent},null);}
    actual=new Function(...Object.keys(bindings),'shownView','selected',body)(...Object.values(bindings),shown,null);
    useCanonicalTranscriptSpanScene(actual.transcriptPreparation);
    useLayoutEffect(()=>{let markers=0,originalMarkers=0;const visit=node=>{if(!node||typeof node!=='object')return;if(node.props?.gene&&Number.isFinite(node.props.min)&&Number.isFinite(node.props.max)&&(!node.props.visualGate||node.props.visualGate.isCurrent())){const sourceSpan=canonicalSpanGeometry(actual.transcriptPreparation?.spanCapsule,node.props.gene);if(sourceSpan?.visualGate)assert.equal(node.props.visualGate,sourceSpan.visualGate,'actual ordinary Molecule chooses the exact private per-model visual witness, not aggregate source visibility');markers++;if(originalGeneKey!==null&&transcriptSourceIdentity(node.props.gene)===originalGeneKey)originalMarkers++;}for(const child of [node.children??node.props?.children].flat(Infinity))visit(child);};visit(globalThis.__referenceMolecularTree);observations.push({markers,originalMarkers,current:actual.canonicalTranscripts.isCurrent(),status:actual.transcriptPreparation?.status});});
    return React.createElement(Mounted,{state,view:{...state.view,...shown,reducedMotion:true},data:actual.trackData,peers:[],onSelect(){},onHover(){},onRange(){},transcriptModels:actual.canonicalTranscripts.models,transcriptPreparation:actual.transcriptPreparation});
   }
   appRoot=createRoot({width:20,height:20});await appRoot.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
   await act(async()=>{f.observeEvidence(snapshot=>appRoot.render(React.createElement(App,{snapshot})));await flush();});
   await f.settleEvidence();await act(async()=>{await flush();await new Promise(setImmediate);await flush();});assert.equal(actual.transcriptPreparation.status,'ready');assert.equal(actual.transcriptPreparation.isCurrent(),true);assert.ok(observations.at(-1).markers>0);const baselineSource=f.current.evidence.sourceTracks.find(track=>track.id==='a');loan=await ownedEvidence.readOwnedEvidencePreparationInput(baselineSource.features,f.fundingScope).acquire({});assert.equal(loan.isCurrent(),true);const originalRemote=actual.transcriptPreparation.displayed.find(model=>model.transcriptSource?.track==='a')??actual.transcriptPreparation.displayed[0];originalGeneKey=transcriptSourceIdentity(originalRemote);const originalVisualGate=canonicalSpanGeometry(actual.transcriptPreparation.spanCapsule,originalRemote).visualGate;domLoan=originalVisualGate.captureDOM();assert.ok(domLoan);assert.equal(originalVisualGate.captureDOM(),null,'one prepaid independent DOM caption slot per exact model');const clearedDOM=domLoan;clearedDOM.release();domLoan=originalVisualGate.captureDOM();assert.ok(domLoan);clearedDOM.release();assert.equal(originalVisualGate.captureDOM(),null,'stale prior DOM cleanup cannot clear the successor named slot');observations.length=0;armed=!projectionChain;
   if(ending==='include-working-change'){
    const working=actual.transcriptPreparation.displayed.find(model=>model.transcriptSource?.track==='working-visual-negative');assert.ok(working);const workingDOM=canonicalSpanGeometry(actual.transcriptPreparation.spanCapsule,working).visualGate.captureDOM();assert.ok(workingDOM);streamed={...native.state};await act(async()=>{appRoot.render(React.createElement(App,{snapshot:f.current}));await flush();});await f.settleEvidence();assert.equal(workingDOM.isCurrent(),false,'removed native working inclusion still retires its original model');workingDOM.release();assert.equal(domLoan.isCurrent(),true,'exact remote model caption must not retire when unrelated native working transcript inclusion changes');assert.ok(observations.every(row=>row.originalMarkers>0),'remote source geometry stays observed during working-domain exclusion');return;
   }
   if(ending==='view-unversioned'){
    for(const span of [9,10,9.5,10]){shown={...shown,span};await f.setView({span});await act(async()=>{await flush();});await f.settleEvidence();}
    assert.ok(observations.length>0);assert.ok(observations.every(row=>row.originalMarkers>0),'actual original source gene must survive each original App waiting plan and parts preparation');assert.equal(domLoan.isCurrent(),true,'original caption lease must remain through same-source viewport changes');return;
   }
   const added={id:'same-version-added-gene',name:'SIMULATED additional gene',start:31,end:33,strand:'+',details:{name:'added-transcript',genome:'hg38',chrom:'chr1',txStart:31,txEnd:33,exonStarts:[31],exonEnds:[33],cdsStart:31,cdsEnd:33}};
   f.setWireFeatures([...f.a.features,added]);await act(async()=>{f.current.evidence.retry(projectionChain?undefined:'a');await flush();});await f.settleEvidence();
   if(!projectionChain){assert.ok(blocker);assert.ok(f.fundingScope.ledger.diagnostics().waiting>0,'genuine original capacity holds new full source while viewport has received same-version records');}
   assert.equal(f.current.evidence.tracks.find(track=>track.id==='a').features.some(row=>row.id===added.id),true,'additional source row arrived through original decoder/publication');
   const heldCurrent=loan.isCurrent(),heldSourceCurrent=ownedEvidence.readOwnedEvidencePreparationInput(baselineSource.features,f.fundingScope)!==null,heldObservations=observations.slice();
   armed=false;for(const held of blockers.splice(0)){held.release();held.finish();}blocker=null;await f.settleEvidence();
   await act(async()=>{await flush();await new Promise(setImmediate);await flush();});
   assert.equal(actual.transcriptPreparation.status,'ready','real replacement catalogue and parts finish after the capacity blocker releases '+JSON.stringify(preparationErrors));
   assert.ok(actual.canonicalTranscripts.sourceModels.some(model=>model.name===added.name),'newly arrived original gene reaches actual canonical source');
   assert.equal(loan.isCurrent(),false,'old scientific descriptor retires at the accepted replacement, without becoming visual authority');
   assert.equal(heldCurrent,heldSourceCurrent,'scientific loan follows actual original descriptor retirement, independently of remaining visual handover work');
   assert.ok(heldObservations.length>0&&heldObservations.every(row=>row.originalMarkers>0),'actual App to Molecule keeps the original source-backed gene while replacement admission waits');
   assert.ok((projectionChain||observations.length>heldObservations.length)&&observations.every(row=>row.originalMarkers>0),'original source visual survives candidate publication, catalogue/parts preparation and actual Canvas ACK');
   assert.equal(domLoan.isCurrent(),true,'captured DOM visual remains current after actual Canvas replacement ACK while its own Html commit is held');const domPaid=governor.diagnostics().used.retainedBytes;domLoan.release();domLoan=null;assert.ok(governor.diagnostics().used.retainedBytes<domPaid,'only actual independent DOM clear/release refunds the old observed source/model/span backing');
   if(ending==='dom-context'){
    const displayed=actual.transcriptPreparation.displayed;assert.ok(displayed.length>=2);const gateA=canonicalSpanGeometry(actual.transcriptPreparation.spanCapsule,displayed[0]).visualGate,gateB=canonicalSpanGeometry(actual.transcriptPreparation.spanCapsule,displayed[1]).visualGate,a=gateA.captureDOM(),b=gateB.captureDOM();assert.ok(a&&b);let hiddenA=0;const unbind=a.subscribe(()=>hiddenA++);
    try{let index=0;setCanonicalSpanVisualContext(actual.transcriptPreparation.spanPresenter,{allows(){return index++!==0;}});assert.equal(a.isCurrent(),false);assert.equal(b.isCurrent(),true,'one removed model must not hide independent surviving model');assert.ok(hiddenA>0,'model-local context removal notifies the actual DOM gate');setCanonicalSpanVisualContext(actual.transcriptPreparation.spanPresenter,actual.canonicalTranscripts.visualContext);assert.equal(a.isCurrent(),false,'hide/readd same-v1 cannot revive a captured old model epoch');a.release();assert.equal(gateA.captureDOM(),null,'released removed-model slot cannot mint a new loan after context ABA');assert.equal(b.isCurrent(),true);assert.equal(gateB.captureDOM(),null,'surviving model retains its own independent named DOM slot');f.retireActor();await f.render();assert.equal(b.isCurrent(),false);await act(async()=>appRoot.unmount());appRoot=null;owner.retire();governor.dispose();assert.ok(governor.diagnostics().used.retainedBytes>0,'revoked DOM aliases remain physically charged through independent UI teardown');a.release();b.release();assert.deepEqual(governor.diagnostics().used,zero,'actual final DOM ACK clears physical parents after actor/source retirement');}finally{unbind();a.release();b.release();}
   }else if(ending.startsWith('dom-')){
    const model=actual.transcriptPreparation.displayed[0],gate=canonicalSpanGeometry(actual.transcriptPreparation.spanCapsule,model).visualGate,dom=gate.captureDOM(),scientific=actual.transcriptPreparation;assert.ok(dom);let hidden=0;const unbind=dom.subscribe(()=>hidden++);
    try{if(ending==='dom-removal')await act(async()=>{f.current.evidence.cancel('a');await flush();});else{f.setWireVersion(ending==='dom-v2'?'v2':null);await act(async()=>{f.current.evidence.retry('a');await flush();});}await f.settleEvidence();assert.equal(dom.isCurrent(),false);assert.ok(hidden>0,'source retirement synchronously notifies the independent DOM visual consumer');assert.equal(scientific.currentModel(model),null,'the visual borrow cannot restore old scientific inspection');await act(async()=>appRoot.unmount());appRoot=null;owner.retire();governor.dispose();assert.ok(governor.diagnostics().used.retainedBytes>0,'source retirement alone cannot refund an actual DOM-held caption');dom.release();assert.deepEqual(governor.diagnostics().used,zero);}finally{unbind();dom.release();}
   }else if(ending==='empty'){
   f.setWireFeatures([]);await act(async()=>{f.current.evidence.retry(projectionChain?undefined:'a');await flush();});await f.settleEvidence();await act(async()=>{await flush();await new Promise(setImmediate);await flush();});
   assert.equal(actual.transcriptPreparation.status,'ready','completed empty source is a genuine ready publication');assert.equal(actual.canonicalTranscripts.sourceModels.length,0);assert.equal(observations.at(-1).originalMarkers,0,'completed absence replaces old observed model and acknowledges its visual loan');
   }else{
    await act(async()=>{f.current.evidence.cancel('a');await flush();});await f.settleEvidence();await act(async()=>{await flush();await new Promise(setImmediate);await flush();});
    assert.equal(actual.transcriptPreparation.spanCapsule,undefined,'revoked original source cannot remain visible while no replacement is ready');assert.equal(observations.at(-1).originalMarkers,0);
    owner.retire();governor.dispose();assert.deepEqual(governor.diagnostics().used,zero,'after actual Canvas empty ACK a mounted unavailable presenter must not retain its obsolete publisher root');
   }
  }finally{
   armed=false;f.observeEvidence(null);if(appRoot)await act(async()=>appRoot.unmount());domLoan?.release();loan?.release();for(const held of blockers.splice(0)){held.release();held.finish();}blocker=null;await f.settleEvidence();await f.unmount();await act(async()=>{await flush();await new Promise(setImmediate);});if(cap)owner.finishRead(cap);owner.retire();governor.dispose();globalThis.fetch=previousFetch;delete globalThis.__sameVersionPreparationError;
  }
 },{twoModels:true,coldSupport:true,completeEvidence:true,observeEvidenceRequest,initialWireVersion:['view-unversioned','unknown-enrichment'].includes(ending)?null:'v1'});
});


test('genuine raw visual loan survives same explicit version scientific replacement and expires on changed version',()=>fixture(async f=>{
 const initial=f.current.evidence.sourceTracks.find(track=>track.id==='a'),descriptor=ownedEvidence.readOwnedEvidencePreparationInput(initial.features,f.fundingScope),science=await descriptor.acquire({}),visual=await descriptor.acquireVisual({});
 try{
  assert.equal(visual.sourceQualified,false);f.setWireFetchedAt('2026-10-25T00:00:00Z');await act(async()=>{f.current.evidence.retry('a');await flush();});await f.settleEvidence();
  assert.equal(science.isCurrent(),false);assert.equal(visual.isCurrent(),true,'captured observed snapshot remains visual only across explicit equal version');
  assert.equal(ownedEvidence.readEvidenceSourceVisualIdentity(initial.features,f.fundingScope),visual.identity,'old original array exposes only the same live visual identity after scientific retirement');
  assert.equal(ownedEvidence.readEvidenceSourceVisualIdentity([...initial.features],f.fundingScope),null,'copied arrays cannot register visual identity');
  await assert.rejects(descriptor.acquireVisual({}),{name:'AbortError'},'a retired scientific descriptor cannot mint a later visual loan');
  f.setWireVersion('v2');await act(async()=>{f.current.evidence.retry('a');await flush();});await f.settleEvidence();
  assert.equal(visual.isCurrent(),false);assert.equal(visual.retirementSignal.aborted,true);assert.equal(ownedEvidence.readEvidenceSourceVisualIdentity(initial.features,f.fundingScope),null,'definite version replacement invalidates old data-free identity too');const paid=f.usage().retainedBytes;science.release();visual.release();assert.ok(f.usage().retainedBytes<paid,'captured source backing is refunded only after both roles ACK');
 }finally{science.release();visual.release();}
},{coldSupport:true,completeEvidence:true}));

for(const change of ['source-removal','extent','actor','unmount'])test('captured raw visual loan revokes on actual '+change+' without early refund',()=>fixture(async f=>{
 const original=f.current.evidence.sourceTracks.find(track=>track.id==='a'),descriptor=ownedEvidence.readOwnedEvidencePreparationInput(original.features,f.fundingScope),visual=await descriptor.acquireVisual({});
 try{
  if(change==='source-removal')await act(async()=>{f.current.evidence.cancel('a');await flush();});
  else if(change==='extent')await f.setSourceExtent(1000001);
  else if(change==='actor'){f.retireActor();await f.render();}
  else await f.unmount();
  assert.equal(visual.isCurrent(),false);assert.equal(ownedEvidence.readEvidenceSourceVisualIdentity(original.features,f.fundingScope),null);
  const before=f.usage().retainedBytes;visual.release();assert.ok(f.usage().retainedBytes<before,'actual visual backing remains paid until its own clear/release');
 }finally{visual.release();}
},{coldSupport:true,completeEvidence:true}));

test('known observed raw page keeps captured visual epoch when an absent same-v1 neighbor arrives',()=>fixture(async f=>{
 const initial=f.current.evidence.sourceTracks.find(track=>track.id==='a');assert.ok(initial);assert.equal(initial.versionStatus,'unverified','coverage metadata remains honestly incomplete while a tile is absent');
 const descriptor=ownedEvidence.readOwnedEvidencePreparationInput(initial.features,f.fundingScope),visual=await descriptor.acquireVisual({});
 try{await f.releaseEvidenceNeighbors();await f.settleEvidence();const next=f.current.evidence.sourceTracks.find(track=>track.id==='a');assert.equal(next.versionStatus,'consistent');assert.equal(visual.isCurrent(),true,'missing tile coverage must not erase an originally observed explicit-v1 visual source when the actual new page confirms v1');assert.equal(ownedEvidence.readEvidenceSourceVisualIdentity(next.features,f.fundingScope),visual.identity);}
 finally{visual.release();}
},{coldSupport:true,completeEvidence:true,holdEvidenceNeighbors:true}));

for(const version of [null,'v2'])test('present '+String(version)+' neighbor cannot inherit known observed v1 visual epoch',()=>fixture(async f=>{
 const initial=f.current.evidence.sourceTracks.find(track=>track.id==='a'),descriptor=ownedEvidence.readOwnedEvidencePreparationInput(initial.features,f.fundingScope),visual=await descriptor.acquireVisual({});
 try{await f.releaseEvidenceNeighbors();await f.settleEvidence();assert.equal(visual.isCurrent(),false,'a received unknown or different-version page must not be treated as an absent page');assert.equal(visual.retirementSignal.aborted,true);}
 finally{visual.release();}
},{coldSupport:true,completeEvidence:true,holdEvidenceNeighbors:true,neighborVersion:version}));

for(const version of ['v1','v2',null])test('ready raw visual source survives held tile-plan expansion before '+version+' replacement',()=>fixture(async f=>{
 const original=f.current.evidence.sourceTracks.find(track=>track.id==='a');assert.equal(original.versionStatus,'consistent');const descriptor=ownedEvidence.readOwnedEvidencePreparationInput(original.features,f.fundingScope),visual=await descriptor.acquireVisual({}),viewport=await ownedEvidence.readOwnedEvidencePreparationInput(f.current.evidence.tracks.find(track=>track.id==='a').features,f.fundingScope).acquire({});
 try{
  await f.setView({center:1030,span:2040});await f.settleEvidence();
  assert.ok(f.evidenceRequests.some(value=>Number(new URL(value).searchParams.get('start'))>=2048),'real original planner requested added tiles');
  assert.equal(viewport.isCurrent(),false,'old scientific viewport preparation retires despite original observed source retention');
  assert.equal(visual.isCurrent(),true,'a held new request is not a source/version retirement and cannot erase the paid observed original');
  await f.releaseEvidenceNeighbors();await f.settleEvidence();
  assert.equal(visual.isCurrent(),version==='v1','actual same observed version continues, definite changed version revokes');
 }finally{viewport.release();visual.release();}
},{coldSupport:true,completeEvidence:true,holdEvidenceFrom:2048,neighborVersion:version,neighborVersionFrom:2048}));

test('actual remote signal original producer supplies a separate paid visual derivation for exact displayed wrapper only',()=>fixture(async f=>{
 f.setSecondSourceFeatures(Array.from({length:24},(_,i)=>({id:'remote-signal-'+i,start:25+i%8,end:26+i%8+i%3,value:Math.sin(i)*3})));await act(async()=>{f.current.evidence.retry('b');await flush();});await f.settleEvidence();
 const source=f.current.evidence.sourceTracks.find(track=>track.id==='b'),displayed=f.current.evidence.tracks.find(track=>track.id==='b');assert.ok(source,'actual original raw-source signal preparation exists');assert.ok(displayed?.features.length);const descriptor=ownedEvidence.readOwnedEvidencePreparationInput(displayed.features,f.fundingScope);assert.ok(descriptor);let visual;
 try{await assert.rejects(descriptor.acquireVisual({track:{...displayed}}),'caller-cloned wrapper must not acquire original derivation');visual=await descriptor.acquireVisual({track:displayed});assert.equal(visual.sourceQualified,false);assert.deepEqual(visual.region,{workspaceId:'workspace',genome:'hg38',chrom:'chr1',size:1000000});assert.equal(visual.isCurrent(),true);await f.setView({center:30.5,span:9});assert.equal(ownedEvidence.readOwnedEvidencePreparationInput(displayed.features,f.fundingScope),null,'old scientific viewport still retires');assert.equal(visual.isCurrent(),true,'original independent raw/source role survives scalar viewport');f.retireActor();await f.render();assert.equal(visual.isCurrent(),false);
 }finally{visual?.release();}
},{coldSupport:true,completeEvidence:true}));
import {createStagedSceneEvidenceReader} from '../src/staged-scene-evidence.js';
import {sceneScheduler} from './helpers/staged-scene-fixture.js';
import {prepareSceneSignalObservation,readSceneSignalObservationSourceIdentity,readSceneSignalObservation,sceneSignalObservationCurrent,releaseSceneSignalObservation,acknowledgeSceneSignalObservation,sceneSignalObservationSuccessorIdentity} from '../src/scene-signal-observation.js';
for(const replacementVersion of ['v2',null])test('actual decoded remote signal and original ready aggregate honor provider region and received '+replacementVersion,()=>fixture(async f=>{
 f.setSecondSourceFeatures(Array.from({length:512},(_,i)=>({id:'remote-signal-'+i,start:25+i%8,end:26+i%8+i%3,value:Math.sin(i)*3})));await act(async()=>{f.current.evidence.retry('b');await flush();});await f.settleEvidence();const track=f.current.evidence.tracks.find(track=>track.id==='b');assert.ok(track.features.length>160);const scheduler=sceneScheduler(),reader=createStagedSceneEvidenceReader({scheduler}),owner={},input={owner,isCurrent:()=>true,tracks:[track],min:25,max:35,limit:160},workspace={id:'workspace',state:{genome:'custom',chrom:'different-working-contig'}},mapping={workspaceId:'workspace',genome:'hg38',chrom:'chr1',strand:'+',historyIndex:null,draftPending:false,browsingReference:true},root=()=>{},options={workspace,evidenceScope:f.fundingScope,readWorkspace:()=>workspace,readMapping:()=>mapping,isCurrent:()=>f.fundingScope.ledger.owns(f.fundingScope),limit:160};let token;
 try{reader.commit(input);await scheduler.drain();const output=reader.read(input).tracks[0];assert.ok(output.features.length<=160);assert.equal(await prepareSceneSignalObservation(track,{...output},options),null,'cloned ready DTO cannot be registered');for(const bad of [{...f.fundingScope,actorId:'other'},{...f.fundingScope,sessionToken:{}},{...f.fundingScope,ledger:{...f.fundingScope.ledger}}])assert.equal(await prepareSceneSignalObservation(track,output,{...options,evidenceScope:bad}),null,'wrong actor/session/ledger cannotborrow source role');const wrongMapping={...mapping,chrom:'chr2'};assert.equal(await prepareSceneSignalObservation(track,output,{...options,readMapping:()=>wrongMapping}),null,'authentic source refuses wrong display chromosome');token=await prepareSceneSignalObservation(track,output,options);assert.ok(token);const observed=readSceneSignalObservation(token,root,25.5,34.5);assert.ok(observed?.features.length);assert.equal(observed.observation,'observed-updating');await f.setView({center:30.5,span:9});assert.equal(sceneSignalObservationCurrent(token),true,'scientific viewport retirement does not erase original source observation');f.setWireVersion(replacementVersion);await act(async()=>{f.current.evidence.retry('b');await flush();});await f.settleEvidence();assert.equal(sceneSignalObservationCurrent(token),false,'actual unknown or changed provider version revokes original role');
 }finally{reader.dispose();releaseSceneSignalObservation(token);acknowledgeSceneSignalObservation(token,root);}
},{coldSupport:true,completeEvidence:true}));
test('actual remote viewport replacement retains old source observation through original reader pending successor',()=>fixture(async f=>{
 f.setSecondSourceFeatures(Array.from({length:512},(_,i)=>({id:'remote-signal-'+i,start:25+i%8,end:26+i%8+i%3,value:Math.sin(i)*3})));await act(async()=>{f.current.evidence.retry('b');await flush();});await f.settleEvidence();const track=f.current.evidence.tracks.find(track=>track.id==='b'),scheduler=sceneScheduler(),workspace={id:'workspace'},mapping={workspaceId:'workspace',genome:'hg38',chrom:'chr1',strand:'+',historyIndex:null,draftPending:false,browsingReference:true},options={workspace,evidenceScope:f.fundingScope,readWorkspace:()=>workspace,readMapping:()=>mapping,isCurrent:()=>f.fundingScope.ledger.owns(f.fundingScope)},prepare=(track,projection,opts)=>prepareSceneSignalObservation(track,projection,{...options,...opts});
 prepare.sourceIdentity=track=>readSceneSignalObservationSourceIdentity(track,{...options,mapping});
 const root=()=>{},reader=createStagedSceneEvidenceReader({scheduler,sceneRoot:root,prepareSignalObservation:prepare}),owner={},input={owner,isCurrent:()=>true,tracks:[track],min:25,max:35,limit:160};let demand,token;
 try{reader.commit(input);await scheduler.drain();const old=reader.read(input).tracks[0];token=signalObservationOwner(old);demand=reader.requestObservation(token);for(let n=0;n<200&&!signalObservationVisualGate(old);n++)await new Promise(resolve=>setImmediate(resolve));assert.ok(signalObservationVisualGate(old));await f.setView({center:30.5,span:9});await f.settleEvidence();const replacement=f.current.evidence.tracks.find(track=>track.id==='b');assert.notEqual(replacement,track,'real original E producer remints the display wrapper');const next={...input,tracks:[replacement],min:26,max:35};reader.commit(next);const pending=reader.read(next);assert.equal(pending.status,'pending');assert.equal(pending.tracks.length,1,'old actual source observation survives real viewport wrapper replacement');assert.equal(pending.tracks[0].observation,'observed-updating');await scheduler.drain();reader.acknowledgeSignalObservations([]);
 }finally{demand?.();reader.dispose();reader.acknowledgeObservation(token);}
},{coldSupport:true,completeEvidence:true}));
test('actual delayed remote source-control confirmation retries first unavailable capture after original source-ready commit',async()=>{
 let hold=false;const gates=[];
 const observeEvidenceRequest=(input,ledger)=>{const ticket=ledger.request(input),r=input.reservation,a=(r.rowSlots/2-16)/16,i=(r.keySlots-32*a-32)/4;const sourceControl=Number.isSafeInteger(a)&&a>=18&&Number.isSafeInteger(i)&&i>=0&&r.retainedBytes===2*i+1024*a+1024&&r.transientBytes===4*i+2048*a+1024;if(!hold||!sourceControl)return ticket;let release;const gate=new Promise(resolve=>release=resolve);gates.push(release);return Object.freeze({...ticket,ready:ticket.ready.then(()=>gate)});};
 await fixture(async f=>{
  hold=true;f.setSecondSourceFeatures(Array.from({length:512},(_,i)=>({id:'delay-'+i,start:25+i%8,end:26+i%8+i%3,value:Math.sin(i)*3})));await act(async()=>{f.current.evidence.retry('b');await flush();});await f.settleEvidence();assert.ok(gates.length,'original optional control ticket is genuinely funded but confirmation held');let nullCaptures=0;const workspace={id:'workspace'},mapping={workspaceId:'workspace',genome:'hg38',chrom:'chr1',strand:'+',historyIndex:null,draftPending:false,browsingReference:true},options={workspace,evidenceScope:f.fundingScope,readWorkspace:()=>workspace,readMapping:()=>mapping,isCurrent:()=>f.fundingScope.ledger.owns(f.fundingScope)},prepare=(track,projection,opts)=>prepareSceneSignalObservation(track,projection,{...options,...opts}).then(token=>{if(!token)nullCaptures++;return token;});prepare.sourceIdentity=track=>readSceneSignalObservationSourceIdentity(track,{...options,mapping});const scheduler=sceneScheduler(),reader=createStagedSceneEvidenceReader({scheduler,sceneRoot:()=>{},prepareSignalObservation:prepare}),owner={},initial={owner,isCurrent:()=>true,tracks:[f.current.evidence.tracks.find(track=>track.id==='b')],min:25,max:35,limit:160};let demand,token;
  try{assert.ok(initial.tracks[0].features.length);reader.commit(initial);await scheduler.drain();const before=reader.read(initial).tracks[0];token=signalObservationOwner(before);demand=reader.requestObservation(token);for(let n=0;n<200&&!nullCaptures;n++)await new Promise(resolve=>setImmediate(resolve));assert.ok(nullCaptures,'capture honestly unavailable before genuine raw derivation exists');assert.equal(signalObservationVisualGate(before),null);
   hold=false;for(const release of gates.splice(0))release();await f.settleEvidence();const next={...initial,tracks:[f.current.evidence.tracks.find(track=>track.id==='b')]};reader.commit(next);await scheduler.drain();const ready=reader.read(next).tracks[0],readyToken=signalObservationOwner(ready);if(readyToken!==token){demand();token=readyToken;demand=reader.requestObservation(token);}for(let n=0;n<200&&!signalObservationVisualGate(ready);n++)await new Promise(resolve=>setImmediate(resolve));assert.ok(signalObservationVisualGate(ready),'real source readiness commit retries without user gesture or fake rows '+JSON.stringify({sourceRows:f.current.evidence.sourceTracks.find(t=>t.id==='b')?.features.length,visual:!!ownedEvidence.readOwnedEvidencePreparationInput(next.tracks[0].features,f.fundingScope)?.visualIdentity,identity:!!prepare.sourceIdentity(next.tracks[0]),nullCaptures,gate:signalObservationVisualGate(ready)}));
  }finally{hold=false;for(const release of gates.splice(0))release();demand?.();reader.dispose();reader.acknowledgeObservation(token);}
 },{coldSupport:true,completeEvidence:true,observeEvidenceRequest});
});


for(const version of ['v2',null])test('actual remote interval source retains observed pending geometry and revokes received '+version,()=>fixture(async f=>{
 f.setSecondSourceFeatures(Array.from({length:512},(_,i)=>({id:'remote-bed-'+i,start:25+i%8,end:26+i%8,name:'SIMULATED remote interval '+i})));await act(async()=>{f.current.evidence.retry('b');await flush();});await f.settleEvidence();const track=f.current.evidence.tracks.find(track=>track.id==='b');assert.equal(track.type,'bed');assert.ok(track.features.length>160);
 const scheduler=sceneScheduler(),workspace={id:'workspace'},mapping={workspaceId:'workspace',genome:'hg38',chrom:'chr1',strand:'+',historyIndex:null,draftPending:false,browsingReference:true},options={workspace,evidenceScope:f.fundingScope,readWorkspace:()=>workspace,readMapping:()=>mapping,isCurrent:()=>f.fundingScope.ledger.owns(f.fundingScope)},prepare=(track,output,opts)=>prepareSceneSignalObservation(track,output,{...options,...opts});prepare.sourceIdentity=track=>readSceneSignalObservationSourceIdentity(track,{...options,mapping});
 const root=()=>{},reader=createStagedSceneEvidenceReader({scheduler,sceneRoot:root,prepareSignalObservation:prepare}),owner={},input={owner,isCurrent:()=>true,tracks:[track],min:25,max:35,limit:160};let demand,token;
 try{reader.commit(input);await scheduler.drain();const old=reader.read(input).tracks[0];assert.equal(old.signal,false);const descriptor=ownedEvidence.readOwnedEvidencePreparationInput(track.features,f.fundingScope);assert.ok(descriptor);await assert.rejects(descriptor.acquireVisual({track:{...track}}),'cloned interval wrapper cannot acquire original source');assert.equal(await prepareSceneSignalObservation(track,old,{...options,limit:160,evidenceScope:{...f.fundingScope,actorId:'foreign'}}),null,'foreign actor cannot borrow interval source');const wrongMapping={...mapping,chrom:'chr2'};assert.equal(await prepareSceneSignalObservation(track,old,{...options,limit:160,readMapping:()=>wrongMapping}),null,'foreign chromosome cannot borrow interval source');token=signalObservationOwner(old);demand=reader.requestObservation(token);for(let i=0;i<200&&!signalObservationVisualGate(old);i++)await new Promise(resolve=>setImmediate(resolve));assert.ok(signalObservationVisualGate(old),'original interval producer must supply its admitted raw-source visual derivation');
  await f.setView({center:30.5,span:9});await f.settleEvidence();const next={...input,tracks:[f.current.evidence.tracks.find(track=>track.id==='b')],min:26,max:35};reader.commit(next);const pending=reader.read(next);assert.equal(pending.status,'pending');assert.equal(pending.tracks.length,1);assert.equal(pending.tracks[0].signal,false);assert.equal(pending.tracks[0].observation,'observed-updating');assert.equal(readSceneProjectionGate(pending.tracks[0]).isCurrent(),false,'old viewport intervals are never current actions');
  f.setWireVersion(version);await act(async()=>{f.current.evidence.retry('b');await flush();});await f.settleEvidence();assert.equal(signalObservationVisualGate(old)?.isCurrent()??false,false,'unknown or changed actual version revokes prior interval visuals');
 }finally{demand?.();reader.dispose();reader.acknowledgeObservation(token);}
},{coldSupport:true,completeEvidence:true,secondIntervalSource:true}));


test('unversioned original raw snapshot remains visual while new tile responses are held',()=>fixture(async f=>{
 const original=f.current.evidence.sourceTracks.find(track=>track.id==='a');assert.ok(original);assert.notEqual(original.versionStatus,'consistent');const descriptor=ownedEvidence.readOwnedEvidencePreparationInput(original.features,f.fundingScope),visual=await descriptor.acquireVisual({}),scientific=await ownedEvidence.readOwnedEvidencePreparationInput(f.current.evidence.tracks.find(track=>track.id==='a').features,f.fundingScope).acquire({});
 try{await f.setView({center:1030,span:2040});await f.settleEvidence();assert.ok(f.evidenceRequests.some(value=>Number(new URL(value).searchParams.get('start'))>=2048),'actual new tile transport remains held');assert.equal(scientific.isCurrent(),false,'old scientific viewport permission retires');assert.equal(visual.isCurrent(),true,'same originally admitted unversioned raw bodies must not retire solely because demanded tiles change before any new response');}
 finally{scientific.release();visual.release();}
},{coldSupport:true,completeEvidence:true,initialWireVersion:null,holdEvidenceFrom:2048}));

test('unversioned original signal body supplies an exact viewport visual derivation without version inference',()=>fixture(async f=>{
 f.setSecondSourceFeatures(Array.from({length:512},(_,i)=>({id:'unversioned-'+i,start:25+i%8,end:26+i%8,value:Math.sin(i)*3})));await act(async()=>{f.current.evidence.retry('b');await flush();});await f.settleEvidence();const track=f.current.evidence.tracks.find(track=>track.id==='b'),source=f.current.evidence.sourceTracks.find(track=>track.id==='b');assert.ok(track.features.length>160&&source);assert.notEqual(source.versionStatus,'consistent');const raw=ownedEvidence.readOwnedEvidencePreparationInput(source.features,f.fundingScope),viewport=ownedEvidence.readOwnedEvidencePreparationInput(track.features,f.fundingScope);assert.ok(raw.visualIdentity,'actual raw snapshot is independently admitted');assert.equal(viewport.visualIdentity,raw.visualIdentity,'exact same immutable raw input membership must connect original viewport to its visual source even without a version declaration');
},{coldSupport:true,completeEvidence:true,initialWireVersion:null}));


test('unversioned source replacement with new raw objects revokes the old visual snapshot',()=>fixture(async f=>{
 const source=f.current.evidence.sourceTracks.find(track=>track.id==='a'),descriptor=ownedEvidence.readOwnedEvidencePreparationInput(source.features,f.fundingScope),visual=await descriptor.acquireVisual({});
 try{assert.equal(visual.isCurrent(),true);await act(async()=>{f.current.evidence.retry('a');await flush();});await f.settleEvidence();assert.equal(visual.isCurrent(),false,'new decoded unversioned bodies cannot inherit old authority by equal content or absent version');}
 finally{visual.release();}
},{coldSupport:true,completeEvidence:true,initialWireVersion:null}));


test('unversioned viewport subset borrows the still-current larger raw source while optional replacement waits',async()=>{
 let hold=false;const gates=[];
 const observeEvidenceRequest=(input,ledger)=>{const ticket=ledger.request(input),r=input.reservation,a=(r.rowSlots/2-16)/16,i=(r.keySlots-32*a-32)/4;const sourceControl=Number.isSafeInteger(a)&&a>=18&&Number.isSafeInteger(i)&&i>=0&&r.retainedBytes===2*i+1024*a+1024&&r.transientBytes===4*i+2048*a+1024;if(!hold||!sourceControl)return ticket;let release;const gate=new Promise(resolve=>release=resolve);gates.push(release);return Object.freeze({...ticket,ready:ticket.ready.then(()=>gate)});};
 await fixture(async f=>{
  await f.setView({center:1030,span:10});await f.settleEvidence();const larger=f.current.evidence.sourceTracks.find(track=>track.id==='a'),raw=ownedEvidence.readOwnedEvidencePreparationInput(larger.features,f.fundingScope),visual=await raw.acquireVisual({});hold=true;
  try{await f.setView({center:30,span:10});await f.settleEvidence();assert.ok(gates.length,'actual independently admitted replacement control is held');assert.equal(visual.isCurrent(),true,'larger exact original source remains current');const viewport=f.current.evidence.tracks.find(track=>track.id==='a'),descriptor=ownedEvidence.readOwnedEvidencePreparationInput(viewport.features,f.fundingScope);assert.ok(descriptor);assert.equal(descriptor.visualIdentity,raw.visualIdentity,'proper subset of exact admitted raw bodies can use its live larger source');}
  finally{hold=false;for(const release of gates.splice(0))release();visual.release();}
 },{coldSupport:true,completeEvidence:true,initialWireVersion:null,observeEvidenceRequest});
});


test('same exact unversioned source keeps observed signal while real viewport waiting placeholder is empty',()=>fixture(async f=>{
 f.setSecondSourceFeatures(Array.from({length:512},(_,i)=>({id:'wait-'+i,start:25+i%8,end:26+i%8,value:(i%7===0?-1:1)*(1+i%997)})));await act(async()=>{f.current.evidence.retry('b');await flush();});await f.settleEvidence();
 const track=f.current.evidence.tracks.find(t=>t.id==='b'),scheduler=sceneScheduler(),workspace={id:'workspace'},mapping={workspaceId:'workspace',genome:'hg38',chrom:'chr1',strand:'+',historyIndex:null,draftPending:false,browsingReference:true},options={workspace,evidenceScope:f.fundingScope,readWorkspace:()=>workspace,readMapping:()=>mapping,isCurrent:()=>f.fundingScope.ledger.owns(f.fundingScope)},prepare=(track,output,opts)=>prepareSceneSignalObservation(track,output,{...options,...opts});prepare.sourceIdentity=track=>readSceneSignalObservationSourceIdentity(track,{...options,mapping});
 const root=()=>{},reader=createStagedSceneEvidenceReader({scheduler,sceneRoot:root,prepareSignalObservation:prepare}),input={owner:{},isCurrent:()=>true,tracks:[track],min:25,max:35,limit:160,maximaById:true};let demand,token;
 try{reader.commit(input);await scheduler.drain();const original=reader.read(input).tracks[0];token=signalObservationOwner(original);demand=reader.requestObservation(token);for(let i=0;i<200&&!signalObservationVisualGate(original);i++)await new Promise(resolve=>setImmediate(resolve));assert.ok(signalObservationVisualGate(original));
  let waiting;f.observeEvidence(snapshot=>{const candidate=snapshot.evidence.tracks.find(t=>t.id==='b');if(candidate?.status==='waiting'&&candidate.features.length===0)waiting=candidate;});await f.setView({center:1030,span:2040});assert.ok(waiting,'actual intermediate waiting producer was observed');assert.equal(waiting.status,'waiting');assert.equal(waiting.features.length,0);assert.equal(prepare.sourceIdentity(waiting),prepare.sourceIdentity(track),'actual waiting producer has original raw source identity');
  const next={...input,tracks:[waiting],min:10,max:2050};reader.commit(next);const pending=reader.read(next);assert.ok(pending.tracks[0]?.features.length,'source-owned prior numeric observation remains while empty waiting placeholder has no fresh rows');assert.equal(pending.tracks[0].observation,'observed-updating');assert.equal(readSceneProjectionGate(pending.tracks[0]).isCurrent(),false,'waiting visual never becomes current scientific selection');await scheduler.drain();const after=reader.read(next);assert.ok(after.tracks[0]?.features.length,'empty waiting work completion cannot replace source-owned observation with blank');
 }finally{demand?.();reader.dispose();reader.acknowledgeObservation(token);}
},{coldSupport:true,completeEvidence:true,initialWireVersion:null,holdEvidenceFrom:2048}));


test('actual remote overlay keeps original observation through unrelated DNA display-domain transition',()=>fixture(async f=>{
 f.setSecondSourceFeatures(Array.from({length:512},(_,i)=>({id:'domain-'+i,start:25+i%8,end:26+i%8,value:Math.sin(i)*3})));await act(async()=>{f.current.evidence.retry('b');await flush();});await f.settleEvidence();const track=f.current.evidence.tracks.find(t=>t.id==='b'),workspace={id:'workspace'},mapping={workspaceId:'workspace',genome:'hg38',chrom:'chr1',strand:'+',historyIndex:null,draftPending:false,browsingReference:true},options={workspace,evidenceScope:f.fundingScope,readWorkspace:()=>workspace,readMapping:()=>mapping,isCurrent:()=>f.fundingScope.ledger.owns(f.fundingScope)};let admitted=0;const prepare=(track,output,opts)=>prepareSceneSignalObservation(track,output,{...options,...opts}).then(token=>{if(token)admitted++;return token;});prepare.sourceIdentity=track=>readSceneSignalObservationSourceIdentity(track,{...options,mapping});
 await mountedSceneEvidence(async scene=>{const state={...scene.state,genome:'hg38',chrom:'chr1',start:20,sequence:'ACGT'.repeat(30),sequenceRevision:{id:'working-dna'},browsingReference:false},data={...state,tracks:[track]};await scene.render({workspaceId:'workspace',userId:'A',prepareSignalObservation:prepare,state,data,view:{...scene.props.view,center:30,span:10}});await scene.scheduler.drain();for(let i=0;i<200&&!admitted;i++)await act(async()=>new Promise(resolve=>setImmediate(resolve)));assert.ok(admitted);const initial=scene.meshes().find(m=>m.userData.trackId==='b');assert.ok(initial?.count>0);const source=prepare.sourceIdentity(track);
  const display={...state,start:0,sequence:'',sequenceRevision:{id:'reference-display'},browsingReference:true};await scene.render({state:display,data:{...data,start:0,sequence:''},view:{...scene.props.view,span:9}});assert.equal(prepare.sourceIdentity(track),source,'real remote raw source scope and original descriptor remain identical');assert.ok(scene.scheduler.size);assert.ok(scene.meshes().some(m=>m.userData.trackId==='b'&&m.visible&&m.count>0),'same remote overlay must not blank from unrelated working-to-reference DNA display transition');
 },{renderer:'SequenceEvidenceLayer'});
},{coldSupport:true,completeEvidence:true,initialWireVersion:null}));

test('new unversioned raw arrival keeps paid original visual until independently admitted successor commit',async()=>{
 let hold=false;const gates=[];
 const observeEvidenceRequest=(input,ledger)=>{const ticket=ledger.request(input),r=input.reservation,a=(r.rowSlots/2-16)/16,i=(r.keySlots-32*a-32)/4;const sourceControl=Number.isSafeInteger(a)&&a>=18&&Number.isSafeInteger(i)&&i>=0&&r.retainedBytes===2*i+1024*a+1024&&r.transientBytes===4*i+2048*a+1024;if(!hold||!sourceControl)return ticket;let release;const gate=new Promise(resolve=>release=resolve);gates.push(release);return Object.freeze({...ticket,ready:ticket.ready.then(()=>gate)});};
 await fixture(async f=>{
  const original=f.current.evidence.sourceTracks.find(t=>t.id==='a'),descriptor=ownedEvidence.readOwnedEvidencePreparationInput(original.features,f.fundingScope),visual=await descriptor.acquireVisual({});hold=true;
  try{await act(async()=>{f.current.evidence.retry('a');await flush();});await f.settleEvidence();assert.ok(gates.length,'successor raw-source control is independently admitted and genuinely held');assert.equal(visual.isCurrent(),true,'new transport body alone cannot erase the paid original visual before a successor source commit');
   const displayed=f.current.evidence.tracks.find(t=>t.id==='a'),candidate=ownedEvidence.readOwnedEvidencePreparationInput(displayed.features,f.fundingScope);assert.notEqual(candidate?.visualIdentity,descriptor.visualIdentity,'new unversioned body never borrows original authority by equal content');
   hold=false;for(const release of gates.splice(0))release();await f.settleEvidence();assert.equal(visual.isCurrent(),false,'committed successor revokes original null-version source');const replacement=f.current.evidence.sourceTracks.find(t=>t.id==='a');assert.ok(ownedEvidence.readOwnedEvidencePreparationInput(replacement.features,f.fundingScope)?.visualIdentity,'replacement has its own actual admitted original body');
  }finally{hold=false;for(const release of gates.splice(0))release();visual.release();}
 },{coldSupport:true,completeEvidence:true,initialWireVersion:null,observeEvidenceRequest});
});

for(const hardRetire of [false,true])test('mounted remote lower keeps original physical geometry until new null-body geometry is scene committed; hard retire '+hardRetire,()=>fixture(async f=>{
 f.setSecondSourceFeatures(Array.from({length:512},(_,i)=>({id:'handoff-'+i,start:25+i%8,end:26+i%8,value:1+i%997})));await act(async()=>{f.current.evidence.retry('b');await flush();});await f.settleEvidence();const workspace={id:'workspace'},mapping={workspaceId:'workspace',genome:'hg38',chrom:'chr1',strand:'+',historyIndex:null,draftPending:false,browsingReference:true},options={workspace,evidenceScope:f.fundingScope,readWorkspace:()=>workspace,readMapping:()=>mapping,isCurrent:()=>f.fundingScope.ledger.owns(f.fundingScope)};let admitted=0;const prepare=(track,output,opts)=>prepareSceneSignalObservation(track,output,{...options,...opts}).then(token=>{if(token)admitted++;return token;});prepare.sourceIdentity=track=>readSceneSignalObservationSourceIdentity(track,{...options,mapping});
 await mountedSceneEvidence(async scene=>{const state={...scene.state,genome:'hg38',chrom:'chr1',browsingReference:true},old=f.current.evidence.tracks.find(t=>t.id==='b'),view={...scene.props.view,center:30,span:10};await scene.render({workspaceId:'workspace',userId:'A',prepareSignalObservation:prepare,state,data:{...state,tracks:[old]},view});await scene.scheduler.drain();for(let i=0;i<200&&!admitted;i++)await act(async()=>new Promise(resolve=>setImmediate(resolve)));const visible=()=>scene.meshes().filter(m=>m.userData.trackId==='b'&&m.visible&&m.count>0);assert.ok(visible().length,'actual initial lane is mounted and paid');const source=prepare.sourceIdentity(old),oldMesh=visible()[0];
  await act(async()=>{f.current.evidence.retry('b');await flush();});await f.settleEvidence();const next=f.current.evidence.tracks.find(t=>t.id==='b'),nextIdentity=prepare.sourceIdentity(next);assert.notEqual(nextIdentity,source,'new decoded unknown body has its own genuine source identity');assert.ok(visible().length,'source-ready successor cannot erase mounted physical original while new scene work has not run');assert.equal(scene.instanceRayFor(oldMesh).intersectObject(oldMesh,false).length,0,'retained original visual cannot supply current scientific raycast');const selections=scene.selected.length;oldMesh.__r3f.handlers.onClick({button:0,instanceId:0,object:oldMesh,intersections:[{object:oldMesh,instanceId:0}],point:oldMesh.position,stopPropagation(){}});assert.equal(scene.selected.length,selections,'retained original visual cannot select old evidence');
  await act(async()=>{f.current.evidence.retry('b');await flush();});await f.settleEvidence();const latest=f.current.evidence.tracks.find(t=>t.id==='b');assert.notEqual(prepare.sourceIdentity(latest),nextIdentity,'second real body has a distinct source');assert.ok(visible().length,'unobserved intermediate publication cannot erase actually displayed original');
  await scene.render({data:{...state,tracks:[latest]}});assert.ok(scene.scheduler.size,'real successor geometry remains staged');assert.ok(visible().length,'old source-owned observation remains during successor staging');if(hardRetire){f.retireActor();await f.render();await scene.render({});assert.equal(visible().length,0,'hard actor retirement hides observed original even while candidate is pending');return;}await scene.scheduler.drain();for(let i=0;i<200&&admitted<2;i++)await act(async()=>new Promise(resolve=>setImmediate(resolve)));assert.ok(visible().length,'actual successor geometry commits without a blank');
 },{renderer:'SequenceEvidenceLayer'});
},{coldSupport:true,completeEvidence:true,initialWireVersion:null}));

test('actual null-body producer gives only accepted presentation loan an exact bounded successor transition',()=>fixture(async f=>{
 const original=f.current.evidence.sourceTracks.find(t=>t.id==='a'),descriptor=ownedEvidence.readOwnedEvidencePreparationInput(original.features,f.fundingScope),ordinary=await descriptor.acquireVisual({}),presentation=await descriptor.acquireVisual({presentation:true});
 try{await act(async()=>{f.current.evidence.retry('a');await flush();});await f.settleEvidence();const first=f.current.evidence.sourceTracks.find(t=>t.id==='a'),firstDescriptor=ownedEvidence.readOwnedEvidencePreparationInput(first.features,f.fundingScope),firstIdentity=firstDescriptor.visualIdentity;assert.equal(ordinary.isCurrent(),false,'ordinary source loan revokes despite paid observed presentation');assert.equal(presentation.isCurrent(),true,'accepted visual loan retains exact old physical body');assert.equal(presentation.successorIdentity,firstIdentity,'transition names original independently admitted successor only');assert.equal(descriptor.visualIdentity,null,'retired original cannot grant new source loans');await assert.rejects(descriptor.acquireVisual({presentation:true}),'new presentation cannot be registered after source retirement');
  await act(async()=>{f.current.evidence.retry('a');await flush();});await f.settleEvidence();const latest=f.current.evidence.sourceTracks.find(t=>t.id==='a'),latestIdentity=ownedEvidence.readOwnedEvidencePreparationInput(latest.features,f.fundingScope).visualIdentity;assert.notEqual(latestIdentity,firstIdentity);assert.equal(presentation.isCurrent(),true,'unobserved middle publication cannot erase observed original');assert.equal(presentation.successorIdentity,latestIdentity,'original role follows latest exact successor without source identity merging');assert.equal(firstDescriptor.visualIdentity,null,'unobserved intermediate source is retired');f.retireActor();await f.render();assert.equal(presentation.isCurrent(),false,'actor retirement hard-revokes observed predecessor too');
 }finally{ordinary.release();presentation.release();}
},{coldSupport:true,completeEvidence:true,initialWireVersion:null}));

test('definite changed provider version hard-revokes accepted presentation loan without successor grace',()=>fixture(async f=>{
 const original=f.current.evidence.sourceTracks.find(t=>t.id==='a'),descriptor=ownedEvidence.readOwnedEvidencePreparationInput(original.features,f.fundingScope),presentation=await descriptor.acquireVisual({presentation:true});
 try{f.setWireVersion('v2');await act(async()=>{f.current.evidence.retry('a');await flush();});await f.settleEvidence();assert.equal(presentation.isCurrent(),false,'definite biological source version boundary has no observed-transition waiver');assert.equal(presentation.retirementSignal.aborted,true);assert.equal(presentation.successorIdentity,null);}finally{presentation.release();}
},{coldSupport:true,completeEvidence:true}));

for(const interleave of [false,true])test('actual producer intermediate lower publications retain observed numeric lane through unknown successor preparation; interleaved '+interleave,async()=>{
 const scheduler=sceneScheduler(),frames=[],identities=new WeakMap();let armed=false,admitted=0,serial=0,firstToken=null,interleavedSteps=0;const identityId=value=>{if(!value)return null;if(!identities.has(value))identities.set(value,++serial);return identities.get(value);};
 function Lower({current,scope,view}){
  const stable=useMemo(()=>({workspace:{id:'workspace'},mapping:{workspaceId:'workspace',genome:'hg38',chrom:'chr1',strand:'+',historyIndex:null,draftPending:false,browsingReference:true},owner:{}}),[]),prepare=useMemo(()=>{const options={workspace:stable.workspace,evidenceScope:scope,readWorkspace:()=>stable.workspace,readMapping:()=>stable.mapping,isCurrent:()=>scope.ledger.owns(scope)},fn=(track,output,opts)=>prepareSceneSignalObservation(track,output,{...options,...opts}).then(token=>{if(token){admitted++;firstToken??=token;}return token;});fn.sourceIdentity=track=>readSceneSignalObservationSourceIdentity(track,{...options,mapping:stable.mapping});return fn;},[scope.ledger,scope.actorId,scope.sessionToken]),tracks=useMemo(()=>current.evidence.tracks.filter(t=>t.id==='b'),[current.evidence.tracks]),input=tracks[0],output=useStagedSceneEvidence({owner:stable.owner,prepareSignalObservation:prepare,tracks,min:view.center-view.span/2,max:view.center+view.span/2,limit:160,maximaById:true,scheduler});
  const lastStepped=React.useRef(null),observed=output.tracks[0],token=signalObservationOwner(observed);useLayoutEffect(()=>token?output.requestObservation(token):undefined,[token,output.requestObservation]);useLayoutEffect(()=>{if(armed)frames.push({rows:observed?.features.length??0,inputRows:input?.features.length??0,inputStatus:input?.status,status:output.status,successor:identityId(sceneSignalObservationSuccessorIdentity(firstToken)),originalCurrent:sceneSignalObservationCurrent(firstToken),identity:identityId(prepare.sourceIdentity(input)),descriptor:identityId(input&&ownedEvidence.readOwnedEvidencePreparationInput(input.features,scope)?.visualIdentity)});if(armed&&interleave&&lastStepped.current!==input&&interleavedSteps<32){lastStepped.current=input;interleavedSteps++;queueMicrotask(()=>scheduler.step());}});return null;
 }
 await fixture(async f=>{f.setSecondSourceFeatures(Array.from({length:4096},(_,i)=>({id:'intermediate-'+i,start:25+i%8,end:26+i%8,value:1+i%997})));await act(async()=>{f.current.evidence.retry('b');await flush();});await f.settleEvidence();await scheduler.drain();for(let i=0;i<200&&!admitted;i++)await act(async()=>new Promise(resolve=>setImmediate(resolve)));assert.ok(admitted,'actual visible hook requested admitted original observation');armed=true;
  await act(async()=>{f.current.evidence.retry('b');await flush();});await f.settleEvidence();assert.ok(frames.length>1,'actual original producer emitted intermediate React commits');assert.ok(frames.some(row=>row.inputStatus==='partial'),'genuine partial transport root was committed');if(interleave)assert.ok(interleavedSteps>0,'actual staged scheduler progressed between original publications');assert.ok(frames.every(row=>row.rows>0),'every producer commit retains original lower numeric lane: '+JSON.stringify(frames));await scheduler.drain();for(let i=0;i<200&&admitted<2;i++)await act(async()=>new Promise(resolve=>setImmediate(resolve)));assert.ok(admitted>=2,'genuine independently admitted successor observation eventually replaces old role');assert.ok(frames.at(-1)?.rows>0,'settled actual successor still supplies numeric lane');assert.equal(sceneSignalObservationCurrent(firstToken),false,'actual successor scene ACK releases original observed role');
 },{coldSupport:true,completeEvidence:true,initialWireVersion:null,renderEvidence:(current,scope,view)=>React.createElement(Lower,{current,scope,view})});
});

test('original published wrapper reads live desired source across successor commit without granting old payload authority',()=>fixture(async f=>{
 const mapping={workspaceId:'workspace',genome:'hg38',chrom:'chr1'},original=f.current.evidence.tracks.find(t=>t.id==='a'),descriptor=ownedEvidence.readOwnedEvidencePreparationInput(original.features,f.fundingScope),science=await descriptor.acquire({}),initial=ownedEvidence.readOwnedEvidenceVisualSourceIdentity(original,f.fundingScope,mapping);assert.ok(initial);
 try{f.setWireFeatures([{id:'desired-successor',name:'SIMULATED desired successor',start:20,end:40,strand:'+',details:{genome:'hg38',chrom:'chr1',exonStarts:[20],exonEnds:[40],cdsStart:20,cdsEnd:40}}]);await act(async()=>{f.current.evidence.retry('a');await flush();});await f.settleEvidence();const current=f.current.evidence.tracks.find(t=>t.id==='a'),desired=ownedEvidence.readOwnedEvidenceVisualSourceIdentity(current,f.fundingScope,mapping);assert.ok(desired);assert.notEqual(desired,initial,'new unknown physical body has its own source identity');assert.equal(ownedEvidence.readOwnedEvidenceVisualSourceIdentity(original,f.fundingScope,mapping),desired,'original registered source intent reads current admitted desired identity between React wrappers');assert.equal(science.isCurrent(),false,'old scientific preparation is still retired');assert.equal(ownedEvidence.readOwnedEvidencePreparationInput(original.features,f.fundingScope),null,'desired identity cannot revive old payload support');await assert.rejects(descriptor.acquireVisual({}),{name:'AbortError'});assert.equal(ownedEvidence.readOwnedEvidenceVisualSourceIdentity({...original},f.fundingScope,mapping),null,'cloned wrapper cannot register desired source');assert.equal(ownedEvidence.readOwnedEvidenceVisualSourceIdentity(original,{...f.fundingScope,actorId:'foreign'},mapping),null);assert.equal(ownedEvidence.readOwnedEvidenceVisualSourceIdentity(original,f.fundingScope,{...mapping,chrom:'chr2'}),null);
  await act(async()=>{f.current.evidence.cancel('a');await flush();});assert.equal(ownedEvidence.readOwnedEvidenceVisualSourceIdentity(original,f.fundingScope,mapping),null,'actual source retirement clears original desired registration');await act(async()=>{f.current.evidence.retry('a');await flush();});await f.settleEvidence();assert.equal(ownedEvidence.readOwnedEvidenceVisualSourceIdentity(original,f.fundingScope,mapping),null,'cancel and re-add with same public ID cannot revive retired original namespace');
 }finally{science.release();}
},{coldSupport:true,completeEvidence:true,initialWireVersion:null}));
