import { test, expect } from '@playwright/test';
import { initialState, applyAction } from '../shared/model.js';
import { canonicalWireRows, evidenceWireResponse } from '../tests/helpers/evidence-wire-response.js';
import {captureStartupReferenceProofs,assertReferenceBodyHistory} from './helpers/reference-startup-cause.js';
const dependencyDiagnostic=process.env.BIOLENS_TRANSCRIPT_DEPENDENCY_DIAGNOSTIC==='1';
// These controlled startup cases require cause proof for a completed foreground
// winner. The application runtime remains diagnostic-off outside these tests.
const referenceStoreDiagnostic=true;

// Serialized once into the page with the original strict-wire producers in the
// same lexical scope. Function serialization preserves actual newline literals.
function installPairedBodyFixture(intents) {
  const nativeFetch = window.fetch.bind(window),
    records = [];
  window.__selectedEvidenceBodies = {
    snapshot: () => records.map(({
      kind,
      url,
      aborted,
      cancelled,
      bodyId,
      delivery
    }) => ({
      kind,
      url,
      aborted,
      cancelled,
      bodyId,
      delivery
    }))
  };
  const addRecord = (kind, url, signal) => {
    if (records.length >= 32) throw Error('Controlled body observation bound exceeded');
    if (signal?.aborted) throw new DOMException('Already aborted', 'AbortError');
    const record = {
      kind,
      url: url.href,
      bodyId: records.length+1,
      delivery:kind==='reference'?window.__BIOLENS_REFERENCE_DELIVERY_BINDINGS__?.forSignal(signal)??null:null,
      aborted: false,
      cancelled: false
    };
    records.push(record);
    signal?.addEventListener('abort', () => {
      record.aborted = true;
    }, {
      once: true
    });
    return record;
  };
  window.fetch = async (raw, options = {}) => {
    const url = new URL(typeof raw === 'string' ? raw : raw.url, location.href);
    if (url.pathname === '/api/region' && url.searchParams.get('purpose') === 'transcript-flank') {
      const start = Number(url.searchParams.get('start')),
        end = Number(url.searchParams.get('end'));
      if (end <= start || end - start > 100000) throw Error('Invalid controlled reference bounds');
      const record = addRecord('reference', url, options.signal);
      const data = {
        genome: 'hg38',
        chrom: 'chr1',
        start,
        end,
        sequence: 'N'.repeat(end - start),
        source: 'UCSC',
        sourceVersion: 'v1',
        tracks: []
      };
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(JSON.stringify(data)));
        },
        cancel() {
          record.cancelled = true;
        }
      });
      return new Response(body, {
        headers: {
          'content-type': 'application/json'
        }
      });
    }
    if (url.pathname !== '/api/track' || url.searchParams.get('delivery') !== 'progressive') return nativeFetch(raw, options);
    const intent = intents.find(value => value.catalogId === url.searchParams.get('id'));
    if (!intent) throw Error('Unrecognized controlled source');
    const record = addRecord('evidence', url, options.signal),
      start = intent.id === 'a' ? 0 : 5,
      end = intent.id === 'a' ? 2020 : 2525;
    const model = {
      schema: 'biolens-transcript-model/1',
      id: 'model-' + intent.id,
      genome: 'hg38',
      chrom: 'chr1',
      strand: '+',
      exons: [{
        start,
        end: 30
      }, {
        start: intent.id === 'a' ? 2000 : 2500,
        end
      }],
      cdsStart: start,
      cdsEnd: end,
      geneticCode: 1,
      sourceVersion: 'v1'
    };
    const feature = {
      id: 'observed-' + intent.id,
      name: 'SIMULATED observed ' + intent.id,
      start,
      end,
      strand: '+',
      details: intent.kind === 'genes' ? {
        transcriptModel: model
      } : {
        fixtureId: intent.id
      }
    };
    const wire = evidenceWireResponse(url.href, {
      sourceVersion: 'v1',
      features: [feature]
    }, {
      sourceTrack: intent.sourceTrack
    });
    const lines = (await wire.text()).trimEnd().split('\n');
    if (lines.length !== 2 || JSON.parse(lines[0]).type !== 'page' || JSON.parse(lines[1]).type !== 'complete') throw Error('Original strict ROOT/terminal serialization changed');
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(lines[0] + '\n'));
      },
      cancel() {
        record.cancelled = true;
      }
    });
    return new Response(body, {
      headers: wire.headers
    });
  };
}

// Actual App paired E/P successor; original E-only test is unchanged.
// Keeps original strict E ROOT serialization, million-base metadata, two layouts,
// original E selection assertions and bounded terminal ledger. Center30 keeps
// actual project20..40 active so transcript flanks are genuinely offscreen.
// Separate editor case accepts only actual UI B overlay event; no state injection.
// Actual App/menu/selection and native browser Response/ReadableStream decoder.
// Track transport is a controlled window.fetch fixture, NOT HTTP/native-network
// broker/provider fairness, native fetch abort, latency, biological validity or
// default-budget proof. Abort is observed; the actual decoder owns cancel/ACK.
for (const layout of ['studio', 'immersive']) for (const editor of [false, true]) test(`${layout}: paired E/P ${editor ? 'editor unrelated overlay' : 'viewer selected model handover'} retains physical reader ownership`, async ({
  page
}, testInfo) => {
  const user = {
      id: 'SIMULATED-selected-viewer-' + layout,
      name: 'SIMULATED selected viewer',
      guest: false
    },
    intents = ['a', 'b'].map(id => ({
      id,
      catalogId: 'catalog-' + id,
      sourceTrack: 'provider-' + id,
      source: 'UCSC',
      assembly: 'hg38',
      kind: editor && id === 'b' ? 'conservation' : 'genes',
      type: editor && id === 'b' ? 'bigWig' : 'bigGenePred',
      label: 'SIMULATED source ' + id
    }));
  const loaded = applyAction(initialState(), {
      id: 'load',
      type: 'load',
      payload: {
        genome: 'hg38',
        chrom: 'chr1',
        start: 20,
        sequence: 'N'.repeat(20),
        source: 'UCSC',
        tracks: []
      }
    }),
    state = {
      ...loaded,
      tracks: editor ? intents.map(intent => ({
        ...intent,
        features: []
      })) : [],
      trackIntents: intents,
      overlays: {
        conservation: true,
        genes: true,
        a: true,
        b: true
      },
      view: {
        ...loaded.view,
        center: 30,
        span: 1024,
        sceneLevel: 'helix',
        camera: null,
        dockOpen: false
      }
    },
    work = {
      id: 'SIMULATED-selected-work-' + layout,
      name: 'SIMULATED read-only selected reserve',
      owner: 'SIMULATED-other-owner',
      members: ['SIMULATED-other-owner', user.id],
      roles: {
        [user.id]: editor ? 'editor' : 'viewer'
      },
      initial: state,
      state,
      revision: 0,
      events: []
    },
    baseline = structuredClone(work),
    writes = [],
    errors = [],
    unknown = [],
    regionReads = [];
  const keep = (rows, value) => {
    expect(rows.length).toBeLessThan(64);
    rows.push(value);
  };
  if(dependencyDiagnostic)await page.addInitScript(()=>{window.__BIOLENS_TRANSCRIPT_DEPENDENCY_DIAGNOSTIC__=true;window.__BIOLENS_TRANSCRIPT_DEPENDENCY_OPERATION__='startup';});
  if(referenceStoreDiagnostic)await page.addInitScript(()=>{window.__BIOLENS_REFERENCE_STORE_DIAGNOSTIC__=true;});
  await page.addInitScript(({
    actor,
    id,
    layout
  }) => {
    localStorage.setItem('biolens:hints-dismissed', '1');
    localStorage.setItem('biolens:resume:' + actor, JSON.stringify({
      workspaceId: id
    }));
    localStorage.setItem('biolens:layout:' + actor, JSON.stringify({
      layout,
      arrangements: {
        studio: {
          dockOpen: false
        },
        immersive: {
          dockOpen: false
        }
      }
    }));
    localStorage.setItem('biolens:automatic-local:v1', JSON.stringify({
      paused: false,
      motifs: false,
      orfs: false,
      guides: false,
      primers: true,
      primerTemplate: 'transcript'
    }));
  }, {
    actor: user.id,
    id: work.id,
    layout
  });
  // Serialize the ORIGINAL strict-wire fixture producers, rather than constructing
  // permissive packets, fake source brands or selected priority keys in the page.
  await page.addInitScript({
    content: `(()=>{const canonicalWireRows=${canonicalWireRows.toString()};const evidenceWireResponse=${evidenceWireResponse.toString()};(${installPairedBodyFixture.toString()})(${JSON.stringify(intents)});})();`
  });
  page.on('pageerror', error => keep(errors, error.message.slice(0, 2000)));
  await page.route('**/api/**', async route => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname;
    if (request.method() !== 'GET') {
      const body = request.postDataJSON();
      keep(writes, {
        path,
        method: request.method(),
        body
      });
      if (editor && request.method() === 'POST' && path === `/api/workspaces/${work.id}/events`) {
        if (writes.length === 1) {
          expect(body.type).toBe('selection');
          expect(body.payload).toEqual({
            start: 0,
            end: 2020,
            name: 'SIMULATED observed a',
            sourceContext: {
              domain: 'reference',
              genome: 'hg38',
              chrom: 'chr1',
              start: 0,
              end: 2020,
              sourceVersion: null,
              inspectionOnly: true
            }
          });
        } else {
          expect(writes.length).toBe(2);
          expect(body.type).toBe('overlay');
          expect(body.payload).toEqual({
            key: 'b',
            enabled: false
          });
        }
        expect(body.revision).toBe(work.revision);
        const event = {
          ...body,
          revision: work.revision + 1,
          userId: user.id,
          userName: user.name,
          time: '2026-10-24T00:00:00.000Z'
        };
        work.state = applyAction(work.state, event);
        work.revision = event.revision;
        work.events.push(event);
        return route.fulfill({
          json: {
            workspace: work,
            event
          }
        });
      }
      return route.fulfill({
        status: 403,
        json: {
          error: 'SIMULATED fixture refuses unrelated mutations'
        }
      });
    }
    let data;
    if (path === '/api/auth/me') data = {
      user
    };else if (path === '/api/workspaces') data = [work];else if (path === `/api/workspaces/${work.id}`) data = work;else if (path === '/api/organisms') data = [{
      id: 'hg38',
      name: 'SIMULATED reference metadata'
    }];else if (path === '/api/genome/hg38/chromosomes') data = [{
      name: 'chr1',
      size: 1000000
    }];else if (path === '/api/genome/hg38/tracks') data = [];else if (path === '/api/genome/hg38/chromosome-overview') data = {
      genome: 'hg38',
      chrom: 'chr1',
      size: 1000000,
      genes: [],
      bins: [],
      representativeLabels: [],
      warnings: ['SIMULATED optional overview']
    };else if (path === '/api/region') {
      const start = Number(url.searchParams.get('start')),
        end = Number(url.searchParams.get('end'));
      keep(regionReads, {
        start,
        end,
        purpose: url.searchParams.get('purpose')
      });
      expect(end - start).toBeLessThanOrEqual(100000);
      data = {
        genome: 'hg38',
        chrom: 'chr1',
        start,
        end,
        sequence: 'N'.repeat(end - start),
        source: 'UCSC',
        sourceVersion: 'v1',
        tracks: []
      };
    } else if (path.endsWith('/computation-policies')) data = {
      policies: [],
      runs: []
    };else if (path.endsWith('/models') || path.includes('/alphafold/')) data = [];else {
      keep(unknown, path);
      return route.fulfill({
        status: 404,
        json: {
          error: 'Undeclared controlled API read'
        }
      });
    }
    return route.fulfill({
      json: data
    });
  });
  const allBodies = () => page.evaluate(() => window.__selectedEvidenceBodies.snapshot()),
    bodies = async () => (await allBodies()).filter(row => row.kind === 'evidence'),
    pBodies = async () => (await allBodies()).filter(row => row.kind === 'reference'),
    command = async label => {
      await page.getByRole('combobox', {
        name: 'Search genome',
        exact: true
      }).focus();
      await page.keyboard.press('Control+k');
      const palette = page.getByRole('dialog', {
        name: 'Command palette',
        exact: true
      });
      await palette.getByRole('searchbox', {
        name: 'Search commands',
        exact: true
      }).fill(label);
      await palette.getByRole('button', {
        name: label,
        exact: true
      }).click();
    },
    select = async id => {
      if(dependencyDiagnostic)await page.evaluate(value=>{window.__BIOLENS_TRANSCRIPT_DEPENDENCY_OPERATION__='select-'+value;},id);
      await command('Accessible feature list');
      const dialog = page.getByRole('dialog', {
        name: 'Genomic evidence records',
        exact: true
      });
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', {
        name: new RegExp('SIMULATED observed ' + id + ' ')
      }).click();
      await expect(dialog).toBeHidden();
    };
  try {
    await page.goto('/');
    await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout', layout);
    await expect.poll(async () => (await bodies()).filter(row => !new URL(row.url).searchParams.has('context')).length).toBe(2);
    await command('Automatic local context');
    const automatic = page.getByRole('region', {
      name: 'Automatic local analysis',
      exact: true
    });
    await expect(automatic).toBeVisible();
    await expect(automatic.getByRole('checkbox', {
      name: 'Pause local refresh',
      exact: true
    })).not.toBeChecked();
    await expect(automatic.getByRole('checkbox', {
      name: 'Primer geometry around exact selection',
      exact: true
    })).toBeChecked();
    await expect(automatic.getByRole('combobox', {
      name: 'Primer template',
      exact: true
    })).toHaveValue('transcript');
    await expect(automatic.getByRole('combobox', {
      name: 'Preferred transcript',
      exact: true
    }).locator('option')).toHaveCount(editor ? 2 : 3);
    await select('a');
    await expect.poll(async () => (await bodies()).filter(row => new URL(row.url).searchParams.get('context') === 'selected-evidence').length).toBe(1);
    let records = await bodies(),
      ordinary = records.filter(row => !new URL(row.url).searchParams.has('context')),
      selected = records.find(row => new URL(row.url).searchParams.get('context') === 'selected-evidence');
    expect(new URL(selected.url).searchParams.get('workspaceId')).toBe(work.id);
    expect(new URL(selected.url).searchParams.get('id')).toBe('catalog-a');
    expect(ordinary.every(row => !row.aborted && !row.cancelled)).toBe(true);
    await expect.poll(async () => (await pBodies()).filter(row => new URL(row.url).searchParams.get('context') === 'transcript-tool').length).toBe(1);
    const pBefore = await pBodies(),
      pOrdinary = pBefore.filter(row => !new URL(row.url).searchParams.has('context')),
      pSelected = pBefore.find(row => new URL(row.url).searchParams.get('context') === 'transcript-tool');
    expect(pOrdinary.length).toBeGreaterThan(0);
    expect(regionReads.some(row => row.start === 0 && row.end === 542 && row.purpose === 'visible-sequence')).toBe(true);
    expect(regionReads.every(row => row.end <= 2000 || row.start >= 2020), 'actual viewport/optional reads must not warm the held A distal exon').toBe(true);
    expect(pOrdinary.some(row => new URL(row.url).searchParams.get('start') === '2000')).toBe(true);
    expect(new URL(pSelected.url).searchParams.get('start')).toBe('2000');
    expect(new URL(pSelected.url).searchParams.get('workspaceId')).toBe(work.id);
    const startupCauses=await page.evaluate(()=>window.__BIOLENS_REFERENCE_STORE_CAUSES__?.snapshot()??null);
    const startupProofs=captureStartupReferenceProofs(pBefore,startupCauses);
    assertReferenceBodyHistory(pBefore,startupProofs,startupCauses);
    if (editor) {
      await expect.poll(() => writes.length).toBe(1);
      expect(work.revision).toBe(baseline.revision + 1);
      expect(work.events).toHaveLength(baseline.events.length + 1);
      expect(work.events.at(-1)).toMatchObject({
        id: writes[0].body.id,
        type: 'selection',
        revision: baseline.revision + 1,
        payload: writes[0].body.payload,
        userId: user.id
      });
      expect(work.state).toEqual(applyAction(baseline.state, work.events.at(-1)));
      const beforeOverlay = structuredClone(work);
      if(dependencyDiagnostic)await page.evaluate(()=>{window.__BIOLENS_TRANSCRIPT_DEPENDENCY_OPERATION__='overlay-b';});
      await command('Scene collection');
      const toggle = page.getByRole('button', {
        name: 'SIMULATED source b',
        exact: true
      });
      await expect(toggle).toHaveAttribute('aria-pressed', 'true');
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-pressed', 'false');
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await expect.poll(() => writes.length).toBe(2);
      expect(writes.map(row => row.body.type)).toEqual(['selection', 'overlay']);
      expect(work.revision).toBe(beforeOverlay.revision + 1);
      expect(work.events).toHaveLength(beforeOverlay.events.length + 1);
      const accepted = work.events.at(-1);
      expect(accepted).toMatchObject({
        id: writes[1].body.id,
        revision: beforeOverlay.revision + 1,
        type: 'overlay',
        payload: {
          key: 'b',
          enabled: false
        },
        userId: user.id
      });
      expect(work.events).toEqual([...beforeOverlay.events, accepted]);
      expect(work.state).toEqual(applyAction(beforeOverlay.state, accepted));
      expect(work.state.sequence).toBe(baseline.state.sequence);
      expect(work.state.reference).toBe(baseline.state.reference);
      expect(work.state.sequenceRevision).toEqual(baseline.state.sequenceRevision);
      const pAfter = await pBodies();
      expect(pAfter).toEqual(pBefore);
      assertReferenceBodyHistory(pAfter,startupProofs,await page.evaluate(()=>window.__BIOLENS_REFERENCE_STORE_CAUSES__?.snapshot()??null));
      expect(errors).toEqual([]);
      expect(unknown).toEqual([]);
      return;
    }
    await select('b');
    await expect.poll(async () => (await bodies()).filter(row => new URL(row.url).searchParams.get('context') === 'selected-evidence').length).toBe(2);
    records = await bodies();
    expect(records.find(row => row.url === selected.url).aborted).toBe(true);
    expect(records.filter(row => !new URL(row.url).searchParams.has('context')).every(row => !row.aborted && !row.cancelled)).toBe(true);
    expect(new URL(records.at(-1).url).searchParams.get('id')).toBe('catalog-b');
    await expect.poll(async () => (await pBodies()).filter(row => new URL(row.url).searchParams.get('context') === 'transcript-tool').length).toBe(2);
    const pAfter = await pBodies();
    expect(pAfter.find(row => row.url === pSelected.url).aborted).toBe(true);
    expect(pAfter.filter(row=>!new URL(row.url).searchParams.has('context')).map(row=>row.bodyId)).toEqual(pOrdinary.map(row=>row.bodyId));
    assertReferenceBodyHistory(pAfter,startupProofs,await page.evaluate(()=>window.__BIOLENS_REFERENCE_STORE_CAUSES__?.snapshot()??null),{selectedAbort:pSelected.bodyId});
    expect(new URL(pAfter.at(-1).url).searchParams.get('workspaceId')).toBe(work.id);
    expect(new URL(pAfter.at(-1).url).searchParams.get('start')).toBe('2500');
    expect(writes).toEqual([]);
    expect(work).toEqual(baseline);
    expect(errors).toEqual([]);
    expect(unknown).toEqual([]);
    await testInfo.attach('selected-body-observations', {
      body: JSON.stringify({
        layout,
        records,
        writes,
        errors,
        unknown,
        qualification: 'Controlled window.fetch real browser streams; no HTTP/provider/latency acceptance'
      }, null, 2),
      contentType: 'application/json'
    });
  } finally {
    const dependencyInputs=dependencyDiagnostic?await page.evaluate(()=>window.__BIOLENS_TRANSCRIPT_DEPENDENCY_INPUTS__?.snapshot()??null).catch(error=>({unavailable:String(error?.message||error).slice(0,1000)})):null;
    const ordinaryInputs=dependencyDiagnostic?await page.evaluate(()=>window.__BIOLENS_ORDINARY_TRANSCRIPT_INPUTS__?.snapshot()??null).catch(error=>({unavailable:String(error?.message||error).slice(0,1000)})):null;
    const referenceStoreCauses=referenceStoreDiagnostic?await page.evaluate(()=>window.__BIOLENS_REFERENCE_STORE_CAUSES__?.snapshot()??null).catch(error=>({unavailable:String(error?.message||error).slice(0,1000)})):null;
    const automaticUI = await page.locator('.automatic-analysis').evaluateAll(nodes => nodes[0]?.textContent?.slice(0, 12000) ?? null).catch(error => ({
      unavailable: String(error?.message || error).slice(0, 1000)
    }));
    const records = await allBodies().catch(error => ({
      unavailable: String(error?.message || error).slice(0, 1000)
    }));
    await testInfo.attach('selected-body-terminal-ledger', {
      body: JSON.stringify({
        layout,
        records,
        writes,
        errors,
        unknown,
        automaticUI,
        regionReads,
        dependencyInputs,
        ordinaryInputs,
        referenceStoreCauses,
        startupCausePolicy:'All history retained; retired startup ordinary body requires exact native-signal winner/task/READY-consumer proof; runtime diagnostics otherwise off.',
        qualification: 'Bounded terminal observations; custom browser stream ACK only, not native fetch abort or HTTP broker proof'
      }, null, 2),
      contentType: 'application/json'
    });
    await page.unroute('**/api/**');
  }
});
