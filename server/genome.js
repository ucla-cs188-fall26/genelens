import fs from "node:fs/promises";
import {existsSync, readFileSync, readdirSync} from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {referenceSequenceCatalog} from '../shared/reference-sequences.js';
import {selectCoreEvidence} from '../shared/evidence-source-identity.js';
import { completeEvidence } from './evidence-completion.js';
import {createDisposableCacheWrites} from './disposable-cache-writes.js';
import {createProviderStartBroker} from './provider-start-broker.js';
import {trackCompatibility,normalizeEvidence,recordFingerprint} from '../shared/evidence.js';
import {hasDependencyReadContext} from './dependency-read-context.js';
import {openTwoBit} from './two-bit.js';
import {loadAnnotationTable} from './local-annotations.js';
import {loadWiggleTable} from './local-wiggle.js';
import {openBigFile,bigTrackEnvelope,BigFileChanged,DEFAULT_MAX_ITEMS,MAX_ITEMS} from './remote-big-file.js';
const demoPath=new URL('../problems/spec2/fixtures/hbb-hg38-ucsc.json',import.meta.url);
const sha256=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function validateDemonstrationFixture(fixture){
  if(fixture?.schemaVersion!==1||fixture.assembly!=='hg38'||fixture.chrom!=='chr11'||!Number.isSafeInteger(fixture.start)||!Number.isSafeInteger(fixture.end)||fixture.end<=fixture.start||fixture.end-fixture.start>10000)throw new Error('Bundled demonstration identity is invalid.');
  for(const field of ['sequenceResponse','geneResponse','signalResponse'])if(fixture[field]&&sha256(fixture[field])!==fixture.hashes?.[field])throw new Error('Bundled demonstration checksum mismatch.');
  const sequence=fixture.sequenceResponse;
  if(sequence.genome!==fixture.assembly||sequence.chrom!==fixture.chrom||sequence.start!==fixture.start||sequence.end!==fixture.end||typeof sequence.dna!=='string'||sequence.dna.length!==fixture.end-fixture.start||!/^[ACGTN]+$/i.test(sequence.dna))throw new Error('Bundled demonstration sequence does not match its coordinates.');
  const resolved=fixture.resolvedSearch,genes=fixture.geneResponse?.ncbiRefSeqCurated;
  if(!Array.isArray(genes)||!genes.some(gene=>gene.name===resolved?.id&&gene.name2==='HBB'&&gene.chrom===fixture.chrom&&gene.txStart===resolved.start&&gene.txEnd===resolved.end&&gene.txStart>=fixture.start&&gene.txEnd<=fixture.end))throw new Error('Bundled transcript does not match its resolved search result.');
  if(fixture.geneResponse.maxItemsLimit||fixture.signalResponse?.maxItemsLimit)throw new Error('Bundled demonstration is unexpectedly capped.');
  for(const record of fixture.signalResponse?.phastCons100way||[])if(record.chrom!==fixture.chrom||!Number.isSafeInteger(record.start)||!Number.isSafeInteger(record.end)||record.start<fixture.start||record.end>fixture.end||record.end<=record.start||!Number.isFinite(record.value)||record.value<0||record.value>1)throw new Error('Bundled conservation coordinates or probability are invalid.');
  return fixture;
}
let demonstrationCache;
export async function demonstration(){
  if(!demonstrationCache)demonstrationCache=(async()=>{
    try{
      const fixture=validateDemonstrationFixture(JSON.parse(await fs.readFile(demoPath,'utf8')));
      const {assembly:genome,chrom,start,end,retrievedAt:fetchedAt}=fixture;
      const definitions=[{id:'ncbiRefSeqCurated',kind:'genes',type:'genePred',label:'HBB · RefSeq curated',response:fixture.geneResponse},
        ...(fixture.signalResponse?[{id:'phastCons100way',kind:'conservation',type:'bigWig',label:'100-way vertebrate conservation',units:'conservation probability (0–1)',response:fixture.signalResponse}]:[])];
      const tracks=definitions.map(({response,...definition})=>({...definition,source:'UCSC',status:'ready',truncated:false,
        compatibility:{...trackCompatibility(definition),accessible:true,sourceVersion:response.dataTime},
        sourceVersion:response.dataTime,sourceDate:response.dataTime,fetchedAt,
        features:response[definition.id].map(row=>normalizeEvidence(row,{assembly:genome,chrom,track:definition.id,family:definition.kind==='genes'?'gene':'signal',sourceVersion:response.dataTime,fetchedAt,units:definition.units})),
        url:`https://genome.ucsc.edu/cgi-bin/hgTracks?db=${genome}&position=${chrom}%3A${start+1}-${end}&${definition.id}=full`,
        completeness:{complete:true,returned:response[definition.id].length,limitation:null}}));
      return {name:'HBB · verified reference demonstration',genome,chrom,start,end,sequence:fixture.sequenceResponse.dna.toUpperCase(),source:'UCSC',tracks,fetchedAt,representation:'Schematic',
        organism:fixture.organism,assemblyName:fixture.assemblyName,sourceStatus:'Bundled public reference snapshot',
        sourceManifest:{kind:'bundled-reference-demonstration',retrievedAt:fetchedAt,resolvedTranscript:fixture.resolvedSearch,hashAlgorithm:'SHA-256',hashes:fixture.hashes,
          queries:{search:'https://api.genome.ucsc.edu/search?genome=hg38;search=HBB',sequence:`https://api.genome.ucsc.edu/getData/sequence?genome=${genome};chrom=${chrom};start=${start};end=${end}`,genes:`https://api.genome.ucsc.edu/getData/track?genome=${genome};chrom=${chrom};track=ncbiRefSeqCurated;start=${start};end=${end}`,signal:`https://api.genome.ucsc.edu/getData/track?genome=${genome};chrom=${chrom};track=phastCons100way;start=${start};end=${end}`},
          sourceDates:{sequence:fixture.sequenceResponse.downloadTime,genes:fixture.geneResponse.dataTime,signal:fixture.signalResponse?.dataTime||null},
          meaning:'Reference annotation and predicted evolutionary conservation; not patient measurements or molecular structure.'},warnings:[]};
    }catch(error){
      return {name:'Synthetic demonstration · reference snapshot unavailable',genome:'custom',chrom:'synthetic-demo',start:0,end:240,sequence:'ACGT'.repeat(60),source:'SYNTHETIC',tracks:[],representation:'Schematic',sourceStatus:'Synthetic example',sourceManifest:{kind:'synthetic-demonstration',reason:error.message},warnings:['The bundled reference snapshot could not be verified. This is an explicitly synthetic sequence with no biological evidence.']};
    }
  })();
  return structuredClone(await demonstrationCache);
}
export const organisms = [
  {
    id: "hg38",
    name: "Human",
    scientific: "Homo sapiens",
    assembly: "GRCh38",
    defaultChrom: "chr17",
    start: 7668400,
  },
  {
    id: "hg19",
    name: "Human (GRCh37)",
    scientific: "Homo sapiens",
    assembly: "GRCh37",
    defaultChrom: "chr1",
    start: 100000,
  },
  {
    id: "mm39",
    name: "Mouse",
    scientific: "Mus musculus",
    assembly: "GRCm39",
    defaultChrom: "chr11",
    start: 69400000,
  },
  {
    id: "danRer11",
    name: "Zebrafish",
    scientific: "Danio rerio",
    assembly: "GRCz11",
    defaultChrom: "chr1",
    start: 100000,
  },
  {
    id: "dm6",
    name: "Fruit fly",
    scientific: "Drosophila melanogaster",
    assembly: "BDGP6",
    defaultChrom: "chr2L",
    start: 100000,
  },
  {
    id: "sacCer3",
    name: "Yeast",
    scientific: "Saccharomyces cerevisiae",
    assembly: "R64",
    defaultChrom: "chrI",
    start: 10000,
  },
];
const dir = path.resolve(process.env.BIOLENS_DATA || "data", "cache"),
  memory = new Map();
const retrievalTimes = new WeakMap();
// A local UCSC .2bit file (data/genomes/<genome>.2bit, from hgdownload bigZips)
// serves base pairs from disk in milliseconds with the same text UCSC returns.
// Without one, or if a local read fails, sequences come from UCSC as before.
const twoBitDir = path.resolve(process.env.BIOLENS_DATA || "data", "genomes"), twoBits = new Map();
function localGenome(genome) {
  const known = twoBits.get(genome);
  if (known && (known.ready || Date.now() < known.retryAt)) return known.reader;
  // A missing file is looked for again after a minute, so a newly downloaded
  // genome is picked up without a restart.
  const entry = { ready: false, retryAt: Date.now() + 60000, reader: null }, file = path.join(twoBitDir, genome + ".2bit");
  if (existsSync(file)) entry.reader = openTwoBit(file).then(reader => { entry.ready = true; return reader; }, () => null);
  twoBits.set(genome, entry);
  return entry.reader;
}
// Local UCSC annotation table dumps (data/annotations/<genome>/<table>.*, from
// server/download-annotations.js) answer getData/track for those tables in
// milliseconds, with the rows UCSC's API returns; other tracks use the API.
const annotationDir = path.resolve(process.env.BIOLENS_DATA || "data", "annotations"), annotationTables = new Map();
// Index-only wig tables (values read remotely) take seconds to load, so they load
// in the background and the API answers meanwhile; small tables are awaited.
function localAnnotation(genome, table) {
  const key = genome + "/" + table, known = annotationTables.get(key);
  if (known && (known.ready || known.loading || Date.now() < known.retryAt)) return known;
  // A synchronous existence check keeps API-only tracks free of any extra await.
  const entry = { ready: false, loading: false, background: false, retryAt: Date.now() + 60000, table: null }, base = path.join(annotationDir, genome, table);
  if (existsSync(base + ".json")) {
    let wiggle = false;
    try { wiggle = /^wig\b/.test(JSON.parse(readFileSync(base + ".json", "utf8")).trackType || ""); } catch {}
    entry.background = wiggle; entry.loading = true;
    entry.table = (wiggle ? loadWiggleTable : loadAnnotationTable)(annotationDir, genome, table)
      .then(loaded => { entry.ready = true; return loaded; }, error => { console.warn(`Local table ${key} unavailable: ${error.message}`); return null; })
      .finally(() => { entry.loading = false; });
  }
  annotationTables.set(key, entry);
  return entry;
}
export function warmLocalAnnotations() {
  try { for (const genome of readdirSync(annotationDir)) for (const file of readdirSync(path.join(annotationDir, genome))) if (/^\w+\.json$/.test(file) && /^\w+$/.test(genome)) localAnnotation(genome, file.slice(0, -5)); }
  catch {}
}
// Returns null at once when no local table applies; otherwise a promise of the
// envelope, or of null when the API should answer instead.
function localTrackEnvelope(params, signal) {
  const { genome, track, chrom, hubUrl } = params, start = Number(params.start), end = Number(params.end);
  if (hubUrl || ![genome, track, chrom].every(value => typeof value === "string" && /^\w[\w.-]*$/.test(value)) || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start) return null;
  const entry = localAnnotation(genome, track);
  if (!entry.table || entry.background && !entry.ready) return null;
  return entry.table.then(async table => {
    if (!table) return null;
    let envelope;
    try { envelope = await table.query({ chrom, start, end, maxItemsOutput: Number(params.maxItemsOutput), signal }); }
    catch (error) { if (signal?.aborted) throw error; console.warn(`Local table ${genome}/${track} read failed; using the UCSC API: ${error.message}`); return null; }
    retrievalTimes.set(envelope, new Date().toISOString());
    return envelope;
  });
}
// bigWig/bigBed tracks (most of UCSC's catalog) are read straight from UCSC's
// download server with range requests (server/remote-big-file.js), skipping the
// rate-limited API. A track is read this way only after one API response for it
// has been reproduced exactly from the file; the check repeats if the file
// changes, and a track that does not match stays on the API (rechecked weekly).
// Results persist in <cache>/big-tracks.json.
const bigTrackPath = path.join(dir, "big-tracks.json"), BIG_RECHECK = 7 * 86400000, BIG_RETRY = 10 * 60000;
const bigFiles = new Map(), bigChecks = new Map();
let bigTracks = null, bigTrackWrite = Promise.resolve();
function bigTrackRecords() {
  if (!bigTracks) {
    bigTracks = new Map();
    try { for (const [key, record] of Object.entries(JSON.parse(readFileSync(bigTrackPath, "utf8")))) bigTracks.set(key, record); } catch {}
  }
  return bigTracks;
}
function saveBigTracks() {
  const body = JSON.stringify(Object.fromEntries(bigTrackRecords()), null, 1) + "\n", temporary = bigTrackPath + "." + process.pid + ".tmp";
  bigTrackWrite = bigTrackWrite.then(async () => { await fs.mkdir(dir, {recursive: true}); await fs.writeFile(temporary, body); await fs.rename(temporary, bigTrackPath); }).catch(error => console.warn(`Could not save ${bigTrackPath}: ${error.message}`));
}
export const flushBigTrackRecords = () => bigTrackWrite;
function bigFile(bigDataUrl) {
  if (!bigFiles.has(bigDataUrl)) {
    const opened = openBigFile("https://hgdownload.soe.ucsc.edu" + bigDataUrl);
    opened.catch(() => bigFiles.delete(bigDataUrl));
    bigFiles.set(bigDataUrl, opened);
  }
  return bigFiles.get(bigDataUrl);
}
function bigTrackQuery(params) {
  const { genome, track, chrom, hubUrl } = params, start = Number(params.start), end = Number(params.end);
  const maxItemsOutput = params.maxItemsOutput === undefined ? DEFAULT_MAX_ITEMS : Number(params.maxItemsOutput);
  if (hubUrl || ![genome, track, chrom].every(value => typeof value === "string" && /^\w[\w.-]*$/.test(value)) || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start || !Number.isSafeInteger(maxItemsOutput) || maxItemsOutput < 1 || maxItemsOutput > MAX_ITEMS) return null;
  return { key: genome + "/" + track, genome, track, chrom, start, end, maxItemsOutput };
}
// Returns null at once unless the track is verified; otherwise a promise of the
// envelope, or of null when the API should answer instead.
function remoteBigTrackEnvelope(params, signal) {
  const query = bigTrackQuery(params), record = query && bigTrackRecords().get(query.key);
  if (record?.status !== "verified") return null;
  return (async () => {
    try {
      const envelope = await bigTrackEnvelope(await bigFile(record.bigDataUrl), record, { ...query, signal });
      if (envelope) retrievalTimes.set(envelope, new Date().toISOString());
      return envelope;
    } catch (error) {
      if (signal?.aborted) throw error;
      if (error instanceof BigFileChanged) { bigFiles.delete(record.bigDataUrl); bigTrackRecords().delete(query.key); saveBigTracks(); }
      console.warn(`Remote file for ${query.key} unreadable; using the UCSC API: ${error.message}`);
      return null;
    }
  })();
}
// Compares an API response with the same window read from the track's file.
function checkBigTrack(params, response) {
  const query = bigTrackQuery(params);
  if (!query || typeof response?.bigDataUrl !== "string" || !/^\/gbdb\/[\w./-]+\.(bw|bb|bigWig|bigBed)$/i.test(response.bigDataUrl) || !/^big/.test(response.trackType || "")) return;
  const record = bigTrackRecords().get(query.key), now = Date.now();
  if (record?.status === "verified" && record.bigDataUrl === response.bigDataUrl) return;
  if (record?.status === "rejected" && record.bigDataUrl === response.bigDataUrl && now - record.checkedAt < BIG_RECHECK) return;
  if (bigChecks.has(query.key) && (bigChecks.get(query.key) === "running" || now < bigChecks.get(query.key))) return;
  bigChecks.set(query.key, "running");
  const fixed = new Set(["downloadTime", "downloadTimeStamp", "genome", "track", "chrom", "chromSize", "bigDataUrl", "start", "end", "itemsReturned", "maxItemsLimit", "dataDownloadUrl", query.track]);
  const header = Object.fromEntries(Object.entries(response).filter(([key]) => !fixed.has(key)));
  const candidate = { status: "verified", bigDataUrl: response.bigDataUrl, header, checkedAt: now };
  const comparable = ({ downloadTime, downloadTimeStamp, ...rest }) => JSON.stringify(rest);
  (async () => {
    let local;
    try { local = await bigTrackEnvelope(await bigFile(response.bigDataUrl), candidate, query); }
    catch (error) {
      bigFiles.delete(response.bigDataUrl);
      // Unreadable or unsupported files are a mismatch; network trouble is retried later.
      if (/fetch failed|timed out|TimeoutError|HTTP 5\d\d/i.test(error.message || error.name)) { bigChecks.set(query.key, Date.now() + BIG_RETRY); return; }
      local = { error: error.message };
    }
    const matched = local && !local.error && comparable(local) === comparable(response);
    bigTrackRecords().set(query.key, matched ? candidate : { status: "rejected", bigDataUrl: response.bigDataUrl, checkedAt: now, reason: local?.error || "file read differs from the UCSC API" });
    if (!matched) console.warn(`Track ${query.key} stays on the UCSC API: ${local?.error || "its file read differs from the API response"}.`);
    saveBigTracks();
    bigChecks.delete(query.key);
  })().catch(error => { bigChecks.set(query.key, Date.now() + BIG_RETRY); console.warn(`Could not check ${query.key} against its file: ${error.message}`); });
}
export async function localSequence(genome, chrom, start, end) {
  if (typeof genome !== "string" || !/^[A-Za-z0-9][\w-]*$/.test(genome)) return null;
  const pending = localGenome(genome), reader = pending && await pending;
  if (!reader?.has(chrom)) return null;
  try { return await reader.sequence(chrom, start, end); }
  catch { return null; }
}
// UCSC endpoints used here return named-field JSON envelopes. Payload arrays
// belong inside that envelope (tracks/search/schema), never at its root.
const providerEnvelope=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
// Both disk hydration and upstream responses share the same retention bound.
// Replacing a key must not evict an unrelated entry or leave an oversized map.
function remember(key, entry) {
  memory.delete(key);
  memory.set(key, entry);
  while (memory.size > 128) memory.delete(memory.keys().next().value);
}
// On-screen DNA and track tiles (structure/evidence reads come only from the
// current view) may spend up to four saved starts at once; the long-run rate
// stays one start per spacing, as UCSC asks.
const providerBroker=createProviderStartBroker({foregroundBurst:4,burstKinds:['foreground','structure','evidence']});
export const referenceProviderStats=()=>providerBroker.stats();
export const stats = { hits: 0, misses: 0, upstream: 0, cacheWriteFailures:0, cacheWriteDrops:0 };
const cacheWrites=createDisposableCacheWrites({
  write:async(key,payload)=>{await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,key+'.json'),payload);},
  report:kind=>{if(kind==='failed')stats.cacheWriteFailures++;else stats.cacheWriteDrops++;},
});
export const flushReferenceCacheWrites=()=>cacheWrites.idle();
export function genomeId(id) {
  if (!organisms.some((o) => o.id === id))
    throw new Error("Unsupported organism.");
  return id;
}
// A response stream's cancel promise is not guaranteed to settle. Cleanup uses
// the SAME attempt deadline/aggregate cancellation, never a new timeout budget.
function cancelProviderBody(body,signal){
  return new Promise((resolve,reject)=>{
    const finish=(settle,value)=>{signal.removeEventListener('abort',abort);settle(value);};
    const abort=()=>finish(reject,signal.reason||new DOMException('Provider demand was released.','AbortError'));
    if(signal.aborted){abort();return;}
    signal.addEventListener('abort',abort,{once:true});
    Promise.resolve().then(()=>{
      if(signal.aborted)throw signal.reason;
      return body?.cancel();
    }).then(value=>finish(resolve,value),error=>finish(reject,error));
  });
}
// Reference data (getData/*) changes only with UCSC table releases, so cached
// reads stay valid for 30 days; catalogs and search refresh daily.
export async function ucsc(endpoint, params, ttl = endpoint.startsWith("getData/") ? 30 * 86400000 : 86400000, demand = {}) {
  if(demand.signal?.aborted)throw new DOMException('Provider demand was released.','AbortError');
  const localTrack = endpoint === "getData/track" ? localTrackEnvelope(params, demand.signal) ?? remoteBigTrackEnvelope(params, demand.signal) : null;
  if (localTrack) { const local = await localTrack; if (local) { stats.hits++; return local; } }
  const value = await ucscProvider(endpoint, params, ttl, demand);
  if (endpoint === "getData/track") checkBigTrack(params, value);
  return value;
}
async function ucscProvider(endpoint, params, ttl, demand) {
  const url =
      "https://api.genome.ucsc.edu/" +
      endpoint +
      "?" +
      Object.entries(params)
        .map(([k, v]) => k + "=" + encodeURIComponent(v))
        .join(";"),
    key = crypto.createHash("sha256").update(url).digest("hex");
  if (memory.has(key) && Date.now() - memory.get(key).time < ttl) {
    stats.hits++;
    return memory.get(key).value;
  }
  // Reserve the whole acquisition synchronously, including disk lookup. A
  // forced-refresh consumer must share a live job even if disk returns late.
  const lease = providerBroker.acquire({key,principal:demand.principal??'anonymous',kind:demand.kind??'background',signal:demand.signal,isCurrent:demand.isCurrent},async context => {
  const ensureCurrent=()=>{if(!context.isCurrent())throw new DOMException('Provider demand was released.','AbortError');};
  ensureCurrent();
  try {
    const c = JSON.parse(
      await fs.readFile(path.join(dir, key + ".json"), "utf8"),
    );
    ensureCurrent();
    // A coalesced/upstream read may have completed while this disk read was
    // pending. Never overwrite its newer memory identity with disk hydration.
    if(memory.has(key)&&Date.now()-memory.get(key).time<ttl){stats.hits++;return memory.get(key).value;}
    if (providerEnvelope(c.value) && Date.now() - c.time < ttl) {
      retrievalTimes.set(c.value, new Date(c.time).toISOString());
      remember(key, c);
      stats.hits++;
      return c.value;
    }
  } catch {}
  ensureCurrent();
  // Includes a late disk miss after another consumer has delivered and removed
  // its pending job. Nonblocking persistence makes this race observable.
  if(memory.has(key)&&Date.now()-memory.get(key).time<ttl){stats.hits++;return memory.get(key).value;}
  stats.misses++;
  // Serialize request starts, not entire responses. A slow metadata response
  // must not stall sequence delivery while still respecting UCSC spacing.
      let j;
      for(let attempt=0;attempt<3;attempt++){
      const permit=await context.startAttempt();
      try {
      ensureCurrent();
      stats.upstream++;
      let r;
      const signal=AbortSignal.any([AbortSignal.timeout(20000),context.signal]);
      const transportFailure=error=>Object.assign(new Error(`UCSC transport ${signal.aborted||error?.name==='TimeoutError'?'timed out':'failed'}: ${error?.message||'upstream connection unavailable'}`,{cause:error}),{status:signal.aborted||error?.name==='TimeoutError'?504:502});
      try { r = await fetch(url, { signal }); }
      catch (error) { ensureCurrent();if (attempt >= 2) throw transportFailure(error); providerBroker.deferUntil(Date.now() + 2000 * 2 ** attempt); continue; }
      ensureCurrent();
      if([429,500,502,503,504].includes(r.status)){
        const retry=r.headers?.get('retry-after');
        const delay=retry&&Number.isFinite(Number(retry))?Number(retry)*1000:retry?Math.max(0,Date.parse(retry)-Date.now()):2000*2**attempt;
        providerBroker.deferUntil(Date.now()+Math.min(60000,Math.max(1050,Number.isFinite(delay)?delay:2000)));
        if(attempt<2){try{await cancelProviderBody(r.body,signal);}catch{}ensureCurrent();continue;}
      }
      try { j = await r.json(); } catch(error) {
        ensureCurrent();
        // Access/request failures retain their real HTTP classification even
        // when a proxy returns HTML. A broken successful response body is a
        // transport failure only for stream/timeout errors, not JSON syntax.
        if(!r.ok)throw Object.assign(new Error(`UCSC returned a non-JSON response (HTTP ${r.status}); source access may be unavailable.`,{cause:error}),{status:r.status>=400&&r.status<500?r.status:r.status===504?504:502});
        if(error?.name==='TypeError'||error?.name==='TimeoutError'||signal.aborted){
          if(attempt>=2)throw transportFailure(error);
          providerBroker.deferUntil(Date.now()+2000*2**attempt);continue;
        }
        // Nonretryable provider data failure, not an invalid browser request
        // and not a transient gateway status that triggers another tile retry.
        throw Object.assign(new Error(`UCSC returned malformed JSON (HTTP ${r.status}); source data could not be read.`,{cause:error}),{status:422});
      }
      ensureCurrent();
      if (!r.ok || j?.error)
        throw Object.assign(new Error("UCSC: " + (j?.error || r.statusText)),{status:r.status>=400&&r.status<500?r.status:r.status===504?504:502});
      if(!providerEnvelope(j))throw Object.assign(new Error('UCSC returned an invalid JSON envelope; expected an object containing named source fields.'),{status:422});
      break;
      } finally {permit.release();}
      }
      ensureCurrent();
      const c = { time: Date.now(), value: j };
      retrievalTimes.set(j, new Date(c.time).toISOString());
      remember(key, c);
      // Disposable persistence must neither delay nor reject verified reads.
      // This queue is deliberately separate from durable workspace storage.
      cacheWrites.enqueue(key,c);
      return j;
    });
  if(lease.coalesced)stats.hits++;
  try {
    return await lease.ready;
  } finally {
    lease.release();
  }
}
// Catalogs derived from a cached UCSC response are built once per response
// object (every track request looks up its chromosome and catalog entry).
const derivedCatalogs = new WeakMap();
function derivedFrom(response, key, build) {
  let entries = derivedCatalogs.get(response);
  if (!entries) derivedCatalogs.set(response, entries = new Map());
  if (!entries.has(key)) entries.set(key, build());
  return entries.get(key).slice();
}
export async function chromosomes(genome,demand={}) {
  const j = await ucsc("list/chromosomes", { genome: genomeId(genome) },undefined,demand);
  return derivedFrom(j, "chromosomes", () => referenceSequenceCatalog(j.chromosomes));
}
export function hubSource(hubUrl) {
  if(!hubUrl)return {};
  let url;try{url=new URL(hubUrl);}catch{throw Object.assign(new Error('Invalid hub URL.'),{status:400});}
  if(url.protocol!=='https:'||url.username||url.password||url.port||url.hostname==='localhost'||!url.hostname.includes('.')||/^\d+\./.test(url.hostname)||url.hostname.includes(':'))throw Object.assign(new Error('Hub URL must be a public HTTPS URL without credentials or a custom port.'),{status:400});
  return {hubUrl:url.href};
}
export async function catalog(genome, options = {},demand={}) {
  const source=hubSource(options.hubUrl);
  const j = await ucsc("list/tracks", {
    genome: genomeId(genome),
    ...source,
    trackLeavesOnly: 1,
  },undefined,demand);
  if(!j[genome]||typeof j[genome]!=='object'||Array.isArray(j[genome]))throw Object.assign(new Error('Source catalog did not contain the requested assembly; verify the hub assembly mapping.'),{status:404});
  return derivedFrom(j, genome + " " + (source.hubUrl || ""), () => Object.entries(j[genome] || {}).map(([id, v]) => { const compatibility = trackCompatibility(v); return {
    id:source.hubUrl?`hub-${sha256(source.hubUrl).slice(0,12)}.${id}`:id,
    sourceTrack:id,...source,
    label: v.shortLabel,
    description: v.longLabel,
    type: v.type,
    metadata:v,
    units:v.units||'unspecified',
    measurementFamily:v.measurementFamily||null,measurementRole:v.measurementRole||null,
    source:"UCSC",assembly:genome,parent:v.parent||null,sample:v.sample||v.biosample||v.cell||null,
    compatibility,
    displaySemantics:{geometry:compatibility.renderer||'unavailable',units:v.units||'unspecified',baseline:compatibility.renderer==='signal'?0:null,strand:'source strand; unknown remains unspecified',aggregation:compatibility.renderer==='signal'?'signed absolute extremum for geometry; overlap-weighted observed-row mean in density table':'observed overlapping record count',measurementRole:v.measurementRole||'unspecified; annotation scores are not assay measurements'},
  }; }));
}
export async function trackSchema(genome, id, options={},demand={}) {
  const definition=(await catalog(genome,options,demand)).find(track=>track.id===id);
  if(!definition)throw Object.assign(new Error('Track is not present in the selected assembly/hub catalog.'),{status:400});
  const schema=await ucsc('list/schema',{genome:genomeId(genome),track:definition.sourceTrack||id,...hubSource(options.hubUrl)},undefined,demand);
  return {id,assembly:genome,...hubSource(options.hubUrl),schema,fetchedAt:retrievalTimes.get(schema)||null,compatibility:definition.compatibility};
}
export async function defaultTracks(genome,demand={}) {
  return coreTrackPreset(await catalog(genome,{},demand));
}
export function coreTrackPreset(tracks) {
  return selectCoreEvidence(tracks);
}
export function summarizeChromosomeGenes(raw,size,binCount=128){
  const named=new Map();let acceptedRows=0,invalidRows=0,clippedRows=0;
  for(const row of raw){
    if(!row||typeof row!=='object'){invalidRows++;continue;}
    const start=Math.max(0,Number(row.chromStart??row.txStart??row.start)),end=Math.min(size,Number(row.chromEnd??row.txEnd??row.end));
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||end<=start){invalidRows++;continue;}
    acceptedRows++;if(start!==Number(row.chromStart??row.txStart??row.start)||end!==Number(row.chromEnd??row.txEnd??row.end))clippedRows++;
    const name=String(row.name2||row.geneName||row.name||"Unnamed annotation");
    const key=name+":"+(row.strand||".");
    const previous=named.get(key);
    const details={};
    for(const field of ["txStart","txEnd","cdsStart","cdsEnd","chromStart","chromEnd","exonStarts","exonEnds","exonCount","blockStarts","blockSizes","blockCount"]){
      const value=row[field];
      if(typeof value==="number")details[field]=value;
      else if(typeof value==="string")details[field]=value.slice(0,8192);
      else if(Array.isArray(value))details[field]=value.slice(0,512);
    }
    if(previous){
      if(end-start>previous.transcriptLength){previous.details=details;previous.transcriptLength=end-start;}
      previous.start=Math.min(previous.start,start);previous.end=Math.max(previous.end,end);
    }
    else named.set(key,{name,start,end,strand:row.strand||".",details,transcriptLength:end-start});
  }
  const genes=[...named.values()].sort((a,b)=>a.start-b.start);
  const bins=Array.from({length:binCount},(_,index)=>{
    const start=Math.floor(index*size/binCount),end=Math.floor((index+1)*size/binCount);
    const overlaps=genes.filter(gene=>gene.end>start&&gene.start<end);
    const intervals=overlaps.map(gene=>[Math.max(start,gene.start),Math.min(end,gene.end)]).sort((a,b)=>a[0]-b[0]);
    let covered=0,lastStart=-1,lastEnd=-1;
    for(const [a,b] of intervals){if(a>lastEnd){if(lastEnd>=0)covered+=lastEnd-lastStart;lastStart=a;lastEnd=b;}else lastEnd=Math.max(lastEnd,b);}
    if(lastEnd>=0)covered+=lastEnd-lastStart;
    return {start,end,geneCount:overlaps.length,coverage:end>start?covered/(end-start):0};
  });
  const representatives=genes.filter((_,index)=>index%Math.max(1,Math.ceil(genes.length/32))===0).slice(0,32);
  return {bins,genes:genes.slice(0,4000).map(({transcriptLength,...gene})=>gene),representativeLabels:representatives.map(({transcriptLength,...gene})=>gene),geneCount:genes.length,genesTruncated:genes.length>4000,sourceRows:{returned:raw.length,accepted:acceptedRows,invalid:invalidRows,clipped:clippedRows}};
}
export function referenceChromosomeMetadata(result,track,chrom,summary){
  const rowsPresent=Array.isArray(result[track])||Array.isArray(result[track]?.[chrom]);
  const truncated=Boolean(result.maxItemsLimit)||summary.sourceRows.returned>=20000;
  const sourceVersion=typeof result.dataTime==='string'&&result.dataTime.trim()&&result.dataTime.length<=4096?result.dataTime:null;
  const sourceComplete=rowsPresent&&!truncated&&summary.sourceRows.invalid===0&&summary.sourceRows.clipped===0;
  const sourceCompleteness={scope:'current-provider-response',status:!rowsPresent?'unavailable':sourceComplete?'complete':'partial',complete:sourceComplete,responseShapeKnown:rowsPresent,providerLimitReached:truncated,...summary.sourceRows};
  const displayCompleteness={scope:'named-gene-geometry',complete:!summary.genesTruncated,suppliedRegions:summary.geneCount,displayedRegions:summary.genes.length,undisplayedRegions:summary.geneCount-summary.genes.length};
  // UCSC hubApi/getData.c obtains dataTime from sqlTableUpdate; it is not
  // an immutable snapshot identifier or the local request clock.
  return {sourceVersion,versionStatus:sourceVersion?'consistent':'unverified',sourceVersionMeaning:sourceVersion?'Provider-reported UCSC table update time; not an immutable snapshot identifier.':'No provider table update time was supplied.',immutableSnapshot:false,sourceCompleteness,displayCompleteness};
}
export async function chromosomeOverview(genome,chrom,demand={}){
  genomeId(genome);
  const chromosome=(await chromosomes(genome,demand)).find(item=>item.name===chrom);
  if(!chromosome)throw new Error("Chromosome not found.");
  const definition=(await defaultTracks(genome,demand)).find(track=>track.kind==="genes");
  if(!definition){const summary=summarizeChromosomeGenes([],chromosome.size);return {genome,chrom,size:chromosome.size,...summary,...referenceChromosomeMetadata({},null,chrom,summary),truncated:false,source:"UCSC",warnings:["No gene annotation track is available for this assembly."]};}
  const result=await ucsc("getData/track",{genome,chrom,track:definition.id,start:0,end:chromosome.size,maxItemsOutput:20000},undefined,demand);
  const raw=rows(result,definition.id,chrom);
  const truncated=Boolean(result.maxItemsLimit)||raw.length>=20000;
  const summary=summarizeChromosomeGenes(raw,chromosome.size);
  const metadata=referenceChromosomeMetadata(result,definition.id,chrom,summary);
  return {genome,chrom,size:chromosome.size,track:{id:definition.id,label:definition.label},...summary,...metadata,
    truncated:truncated||summary.genesTruncated,source:"UCSC",metric:"Gene colors encode annotated identity; coverage bins describe observed gene spans (not expression or activity)",
    warnings:[...(!metadata.sourceCompleteness.responseShapeKnown?["Gene annotation response did not contain the requested track rows; empty geometry does not establish absent genes."]:[]),...(summary.sourceRows.invalid||summary.sourceRows.clipped?["Some supplied gene rows could not be represented without omission or coordinate clipping; source completeness is partial."]:[]),...(truncated?["Partial annotation: upstream row limit reached; unobserved regions are not evidence of absent genes."]:[]),...(summary.genesTruncated?["Gene interval display capped at 4,000 named regions; coverage bins summarize all returned annotations."]:[])]};
}
function rows(j, id, chrom) {
  const x = j[id];
  return Array.isArray(x) ? x : Array.isArray(x?.[chrom]) ? x[chrom] : [];
}
function normalizedTrackRecords(completed,{genome,chrom,track,definition}){
  const occurrences=new Map(),features=[],rowProvenance=[];
  completed.rows.forEach((r,index)=>{
    const key=recordFingerprint(r),occurrence=occurrences.get(key)||0;occurrences.set(key,occurrence+1);
    const origin=completed.rowProvenance[index],feature=normalizeEvidence(r,{assembly:genome,chrom,track,format:definition.type,fetchedAt:origin.fetchedAt,family:definition.compatibility.renderer,sourceVersion:origin.sourceVersion,sample:definition.sample,units:definition.units},occurrence);
    if(feature){features.push({...feature,provenance:{...feature.provenance,retrievals:origin.retrievals}});rowProvenance.push(origin);}
  });
  return {features,rowProvenance};
}
function immutableTrackProgress(value){
  const copy=structuredClone(value);
  function freeze(node){if(node&&typeof node==='object'){Object.values(node).forEach(freeze);Object.freeze(node);}return node;}
  return freeze(copy);
}
export async function trackData(
  genome,
  chrom,
  start,
  end,
  track,
  kind = "custom",
  options = {},
  demand = {},
) {
  const onProgress=options.onProgress;
  if(onProgress!==undefined&&typeof onProgress!=='function')throw TypeError('Track progress observer must be a function.');
  if(onProgress&&(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>5000000000))throw Object.assign(Error('Progressive track coordinates must be safe ordered source bounds.'),{status:400});
  if (!/^[\w.-]+$/.test(track)) throw new Error("Invalid track.");
  const chromosome = (await chromosomes(genome,demand)).find(item => item.name === chrom);
  if (!chromosome) throw new Error('Chromosome not found.');
  const selectedDependency=hasDependencyReadContext(demand,'selected-evidence');
  if((onProgress||selectedDependency)&&(start>=chromosome.size||end>chromosome.size))throw Object.assign(Error('Progressive track bounds exceed the declared chromosome; exact source coverage is unavailable.'),{status:416});
  end = Math.min(end, chromosome.size);
  const definition=(await catalog(genome, options,demand)).find(item=>item.id===track);
  if(!definition)throw new Error('Track is not present in this assembly catalog.');
  if((onProgress||selectedDependency)&&definition.compatibility.state==='unsupported')throw Object.assign(Error('This source adapter does not support progressive evidence.'),{status:422});
  if(definition.compatibility.state==='unsupported')return {...definition,kind,features:[],status:'unsupported',error:definition.compatibility.failureReason,source:'UCSC'};
  if(start >= end)return {...definition,id:track,kind,features:[],status:'empty',completeness:{complete:true,returned:0},source:'UCSC',bounds:{start,end:Math.max(start,end)}};
  const fetchRows = async (queryStart, queryEnd) => {
  const response = await ucsc("getData/track", {
    genome: genomeId(genome),
    track:definition.sourceTrack||track,
    ...hubSource(options.hubUrl),
    chrom,
    start: queryStart,
    end: queryEnd,
    maxItemsOutput: 5000,
  },undefined,{...demand,kind:queryStart===start&&queryEnd===end?(selectedDependency||definition.compatibility.renderer==='gene'?'structure':'evidence'):'completion'});
  const records = rows(response, definition.sourceTrack||track, chrom);
  return { response, rows: records, fetchedAt:retrievalTimes.get(response)||null,sourceVersion:response.dataTime||definition.compatibility.sourceVersion, truncated: Boolean(response.maxItemsLimit) || records.length >= 5000 };
  };
  const context={genome,chrom,track,definition};
  const authority=onProgress?{source:{assembly:genome,source:'UCSC',hubUrl:definition.hubUrl||null,catalogId:definition.id,sourceTrack:definition.sourceTrack||definition.id,sample:definition.sample??null,snapshotId:null},chrom,start,end,requestedSourceVersion:null}:null;
  const completed=onProgress?await completeEvidence(start,end,fetchRows,0,{signal:demand.signal,onProgress:(page,scope)=>{
    if(page.rows.length>5000)throw Error('Progressive source page row bound exceeded.');
    const mapped=normalizedTrackRecords(page,context);
    return onProgress(immutableTrackProgress({authority,page:{start:scope.start,end:scope.end,depth:scope.depth,features:mapped.features,returnedRows:page.rows.length,mappingIncomplete:mapped.features.length!==page.rows.length,rowProvenance:mapped.rowProvenance,truncated:page.truncated,sourceVersion:page.sourceVersion,fetchedAt:page.fetchedAt}}));
  }}):await completeEvidence(start,end,fetchRows);
  const raw = completed.rows;
  const fetchedAt=completed.fetchedAt,sourceVersion=completed.sourceVersion||'not supplied';
  const {features}=normalizedTrackRecords(completed,context);
  const truncated=completed.truncated;
  return {
    ...definition,
    id: track,
    kind,
    features,
    truncated,
    completionRequests: completed.completionRequests || 1,
    completionError: completed.completionError || null,
    retrievals:completed.retrievals,sourceVersions:completed.sourceVersions,versionStatus:completed.versionStatus,
    status:truncated||raw.length!==features.length?'partial':features.length?'ready':'empty',
    compatibility:{...definition.compatibility,accessible:true,sourceVersion},
    sourceVersion,sourceDate:completed.sourceVersion||null,
    completeness:{complete:!truncated&&raw.length===features.length,returned:raw.length,invalidCoordinates:raw.length-features.length,identity:'content fingerprint plus occurrence; identical source rows have no provider identifier',limitation:truncated?(end-start<=1?'Minimum-width request is still capped; use a supported bulk download.':'Bounded REST result is capped; narrow the interval or use a bulk download.'):raw.length!==features.length?'Some source rows have unmapped coordinates.':null},
    fetchedAt,
    source: "UCSC",
    url: `https://genome.ucsc.edu/cgi-bin/hgTracks?db=${encodeURIComponent(genome)}&position=${encodeURIComponent(chrom+':'+(start+1)+'-'+end)}&${encodeURIComponent(definition.sourceTrack||track)}=full${definition.hubUrl?'&hubUrl='+encodeURIComponent(definition.hubUrl):''}`,
  };
}
export async function region({ genome, chrom, start, end, tracks = true },demand={}) {
  genomeId(genome);
  start = Number(start);
  end = Number(end);
  if (
    !/^[\w.-]+$/.test(chrom) ||
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end <= start ||
    end - start > 100000
  )
    throw new Error("Request a range of 1–100,000 bases.");
  const local = await localSequence(genome, chrom, start, end);
  const j = local !== null ? { dna: local } : await ucsc("getData/sequence", { genome, chrom, start, end },undefined,hasDependencyReadContext(demand,'transcript-tool')?{...demand,kind:'structure'}:demand);
  const optionalDemand={...demand,kind:'background'};
  let defs = [],
    data = [],
    warnings = [];
  if (tracks) {
    try {
      defs = await defaultTracks(genome,optionalDemand);
    } catch (e) {
      warnings.push(e.message);
    }
    const results = await Promise.all(defs.map(async (d) => {
      try {
        return {
          ...d,
          ...(await trackData(genome, chrom, start, end, d.id, d.kind,{},optionalDemand)),
        };
      } catch (e) {
        warnings.push(d.label + ": " + e.message);
        return {...d,features:[],status:'failed',error:e.message,source:'UCSC'};
      }
    }));
    data = results.filter(Boolean);
  }
  return {
    genome,
    chrom,
    start,
    end,
    sequence: j.dna.toUpperCase(),
    source: "UCSC",
    tracks: data,
    warnings,
    fetchedAt: new Date().toISOString(),
  };
}
export async function search(genome, q,demand={}) {
  genomeId(genome);
  if (typeof q !== "string" || !q.trim() || q.length > 100)
    throw new Error("Enter a gene or genomic location.");
  const direct = q.replaceAll(",", "").match(/^(chr[\w]+)(?::(\d+)-(\d+))?$/i);
  if (direct) {
    const cs = await chromosomes(genome,demand),
      c = cs.find((c) => c.name.toLowerCase() === direct[1].toLowerCase());
    if (!c) throw new Error("Chromosome not found.");
    const start = direct[2] ? Number(direct[2]) - 1 : 0,
      end = direct[3] ? Number(direct[3]) : c.size;
    if (start < 0 || end <= start || end > c.size)
      throw new Error("Location is outside this chromosome.");
    return [
      {
        name: c.name,
        chrom: c.name,
        start,
        end,
        description: "Genomic coordinates",
        source: "UCSC chromosome metadata",
      },
    ];
  }
  const j = await ucsc("search", { genome, search: q },undefined,demand);
  const results = [];
  for (const group of j.positionMatches || [])
    for (const m of group.matches || []) {
      const p = m.position?.match(/^(\w+):(\d+)-(\d+)$/);
      if (p)
        results.push({
          name: m.posName,
          description: m.description,
          chrom: p[1],
          start: Number(p[2]) - 1,
          end: Number(p[3]),
          track: group.trackName,
          source: "UCSC",
          id: m.hgFindMatches,
        });
    }
  return results.slice(0, 40);
}
