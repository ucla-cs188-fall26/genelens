#!/usr/bin/env node
// Downloads a UCSC annotation table dump for local serving.
// Usage: node server/download-annotations.js <genome> <table> [...tables]
// Files go to $BIOLENS_DATA/annotations/<genome>/ (default data/annotations).
// Row tables (genePred, bed) are served whole from the dump
// (server/local-annotations.js). For wig tables such as phastCons100way only the
// index is stored; values are range-read from UCSC's .wib file (server/local-wiggle.js).
// A table is kept only if sample windows match the UCSC API exactly.
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import {loadAnnotationTable} from "./local-annotations.js";
import {loadWiggleTable} from "./local-wiggle.js";

const [genome, ...tables] = process.argv.slice(2);
if (!/^\w+$/.test(genome || "") || !tables.length || !tables.every(table => /^\w+$/.test(table))) {
  console.error("Usage: node server/download-annotations.js <genome> <table> [...tables]");
  process.exit(2);
}
// Candidates are staged under annotations/.staging/<genome>/ (ignored by the server) until verified.
const root = path.resolve(process.env.BIOLENS_DATA || "data", "annotations"), dir = path.join(root, genome), stageRoot = path.join(root, ".staging"), stage = path.join(stageRoot, genome);
await fs.mkdir(dir, {recursive: true});
await fs.mkdir(stage, {recursive: true});
const fetchOk = async (url, init) => { const response = await fetch(url, init); if (!response.ok) throw Error(`${url}: HTTP ${response.status}`); return response; };
// UCSC asks API clients for about one request per second.
let lastApi = 0;
async function api(params) {
  await new Promise(resolve => setTimeout(resolve, Math.max(0, lastApi + 1100 - Date.now())));
  lastApi = Date.now();
  return (await fetchOk("https://api.genome.ucsc.edu/getData/track?" + Object.entries(params).map(([key, value]) => key + "=" + encodeURIComponent(value)).join(";"))).json();
}
const comparable = ({downloadTime, downloadTimeStamp, ...rest}) => JSON.stringify(rest);
for (const table of tables) {
  const base = `https://hgdownload.soe.ucsc.edu/goldenPath/${genome}/database/${table}`;
  const body = Buffer.from(await (await fetchOk(base + ".txt.gz")).arrayBuffer()), sql = await (await fetchOk(base + ".sql")).text();
  const lines = zlib.gunzipSync(body).toString("utf8").split("\n").filter(Boolean);
  const columns = sql.match(/^\s+`([^`]+)`/gm).map(column => column.trim().slice(1, -1)), chromAt = columns.indexOf("chrom"), startAt = Math.max(columns.indexOf("txStart"), columns.indexOf("chromStart"));
  const first = lines[0].split("\t"), wibFile = first[columns.indexOf("file")], wiggle = columns.includes("lowerLimit") && /^\/gbdb\/[\w./-]+\.wib$/.test(wibFile || "");
  if (wiggle && !lines.every(line => line.split("\t", columns.indexOf("file") + 1)[columns.indexOf("file")] === wibFile)) throw Error(`${table}: rows use several .wib files; not supported.`);
  // Sample windows spread through the dump; the first also checks truncation.
  const samples = [0.1, 0.5, 0.9].map(fraction => lines[Math.floor(fraction * (lines.length - 1))].split("\t"));
  const windows = samples.map(fields => ({chrom: fields[chromAt], start: Math.max(0, Number(fields[startAt]) - 500), end: Number(fields[startAt]) + 1500}));
  const truncatedApi = await api({genome, track: table, ...windows[0], maxItemsOutput: 1});
  if (truncatedApi.trackType === undefined || truncatedApi.dataTimeStamp === undefined) throw Error(`${table}: UCSC API returned no table metadata.`);
  const meta = {trackType: truncatedApi.trackType, dataTime: truncatedApi.dataTime, dataTimeStamp: truncatedApi.dataTimeStamp, downloadedAt: new Date().toISOString(), bytes: body.length};
  // Truncated responses name a bulk download for row tables; a one-row sample cannot show it.
  if (truncatedApi.dataDownloadUrl) meta.dataDownloadUrl = truncatedApi.dataDownloadUrl;
  else if (!wiggle && !truncatedApi.maxItemsLimit) meta.dataDownloadUrl = `http://hgdownload.soe.ucsc.edu/goldenPath/${genome}/database/${table}.txt.gz`;
  if (wiggle) {
    meta.wibUrl = "https://hgdownload.soe.ucsc.edu" + wibFile;
    const head = await fetchOk(meta.wibUrl, {method: "HEAD"});
    meta.wibSize = Number(head.headers.get("content-length"));
    if (head.headers.get("etag")) meta.wibEtag = head.headers.get("etag");
  }
  for (const [suffix, content] of [[".txt.gz", body], [".sql", sql], [".json", JSON.stringify(meta, null, 1) + "\n"]]) await fs.writeFile(path.join(stage, table + suffix), content);
  const local = await (wiggle ? loadWiggleTable : loadAnnotationTable)(stageRoot, genome, table);
  const checks = [[{...windows[0], maxItemsOutput: 1}, truncatedApi]];
  for (const params of windows) checks.push([params, await api({genome, track: table, ...params})]);
  for (const [params, expected] of checks) {
    const actual = await local.query({...params});
    if (comparable(actual) !== comparable(expected)) throw Error(`${table}: local copy differs from the UCSC API at ${params.chrom}:${params.start}-${params.end}; not installed.`);
  }
  // The .json goes last: a table is only used once its metadata exists.
  for (const suffix of [".txt.gz", ".sql", ".json"]) await fs.rename(path.join(stage, table + suffix), path.join(dir, table + suffix));
  console.log(`${genome}/${table}: ${body.length} bytes${wiggle ? ` (index; values from ${meta.wibUrl})` : ""}, data ${meta.dataTime}, verified on ${checks.length} windows`);
}
await fs.rm(stageRoot, {recursive: true, force: true});
