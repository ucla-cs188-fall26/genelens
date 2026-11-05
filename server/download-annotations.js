#!/usr/bin/env node
// Downloads a UCSC annotation table dump for local serving (server/local-annotations.js).
// Usage: node server/download-annotations.js <genome> <table> [...tables]
// Files go to $BIOLENS_DATA/annotations/<genome>/ (default data/annotations).
import fs from "node:fs/promises";
import path from "node:path";

const [genome, ...tables] = process.argv.slice(2);
if (!/^\w+$/.test(genome || "") || !tables.length || !tables.every(table => /^\w+$/.test(table))) {
  console.error("Usage: node server/download-annotations.js <genome> <table> [...tables]");
  process.exit(2);
}
const dir = path.resolve(process.env.BIOLENS_DATA || "data", "annotations", genome);
await fs.mkdir(dir, {recursive: true});
const fetchOk = async url => { const response = await fetch(url); if (!response.ok) throw Error(`${url}: HTTP ${response.status}`); return response; };
for (const table of tables) {
  const base = `https://hgdownload.soe.ucsc.edu/goldenPath/${genome}/database/${table}`;
  const dump = await fetchOk(base + ".txt.gz"), modified = Date.parse(dump.headers.get("last-modified"));
  const body = Buffer.from(await dump.arrayBuffer()), sql = await (await fetchOk(base + ".sql")).text();
  // One small API read supplies the exact metadata the API reports for this table.
  const api = await (await fetchOk(`https://api.genome.ucsc.edu/getData/track?genome=${genome};track=${table};chrom=chr1;start=0;end=1`)).json();
  if (api.trackType === undefined || api.dataTimeStamp === undefined) throw Error(`${table}: UCSC API returned no table metadata.`);
  if (Number.isFinite(modified) && Math.abs(api.dataTimeStamp * 1000 - modified) > 120000) throw Error(`${table}: the download dump (${new Date(modified).toISOString()}) does not match the API table (${api.dataTime}); try again later.`);
  const meta = {trackType: api.trackType, dataTime: api.dataTime, dataTimeStamp: api.dataTimeStamp, dataDownloadUrl: `http://hgdownload.soe.ucsc.edu/goldenPath/${genome}/database/${table}.txt.gz`, downloadedAt: new Date().toISOString(), bytes: body.length};
  for (const [suffix, content] of [[".txt.gz", body], [".sql", sql], [".json", JSON.stringify(meta, null, 1) + "\n"]]) {
    await fs.writeFile(path.join(dir, table + suffix + ".partial"), content);
  }
  // The .json goes last: a table is only used once its metadata exists.
  for (const suffix of [".txt.gz", ".sql", ".json"]) await fs.rename(path.join(dir, table + suffix + ".partial"), path.join(dir, table + suffix));
  console.log(`${genome}/${table}: ${body.length} bytes, data ${api.dataTime}`);
}
