import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import zlib from "node:zlib";
import {columnsFromSchema} from "./local-annotations.js";
import {printfG} from "./remote-big-file.js";

// UCSC "wig" tables (e.g. phastCons100way) keep a small row index in MySQL and
// the values in a large .wib file of one byte per base. The index is local
// (<dir>/<genome>/<table>.{txt.gz,sql,json}); value bytes are read on demand
// with HTTP range requests from UCSC's download server, so a view costs one
// small read instead of a rate-limited API call. Output mirrors api.genome.ucsc.edu
// getData/track for wig tables: one {chrom,start,end,value} per base, blocks in
// reverse read order with ascending bases inside each block (UCSC builds the
// list head-first), maxItemsOutput counted in read order.
const NO_DATA = 128, MAX_WIG_VALUE = 127, BLOCK_CACHE = 32768;

export async function loadWiggleTable(dir, genome, table, {fetch: fetchImpl = globalThis.fetch} = {}) {
  const base = path.join(dir, genome, table);
  const meta = JSON.parse(await fs.promises.readFile(base + ".json", "utf8"));
  const columns = columnsFromSchema(await fs.promises.readFile(base + ".sql", "utf8")).map(column => column.name);
  const at = name => { const index = columns.indexOf(name); if (index < 0) throw Error(`Local wig table ${table} has no ${name} column.`); return index; };
  const index = {chrom: at("chrom"), start: at("chromStart"), end: at("chromEnd"), span: at("span"), count: at("count"), offset: at("offset"), lower: at("lowerLimit"), range: at("dataRange")};
  if (typeof meta.wibUrl !== "string" || !Number.isSafeInteger(meta.wibSize) || typeof meta.dataTime !== "string" || !Number.isSafeInteger(meta.dataTimeStamp) || !/^wig\b/.test(meta.trackType || "")) throw Error(`Local wig table ${table} metadata is incomplete.`);
  // Typed columns per chromosome, in dump (read) order: ~36 bytes per row.
  const growing = new Map();
  const lines = readline.createInterface({input: fs.createReadStream(base + ".txt.gz").pipe(zlib.createGunzip()), crlfDelay: Infinity});
  for await (const line of lines) {
    if (!line) continue;
    const fields = line.split("\t");
    let entry = growing.get(fields[index.chrom]);
    if (!entry) growing.set(fields[index.chrom], entry = {start: [], end: [], span: [], count: [], offset: [], lower: [], range: []});
    for (const key of ["start", "end", "span", "count", "offset", "lower", "range"]) entry[key].push(Number(fields[index[key]]));
  }
  const byChrom = new Map();
  for (const [chrom, entry] of growing) byChrom.set(chrom, {
    start: Uint32Array.from(entry.start), end: Uint32Array.from(entry.end), span: Uint32Array.from(entry.span), count: Uint32Array.from(entry.count),
    offset: Float64Array.from(entry.offset), lower: Float64Array.from(entry.lower), range: Float64Array.from(entry.range),
  });
  growing.clear();
  const blocks = new Map();
  const remember = (offset, bytes) => { blocks.delete(offset); blocks.set(offset, bytes); while (blocks.size > BLOCK_CACHE) blocks.delete(blocks.keys().next().value); };
  // One range request per run of adjacent blocks; the file must still be the one indexed.
  async function readRun(first, last, signal) {
    const response = await fetchImpl(meta.wibUrl, {headers: {Range: `bytes=${first}-${last - 1}`}, signal});
    const range = response.headers.get("content-range") || "", match = range.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
    if (response.status !== 206 || !match || Number(match[1]) !== first || Number(match[2]) !== last - 1 || Number(match[3]) !== meta.wibSize) {
      try { await response.body?.cancel(); } catch {}
      throw Error(`UCSC wib read failed (HTTP ${response.status} ${range}).`);
    }
    if (meta.wibEtag && response.headers.get("etag") && response.headers.get("etag") !== meta.wibEtag) throw Error("UCSC wib file changed since its index was downloaded.");
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length !== last - first) throw Error("UCSC wib read was truncated.");
    return bytes;
  }
  async function load(rows, entry, signal) {
    const missing = rows.filter(row => !blocks.has(entry.offset[row]));
    const runs = [];
    for (const row of missing) {
      const first = entry.offset[row], last = first + entry.count[row], run = runs.at(-1);
      if (run && run.last === first && last - run.first <= 1 << 20) { run.last = last; run.rows.push(row); }
      else runs.push({first, last, rows: [row]});
    }
    for (let i = 0; i < runs.length; i += 4) await Promise.all(runs.slice(i, i + 4).map(async run => {
      const bytes = await readRun(run.first, run.last, signal);
      for (const row of run.rows) remember(entry.offset[row], bytes.subarray(entry.offset[row] - run.first, entry.offset[row] - run.first + entry.count[row]));
    }));
  }
  return {
    genome, table, meta, rowCount: [...byChrom.values()].reduce((sum, entry) => sum + entry.start.length, 0),
    async query({chrom, start, end, maxItemsOutput, signal}) {
      const entry = byChrom.get(chrom), limit = Number.isSafeInteger(maxItemsOutput) && maxItemsOutput > 0 ? maxItemsOutput : 1000000;
      const candidates = [];
      if (entry) for (let row = 0; row < entry.start.length; row++) if (entry.start[row] < end && entry.end[row] > start) candidates.push(row);
      const groups = [];let items = 0, truncated = false;
      // Reads blocks in order, fetching a few ahead, until the item limit is passed.
      scan: for (let next = 0; next < candidates.length;) {
        const batch = candidates.slice(next, next + Math.max(4, Math.ceil((limit - items) / 1024) + 2));
        await load(batch, entry, signal);
        for (const row of batch) {
          next++;
          const bytes = blocks.get(entry.offset[row]), span = entry.span[row], lower = entry.lower[row], range = entry.range[row], group = [];
          for (let i = 0; i < bytes.length; i++) {
            const position = entry.start[row] + i * span, byte = bytes[i];
            if (byte >= NO_DATA || position + span <= start || position >= end) continue;
            if (items === limit) { truncated = true; break; }
            group.push({chrom, start: position, end: position + span, value: printfG(Math.fround(lower + range * (byte / MAX_WIG_VALUE)))});
            items++;
          }
          if (group.length) groups.push(group);
          if (truncated) break scan;
        }
      }
      const now = new Date(), envelope = {
        downloadTime: now.toISOString().slice(0, 19).replace(/-/g, ":") + "Z",
        downloadTimeStamp: Math.floor(now.getTime() / 1000), genome,
        dataTime: meta.dataTime, dataTimeStamp: meta.dataTimeStamp, trackType: meta.trackType, track: table,
        start, end, chrom, [table]: groups.reverse().flat(),
      };
      if (items) envelope.itemsReturned = items;
      if (truncated) { envelope.maxItemsLimit = true; if (meta.dataDownloadUrl) envelope.dataDownloadUrl = meta.dataDownloadUrl; }
      return envelope;
    },
  };
}
