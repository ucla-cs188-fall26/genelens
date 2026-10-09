import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import {trackCompatibility,normalizeEvidence,recordFingerprint} from '../shared/evidence.js';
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
  memory = new Map(),
  pending = new Map();
let queue = Promise.resolve(), last = 0, backoffUntil = 0;
function pacedStart(){
  const started=queue.catch(()=>{}).then(async()=>{await new Promise(resolve=>setTimeout(resolve,Math.max(0,1050-(Date.now()-last),backoffUntil-Date.now())));last=Date.now();});
  queue=started;return started;
}
export const stats = { hits: 0, misses: 0, upstream: 0 };
export function genomeId(id) {
  if (!organisms.some((o) => o.id === id))
    throw new Error("Unsupported organism.");
  return id;
}
export async function ucsc(endpoint, params, ttl = 86400000) {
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
  try {
    const c = JSON.parse(
      await fs.readFile(path.join(dir, key + ".json"), "utf8"),
    );
    if (Date.now() - c.time < ttl) {
      memory.set(key, c);
      stats.hits++;
      return c.value;
    }
  } catch {}
  if (pending.has(key)) {
    stats.hits++;
    return pending.get(key);
  }
  stats.misses++;
  // Serialize request starts, not entire responses. A slow metadata response
  // must not stall sequence delivery while still respecting UCSC spacing.
  const job = (async () => {
      let j;
      for(let attempt=0;attempt<3;attempt++){
      await pacedStart();
      stats.upstream++;
      const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if([429,503].includes(r.status)){
        const retry=r.headers?.get('retry-after');
        const delay=retry&&Number.isFinite(Number(retry))?Number(retry)*1000:retry?Math.max(0,Date.parse(retry)-Date.now()):2000*2**attempt;
        backoffUntil=Date.now()+Math.min(60000,Math.max(1050,Number.isFinite(delay)?delay:2000));
        if(attempt<2)continue;
      }
      j = await r.json();
      if (!r.ok || j.error)
        throw new Error("UCSC: " + (j.error || r.statusText));
      break;
      }
      const c = { time: Date.now(), value: j };
      if (memory.size >= 128) memory.delete(memory.keys().next().value);
      memory.set(key, c);
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, key + ".json"), JSON.stringify(c));
      return j;
    })();
  pending.set(key, job);
  try {
    return await job;
  } finally {
    pending.delete(key);
  }
}
export async function chromosomes(genome) {
  const j = await ucsc("list/chromosomes", { genome: genomeId(genome) });
  return Object.entries(j.chromosomes || {})
    .filter(([k]) => !k.includes("_"))
    .map(([name, size]) => ({ name, size }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}
export async function catalog(genome) {
  const j = await ucsc("list/tracks", {
    genome: genomeId(genome),
    trackLeavesOnly: 1,
  });
  const all = Object.entries(j[genome] || {}).map(([id, v]) => ({
    id,
    label: v.shortLabel,
    description: v.longLabel,
    type: v.type,
    source:"UCSC",assembly:genome,parent:v.parent||null,sample:v.sample||null,
    compatibility:trackCompatibility(v),
  }));
  return all;
}
export async function defaultTracks(genome) {
  const ts = (await catalog(genome)).filter(t=>t.compatibility.state==='available');
  const find = (kind, re, preferred) => ({
    kind,
    ...(ts.find((t) => t.id === preferred) ||
      ts.find((t) => re.test(t.id + " " + t.description)) ||
      {}),
  });
  return [
    find("genes", /refseq.*curated|ncbiRefSeq|ensGene/i, "ncbiRefSeqCurated"),
    find("acetylation", /h3k27ac/i, "wgEncodeReg4MarkH3k27acAllHeart"),
    find("methylation", /methyl|unmeth/i, "epicV2illuminaMethylation"),
    find("conservation", /phastCons/i, "phastCons100way"),
  ].filter((t) => t.id);
}
export function summarizeChromosomeGenes(raw,size,binCount=128){
  const named=new Map();
  for(const row of raw){
    const start=Math.max(0,Number(row.chromStart??row.txStart??row.start)),end=Math.min(size,Number(row.chromEnd??row.txEnd??row.end));
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)continue;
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
  return {bins,genes:genes.slice(0,4000).map(({transcriptLength,...gene})=>gene),representativeLabels:representatives.map(({transcriptLength,...gene})=>gene),geneCount:genes.length,genesTruncated:genes.length>4000};
}
export async function chromosomeOverview(genome,chrom){
  genomeId(genome);
  const chromosome=(await chromosomes(genome)).find(item=>item.name===chrom);
  if(!chromosome)throw new Error("Chromosome not found.");
  const definition=(await defaultTracks(genome)).find(track=>track.kind==="genes");
  if(!definition)return {genome,chrom,size:chromosome.size,bins:[],genes:[],geneCount:0,truncated:false,source:"UCSC",warnings:["No gene annotation track is available for this assembly."]};
  const result=await ucsc("getData/track",{genome,chrom,track:definition.id,start:0,end:chromosome.size,maxItemsOutput:20000});
  const raw=rows(result,definition.id,chrom);
  const truncated=Boolean(result.maxItemsLimit)||raw.length>=20000;
  const summary=summarizeChromosomeGenes(raw,chromosome.size);
  return {genome,chrom,size:chromosome.size,track:{id:definition.id,label:definition.label},...summary,
    truncated:truncated||summary.genesTruncated,source:"UCSC",metric:"Gene colors encode annotated identity; coverage bins describe observed gene spans (not expression or activity)",
    warnings:[...(truncated?["Partial annotation: upstream row limit reached; unobserved regions are not evidence of absent genes."]:[]),...(summary.genesTruncated?["Gene interval display capped at 4,000 named regions; coverage bins summarize all returned annotations."]:[])]};
}
function rows(j, id, chrom) {
  const x = j[id];
  return Array.isArray(x) ? x : Array.isArray(x?.[chrom]) ? x[chrom] : [];
}
export async function trackData(
  genome,
  chrom,
  start,
  end,
  track,
  kind = "custom",
) {
  if (!/^[\w.-]+$/.test(track)) throw new Error("Invalid track.");
  const definition=(await catalog(genome)).find(item=>item.id===track);
  if(!definition)throw new Error('Track is not present in this assembly catalog.');
  if(definition.compatibility.state==='unsupported')return {...definition,kind,features:[],status:'unsupported',error:definition.compatibility.failureReason,source:'UCSC'};
  const j = await ucsc("getData/track", {
    genome: genomeId(genome),
    track,
    chrom,
    start,
    end,
    maxItemsOutput: 5000,
  });
  const raw = rows(j, track, chrom);
  const occurrences=new Map(),fetchedAt=new Date().toISOString();
  const features = raw.map(r=>{const key=recordFingerprint(r),occurrence=occurrences.get(key)||0;occurrences.set(key,occurrence+1);return normalizeEvidence(r,{assembly:genome,chrom,track,fetchedAt,family:definition.compatibility.renderer,sourceVersion:definition.compatibility.sourceVersion,sample:definition.sample},occurrence);}).filter(Boolean);
  const truncated=Boolean(j.maxItemsLimit)||raw.length>=5000;
  return {
    ...definition,
    id: track,
    kind,
    features,
    truncated,
    status:truncated||raw.length!==features.length?'partial':features.length?'ready':'empty',
    compatibility:{...definition.compatibility,accessible:true},
    completeness:{complete:!truncated&&raw.length===features.length,returned:raw.length,invalidCoordinates:raw.length-features.length,identity:'content fingerprint plus occurrence; identical source rows have no provider identifier',limitation:truncated?(end-start<=1?'Minimum-width request is still capped; use a supported bulk download.':'Bounded REST result is capped; narrow the interval or use a bulk download.'):raw.length!==features.length?'Some source rows have unmapped coordinates.':null},
    fetchedAt,
    source: "UCSC",
    url: `https://genome.ucsc.edu/cgi-bin/hgTracks?db=${genome}&position=${chrom}%3A${start + 1}-${end}&${track}=full`,
  };
}
export async function region({ genome, chrom, start, end, tracks = true }) {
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
  const j = await ucsc("getData/sequence", { genome, chrom, start, end });
  let defs = [],
    data = [],
    warnings = [];
  if (tracks) {
    try {
      defs = await defaultTracks(genome);
    } catch (e) {
      warnings.push(e.message);
    }
    const results = await Promise.all(defs.map(async (d) => {
      try {
        return {
          ...d,
          ...(await trackData(genome, chrom, start, end, d.id, d.kind)),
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
export async function search(genome, q) {
  genomeId(genome);
  if (typeof q !== "string" || !q.trim() || q.length > 100)
    throw new Error("Enter a gene or genomic location.");
  const direct = q.replaceAll(",", "").match(/^(chr[\w]+)(?::(\d+)-(\d+))?$/i);
  if (direct) {
    const cs = await chromosomes(genome),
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
      },
    ];
  }
  const j = await ucsc("search", { genome, search: q });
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
          id: m.hgFindMatches,
        });
    }
  return results.slice(0, 40);
}
