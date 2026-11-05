import zlib from "node:zlib";

// The number UCSC's printf("%g") prints: 6 significant digits, with exact
// halfway cases rounded to even (C) rather than up (Number#toPrecision).
export function printfG(value) {
  if (!Number.isFinite(value) || value === 0) return value;
  // An exact halfway case rounds to ...5 at 7 digits; anything else needs no check.
  if (Math.abs(value).toExponential(6)[7] !== "5") return Number(value.toPrecision(6));
  const exact = Math.abs(value).toExponential(100), digits = exact.slice(0, 1) + exact.slice(2, 102);
  if (digits[6] !== "5" || /[1-9]/.test(digits.slice(7))) return Number(value.toPrecision(6));
  const rounded = Number(value.toPrecision(6)), truncated = Number((Math.sign(value) * Number(exact.slice(0, 7) + exact.slice(102))).toPrecision(6));
  return Number(digits[5]) % 2 ? rounded : truncated;
}

// Reads UCSC bigWig/bigBed files over HTTP range requests, the way UCSC's own
// tools do: the header, chromosome tree and R-tree index locate the few
// compressed blocks a window needs, and only those bytes are fetched. Rows
// mirror api.genome.ucsc.edu getData/track for big* tracks (kent
// src/hg/hubApi/getData.c): bigWig intervals clipped to the window in file
// order, bigBed rows with autoSql-typed fields, and maxItemsOutput reached
// (item count >= limit) reported as maxItemsLimit.
const BIGWIG = 0x888ffc26, BIGBED = 0x8789f2eb, CHROM_TREE = 0x78ca8c91, CIR_TREE = 0x2468ace0;
const PAGE = 1 << 16, PAGE_CACHE = 1024, MAX_RUN_PAGES = 128, BATCH_BLOCKS = 8;
export const DEFAULT_MAX_ITEMS = 1000000, MAX_ITEMS = 1000000;

// One page cache shared by all open files (64 KB pages, about 64 MB at most).
const pages = new Map();
let fileIds = 0;
const getPage = key => { const page = pages.get(key); if (page) { pages.delete(key); pages.set(key, page); } return page; };
const putPage = (key, page) => { pages.delete(key); pages.set(key, page); while (pages.size > PAGE_CACHE) pages.delete(pages.keys().next().value); };

// A file that changed under its cached header must be reopened, never misread.
export class BigFileChanged extends Error {}

export async function openBigFile(url, {fetch: fetchImpl = globalThis.fetch, signal} = {}) {
  const id = ++fileIds, inflight = new Map();
  let size = null, etag = null;
  async function fetchRun(first, last) {
    const from = first * PAGE, to = (size === null ? (last + 1) * PAGE : Math.min(size, (last + 1) * PAGE)) - 1;
    // Range GETs are idempotent; retry dropped keep-alive connections.
    let response;
    for (let attempt = 0; ; attempt++) {
      try { response = await fetchImpl(url, {headers: {Range: `bytes=${from}-${to}`}, signal: AbortSignal.timeout(20000)}); break; }
      catch (error) { if (attempt >= 2 || error?.name === "TimeoutError") throw error; await new Promise(resolve => setTimeout(resolve, 200 * (attempt + 1))); }
    }
    const range = response.headers.get("content-range") || "", match = range.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
    if (response.status !== 206 || !match || Number(match[1]) !== from) {
      try { await response.body?.cancel(); } catch {}
      throw Error(`Remote big file read failed (HTTP ${response.status} ${range}).`);
    }
    const total = Number(match[3]), tag = response.headers.get("etag");
    if (size === null) { size = total; etag = tag; }
    else if (total !== size || (etag && tag && tag !== etag)) { try { await response.body?.cancel(); } catch {} throw new BigFileChanged("Remote big file changed since it was opened."); }
    const bytes = Buffer.from(await response.arrayBuffer());
    if (Number(match[2]) !== Math.min(to, size - 1) || bytes.length !== Number(match[2]) - from + 1) throw Error("Remote big file read was truncated.");
    const result = [];
    for (let page = first; page <= last; page++) {
      const chunk = bytes.subarray((page - first) * PAGE, (page - first + 1) * PAGE);
      putPage(id + ":" + page, chunk);
      result.push(chunk);
    }
    return result;
  }
  // Missing pages are fetched as contiguous runs; concurrent reads share fetches,
  // so page fetches are not tied to any one caller's abort signal.
  async function read(offset, length, signal) {
    if (length <= 0) return Buffer.alloc(0);
    if (size !== null && offset + length > size) throw Error("Remote big file read past its end.");
    const first = Math.floor(offset / PAGE), last = Math.floor((offset + length - 1) / PAGE), slots = [], runs = [];
    let run = null;
    for (let page = first; page <= last; page++) {
      const known = getPage(id + ":" + page) || inflight.get(page);
      if (known) { slots.push(known); run = null; continue; }
      if (run && page - run.first < MAX_RUN_PAGES) run.last = page;
      else runs.push(run = {first: page, last: page, slot: slots.length});
      slots.push(null);
    }
    for (const {first: from, last: to, slot} of runs) {
      const fetched = fetchRun(from, to);
      fetched.finally(() => { for (let page = from; page <= to; page++) inflight.delete(page); }).catch(() => {});
      for (let page = from; page <= to; page++) {
        const one = fetched.then(result => result[page - from]);
        one.catch(() => {});
        inflight.set(page, one);
        slots[slot + page - from] = one;
      }
    }
    const chunks = await Promise.all(slots);
    if (signal?.aborted) throw signal.reason;
    const joined = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks), at = offset - first * PAGE;
    if (at + length > joined.length) throw Error("Remote big file read past its end.");
    return joined.subarray(at, at + length);
  }

  const header = await read(0, 64, signal), magic = header.readUInt32LE(0);
  if (magic !== BIGWIG && magic !== BIGBED) throw Error("Not a little-endian bigWig or bigBed file.");
  const u64 = at => { const value = header.readBigUInt64LE(at); if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw Error("Big file offset is out of range."); return Number(value); };
  const file = {
    url, type: magic === BIGWIG ? "bigWig" : "bigBed",
    chromTreeOffset: u64(8), indexOffset: u64(24), fieldCount: header.readUInt16LE(32), definedFieldCount: header.readUInt16LE(34),
    autoSqlOffset: u64(36), uncompressBufSize: header.readUInt32LE(52),
  };
  // Chromosome B+ tree: read whole (one entry per sequence) into name -> {id, size}.
  const tree = await read(file.chromTreeOffset, 32, signal);
  if (tree.readUInt32LE(0) !== CHROM_TREE) throw Error("Big file chromosome tree is invalid.");
  const keySize = tree.readUInt32LE(8), chroms = new Map();
  async function chromNode(offset) {
    const head = await read(offset, 4, signal), leaf = head[0], count = head.readUInt16LE(2);
    const body = await read(offset + 4, count * (keySize + 8), signal);
    for (let i = 0; i < count; i++) {
      const at = i * (keySize + 8), end = body.indexOf(0, at), key = body.toString("latin1", at, end >= 0 && end < at + keySize ? end : at + keySize);
      if (leaf) chroms.set(key, {id: body.readUInt32LE(at + keySize), size: body.readUInt32LE(at + keySize + 4)});
      else { const child = body.readBigUInt64LE(at + keySize); await chromNode(Number(child)); }
    }
  }
  await chromNode(file.chromTreeOffset + 32);
  const index = await read(file.indexOffset, 48, signal);
  if (index.readUInt32LE(0) !== CIR_TREE) throw Error("Big file index is invalid.");
  file.columns = file.type === "bigBed" ? await autoSqlColumns(file, (at, length) => read(at, Math.min(length, size - at), signal)) : null;

  const before = (aHi, aLo, bHi, bLo) => aHi < bHi || (aHi === bHi && aLo < bLo);
  // R-tree leaves overlapping the query, in traversal order (UCSC's block order).
  async function overlappingBlocks(chromId, start, end, signal) {
    const blocks = [];
    async function node(offset) {
      const head = await read(offset, 4, signal), leaf = head[0], count = head.readUInt16LE(2), item = leaf ? 32 : 24;
      const body = await read(offset + 4, count * item, signal);
      for (let i = 0; i < count; i++) {
        const at = i * item, startChrom = body.readUInt32LE(at), startBase = body.readUInt32LE(at + 4), endChrom = body.readUInt32LE(at + 8), endBase = body.readUInt32LE(at + 12);
        if (!(before(chromId, start, endChrom, endBase) && before(startChrom, startBase, chromId, end))) continue;
        if (leaf) blocks.push({offset: Number(body.readBigUInt64LE(at + 16)), size: Number(body.readBigUInt64LE(at + 24))});
        else await node(Number(body.readBigUInt64LE(at + 16)));
      }
    }
    await node(file.indexOffset + 48);
    return blocks;
  }
  // Reads a few blocks ahead (adjacent blocks in one request) and decodes in order.
  async function* blockData(blocks, signal) {
    for (let next = 0; next < blocks.length; next += BATCH_BLOCKS) {
      const batch = blocks.slice(next, next + BATCH_BLOCKS), groups = [];
      for (const block of batch) {
        const group = groups.at(-1);
        if (group && group.end === block.offset) { group.end += block.size; group.blocks.push(block); }
        else groups.push({start: block.offset, end: block.offset + block.size, blocks: [block]});
      }
      const buffers = await Promise.all(groups.map(group => read(group.start, group.end - group.start, signal)));
      for (const [i, group] of groups.entries()) for (const block of group.blocks) {
        const raw = buffers[i].subarray(block.offset - group.start, block.offset - group.start + block.size);
        yield file.uncompressBufSize > 0 ? zlib.inflateSync(raw, {maxOutputLength: file.uncompressBufSize}) : raw;
      }
    }
  }

  file.chromSize = chrom => chroms.get(chrom)?.size ?? 0;
  // Returns {chromSize, rows, truncated}, or null when the file lacks the chromosome.
  file.query = async ({chrom, start, end, maxItemsOutput = DEFAULT_MAX_ITEMS, itemRgb, signal}) => {
    const info = chroms.get(chrom);
    if (!info) return null;
    const rows = [];
    if (file.type === "bigWig") {
      for await (const block of blockData(await overlappingBlocks(info.id, start, end, signal), signal)) {
        const type = block[20], step = block.readUInt32LE(12), span = block.readUInt32LE(16), count = block.readUInt16LE(22);
        for (let i = 0, at = 24, position = block.readUInt32LE(4); i < count; i++) {
          let s, e, value;
          if (type === 1) { s = block.readUInt32LE(at); e = block.readUInt32LE(at + 4); value = block.readFloatLE(at + 8); at += 12; }
          else if (type === 2) { s = block.readUInt32LE(at); e = s + span; value = block.readFloatLE(at + 4); at += 8; }
          else if (type === 3) { s = position; e = position + span; value = block.readFloatLE(at); at += 4; position += step; }
          else throw Error("Unknown bigWig section type.");
          s = Math.max(s, start); e = Math.min(e, end);
          if (s >= e) continue;
          rows.push({chrom, start: s, end: e, value: printfG(value)});
          if (rows.length >= maxItemsOutput) return {chromSize: info.size, rows, truncated: true};
        }
      }
      return {chromSize: info.size, rows, truncated: false};
    }
    // bigBed: blocks found with a 1-base pad so zero-length items at the edges count.
    const stringAt8 = file.definedFieldCount > 8 || /^on$/i.test(itemRgb || "");
    const blocks = await overlappingBlocks(info.id, start > 0 ? start - 1 : start, end < 0xffffffff ? end + 1 : end, signal);
    for await (const block of blockData(blocks, signal)) {
      for (let at = 0; at < block.length;) {
        const chromId = block.readUInt32LE(at), s = block.readUInt32LE(at + 4), e = block.readUInt32LE(at + 8), restEnd = block.indexOf(0, at + 12);
        if (restEnd < 0) throw Error("bigBed record is unterminated.");
        const rest = block.toString("utf8", at + 12, restEnd);
        at = restEnd + 1;
        if (chromId !== info.id || !((s < end && e > start) || (s === e && (s === end || e === start)))) continue;
        const words = [chrom, String(s), String(e), ...(rest ? rest.split("\t").slice(0, file.fieldCount - 3) : [])];
        if (words.length !== file.fieldCount) throw Error("bigBed row has fewer fields than its header declares.");
        const row = {};
        file.columns.forEach((column, i) => { row[column.name] = typed(words[i], i === 8 && stringAt8 ? "string" : column.json); });
        rows.push(row);
        if (rows.length >= maxItemsOutput) return {chromSize: info.size, rows, truncated: true};
      }
    }
    return {chromSize: info.size, rows, truncated: false};
  };
  return file;
}

// The API's JSON types: sqlLongLong for int/uint columns, sqlDouble printed %g
// for float columns, text for everything else (lists, char, double, bigint...).
function typed(text, json) {
  if (json === "number") { if (!/^-?\d+$/.test(text)) throw Error(`bigBed integer field holds "${text}".`); return Number(text); }
  if (json === "double") { const value = Number.parseFloat(text); if (!Number.isFinite(value)) throw Error(`bigBed float field holds "${text}".`); return printfG(value); }
  return text;
}

// Column names and JSON types from the file's autoSql (UCSC autoSqlToJsonType of
// asColumnToSqlType: only scalar int/uint are numbers, only scalar float a double).
async function autoSqlColumns(file, read) {
  if (!file.autoSqlOffset) throw Error("bigBed file has no autoSql schema.");
  let text = "";
  for (let at = file.autoSqlOffset; ; ) {
    const chunk = await read(at, PAGE - (at % PAGE)), end = chunk.indexOf(0);
    text += chunk.toString("utf8", 0, end >= 0 ? end : chunk.length);
    if (end >= 0) break;
    at += chunk.length;
    if (!chunk.length || text.length > 1 << 20) throw Error("bigBed autoSql schema is unterminated.");
  }
  // Drop quoted comments and # comments (to end of line, as UCSC's tokenizer does).
  let code = "";
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '"') { const end = text.indexOf('"', i + 1); if (end < 0) throw Error("bigBed autoSql schema has an unterminated quote."); code += " "; i = end; }
    else if (text[i] === "#") { const end = text.indexOf("\n", i); i = end < 0 ? text.length : end - 1; }
    else code += text[i];
  }
  const open = code.search(/\n\s*\(\s*\n/), close = code.lastIndexOf(")");
  if (open < 0 || close < open) throw Error("bigBed autoSql schema is unreadable.");
  const columns = code.slice(code.indexOf("(", open) + 1, close).split(";").map(field => field.trim()).filter(Boolean).map(field => {
    const words = field.match(/\w+/g) || [], type = words[0], name = words.at(-1), array = field.includes("[");
    if (!type || !name || words.length < 2) throw Error(`bigBed autoSql field "${field}" is unreadable.`);
    return {name, json: !array && (type === "int" || type === "uint") ? "number" : !array && type === "float" ? "double" : "string"};
  });
  if (columns.length !== file.fieldCount) throw Error("bigBed autoSql column count differs from the file header.");
  return columns;
}

// The getData/track envelope for one chromosome window of a big* track. `meta`
// holds the table fields UCSC adds for that track (trackType, and for tracks
// backed by a database table dataTime/dataTimeStamp/sqlTable), copied from a
// verified API response.
export async function bigTrackEnvelope(file, meta, {genome, track, chrom, start, end, maxItemsOutput, itemRgb, signal}) {
  const result = await file.query({chrom, start, end, maxItemsOutput, itemRgb, signal});
  if (!result || !result.chromSize) return null;
  const now = new Date(), envelope = {
    downloadTime: now.toISOString().slice(0, 19).replace(/-/g, ":") + "Z",
    downloadTimeStamp: Math.floor(now.getTime() / 1000), genome, ...meta.header, track,
    chrom, chromSize: result.chromSize, bigDataUrl: meta.bigDataUrl,
  };
  if (end > start) { envelope.start = start; envelope.end = end; }
  envelope[track] = result.rows;
  if (result.rows.length) envelope.itemsReturned = result.rows.length;
  if (result.truncated) envelope.maxItemsLimit = true;
  return envelope;
}
