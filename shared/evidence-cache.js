// Bound retained payloads as well as tile count. This is an accounting budget,
// not a claim about browser heap size (objects have engine-specific overhead).
export class EvidenceCache {
  constructor({ maxEntries = 96, maxBytes = 32 * 1024 * 1024 } = {}) {
    if (!Number.isSafeInteger(maxEntries) || maxEntries < 0 || !Number.isSafeInteger(maxBytes) || maxBytes < 0) throw new RangeError('Invalid evidence cache budget');
    this.maxEntries = maxEntries;
    this.maxBytes = maxBytes;
    this.entries = new Map();
    this.bytes = 0;
  }

  get(key) {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  // Presentation may inspect already fetched pages during a viewport render
  // without mutating cache recency before React commits that viewport.
  peek(key) { return this.entries.get(key)?.value; }

  set(key, value) {
    this.delete(key);
    let serialized;
    try { serialized = JSON.stringify(value); } catch { return false; }
    if (serialized === undefined) return false;
    // Include UTF-16 key and serialized data. Live viewport data remains usable
    // even when a single tile is too large to retain in the dormant cache.
    const bytes = 2 * (String(key).length + serialized.length);
    if (!this.maxEntries || bytes > this.maxBytes) return false;
    while (this.entries.size >= this.maxEntries || this.bytes + bytes > this.maxBytes) {
      this.delete(this.entries.keys().next().value);
    }
    this.entries.set(key, { value, bytes });
    this.bytes += bytes;
    return true;
  }

  delete(key) {
    const entry = this.entries.get(key);
    if (!entry) return false;
    this.bytes -= entry.bytes;
    return this.entries.delete(key);
  }

  diagnostics() {
    return { entries: this.entries.size, accountedBytes: this.bytes, maxEntries: this.maxEntries, maxBytes: this.maxBytes };
  }
}
