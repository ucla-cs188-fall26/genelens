import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import {promisify} from "node:util";

// Local copies of UCSC annotation tables (hgdownload database dumps), answering
// getData/track queries with the envelope UCSC's API returns: same rows, same
// order (dump order), half-open overlap and maxItemsOutput truncation.
// A table lives in <dir>/<genome>/<table>.{txt.gz,sql,json}; the .json holds the
// UCSC API metadata (dataTime, trackType) captured when it was downloaded.
const gunzip = promisify(zlib.gunzip);
const INTEGER = /^(tiny|small|medium|big)?int\b/i, FLOAT = /^(float|double|decimal)\b/i;

export function columnsFromSchema(sql) {
  const columns = [];
  for (const line of sql.split("\n")) {
    const match = line.match(/^\s+`([^`]+)`\s+(\w+)/);
    if (match) columns.push({name: match[1], type: INTEGER.test(match[2]) ? "integer" : FLOAT.test(match[2]) ? "float" : "string"});
  }
  return columns;
}

export async function loadAnnotationTable(dir, genome, table) {
  const base = path.join(dir, genome, table);
  const [meta, sql, text] = await Promise.all([
    fs.readFile(base + ".json", "utf8").then(JSON.parse),
    fs.readFile(base + ".sql", "utf8"),
    fs.readFile(base + ".txt.gz").then(gunzip).then(buffer => buffer.toString("utf8")),
  ]);
  const columns = columnsFromSchema(sql), find = name => columns.findIndex(column => column.name === name);
  const chromAt = find("chrom"), startAt = Math.max(find("txStart"), find("chromStart")), endAt = Math.max(find("txEnd"), find("chromEnd"));
  if (chromAt < 0 || startAt < 0 || endAt < 0) throw Error(`Local table ${table} has no chrom/start/end columns.`);
  if (typeof meta.trackType !== "string" || typeof meta.dataTime !== "string" || !Number.isSafeInteger(meta.dataTimeStamp)) throw Error(`Local table ${table} metadata is incomplete.`);
  const byChrom = new Map();
  for (const line of text.split("\n")) {
    if (!line) continue;
    const fields = line.split("\t", Math.max(chromAt, startAt, endAt) + 1);
    let entry = byChrom.get(fields[chromAt]);
    if (!entry) byChrom.set(fields[chromAt], entry = {lines: [], starts: [], ends: []});
    entry.lines.push(line); entry.starts.push(Number(fields[startAt])); entry.ends.push(Number(fields[endAt]));
  }
  const row = line => {
    const fields = line.split("\t"), value = {};
    columns.forEach((column, index) => {
      const field = fields[index];
      value[column.name] = field === undefined || field === "\\N" ? null : column.type === "string" ? field : Number(field);
    });
    return value;
  };
  return {
    genome, table, meta, rowCount: [...byChrom.values()].reduce((sum, entry) => sum + entry.lines.length, 0),
    // Mirrors api.genome.ucsc.edu getData/track for this table.
    query({chrom, start, end, maxItemsOutput}) {
      const entry = byChrom.get(chrom), limit = Number.isSafeInteger(maxItemsOutput) && maxItemsOutput > 0 ? maxItemsOutput : 1000000;
      const rows = [];let truncated = false;
      if (entry) for (let i = 0; i < entry.lines.length; i++) {
        if (entry.starts[i] < end && entry.ends[i] > start) {
          if (rows.length === limit) { truncated = true; break; }
          rows.push(row(entry.lines[i]));
        }
      }
      const now = new Date(), envelope = {
        downloadTime: now.toISOString().slice(0, 19).replace(/-/g, ":") + "Z",
        downloadTimeStamp: Math.floor(now.getTime() / 1000), genome,
        dataTime: meta.dataTime, dataTimeStamp: meta.dataTimeStamp, trackType: meta.trackType, track: table,
        start, end, chrom, [table]: rows,
      };
      if (rows.length) envelope.itemsReturned = rows.length;
      if (truncated) { envelope.maxItemsLimit = true; if (meta.dataDownloadUrl) envelope.dataDownloadUrl = meta.dataDownloadUrl; }
      return envelope;
    },
  };
}
