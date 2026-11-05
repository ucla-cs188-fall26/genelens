import fs from "node:fs/promises";

// Reader for UCSC .2bit genome files (https://genome.ucsc.edu/FAQ/FAQformat.html#format7).
// Returns bases exactly as UCSC getData/sequence does: N runs as "N" and
// soft-masked repeats in lowercase.
const SIGNATURE = 0x1a412743, BASES = "TCAG";

export async function openTwoBit(file) {
  const handle = await fs.open(file, "r");
  const read = async (position, length) => {
    const buffer = Buffer.allocUnsafe(length);
    const { bytesRead } = await handle.read(buffer, 0, length, position);
    if (bytesRead !== length) throw Error("Truncated .2bit file.");
    return buffer;
  };
  try {
    const head = await read(0, 16);
    const little = head.readUInt32LE(0) === SIGNATURE;
    if (!little && head.readUInt32BE(0) !== SIGNATURE) throw Error("Not a .2bit file.");
    const u32 = (buffer, offset) => little ? buffer.readUInt32LE(offset) : buffer.readUInt32BE(offset);
    const version = u32(head, 4), count = u32(head, 8);
    if (version > 1) throw Error("Unsupported .2bit version.");
    const offsetSize = version === 1 ? 8 : 4;
    // The index is small (names + offsets); read generously, then grow if needed.
    let indexBytes = await read(16, Math.min(count * 264, (await handle.stat()).size - 16));
    const offsets = new Map();
    for (let i = 0, at = 0; i < count; i++) {
      const size = indexBytes[at], name = indexBytes.toString("latin1", at + 1, at + 1 + size);
      at += 1 + size;
      offsets.set(name, offsetSize === 8 ? Number(little ? indexBytes.readBigUInt64LE(at) : indexBytes.readBigUInt64BE(at)) : u32(indexBytes, at));
      at += offsetSize;
    }
    indexBytes = null;
    const blocks = async position => {
      const count = u32(await read(position, 4), 0), body = count ? await read(position + 4, count * 8) : Buffer.alloc(0);
      const starts = new Uint32Array(count), sizes = new Uint32Array(count);
      for (let i = 0; i < count; i++) { starts[i] = u32(body, i * 4); sizes[i] = u32(body, (count + i) * 4); }
      return { starts, sizes, next: position + 4 + count * 8 };
    };
    const headers = new Map();
    const header = name => {
      if (!headers.has(name)) headers.set(name, (async () => {
        const offset = offsets.get(name);
        if (offset === undefined) return null;
        const size = u32(await read(offset, 4), 0), n = await blocks(offset + 4), mask = await blocks(n.next);
        return { size, n, mask, dna: mask.next + 4 };
      })().catch(error => { headers.delete(name); throw error; }));
      return headers.get(name);
    };
    // Applies every block overlapping [start, end) to the output characters.
    const apply = ({ starts, sizes }, start, end, paint) => {
      let low = 0, high = starts.length;
      while (low < high) { const mid = (low + high) >> 1; if (starts[mid] + sizes[mid] <= start) low = mid + 1; else high = mid; }
      for (let i = low; i < starts.length && starts[i] < end; i++) paint(Math.max(start, starts[i]) - start, Math.min(end, starts[i] + sizes[i]) - start);
    };
    return {
      has: name => offsets.has(name),
      async sequence(name, start, end) {
        const h = await header(name);
        if (!h) throw Object.assign(Error("Chromosome not found in local genome."), { status: 404 });
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start || end > h.size) throw Object.assign(Error("Sequence range is outside the chromosome."), { status: 400 });
        const first = start >> 2, packed = await read(h.dna + first, ((end - 1) >> 2) - first + 1), out = new Uint8Array(end - start);
        for (let position = start; position < end; position++) out[position - start] = BASES.charCodeAt((packed[(position >> 2) - first] >> (6 - 2 * (position & 3))) & 3);
        apply(h.n, start, end, (from, to) => out.fill(78, from, to));
        apply(h.mask, start, end, (from, to) => { for (let i = from; i < to; i++) out[i] |= 32; });
        return Buffer.from(out.buffer, out.byteOffset, out.length).toString("latin1");
      },
      close: () => handle.close(),
    };
  } catch (error) {
    await handle.close();
    throw error;
  }
}
