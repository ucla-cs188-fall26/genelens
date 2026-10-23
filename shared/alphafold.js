const alphabets = { dna: /^[ACGT]+$/, rna: /^[ACGU]+$/, protein: /^[ACDEFGHIKLMNPQRSTVWYX]+$/ };

export function normalizeSequence(value, type = "dna") {
  if (typeof value !== "string" || value.length > 250000) throw new Error("Provide a sequence or single-record FASTA, up to 100,000 residues.");
  const lines = value.trim().split(/\r?\n/);
  if (lines.filter(line => line.trim().startsWith("> ") || line.trim().startsWith(">")).length > 1)
    throw new Error("Upload one FASTA record per chain; multiple records are not merged.");
  const sequence = lines.filter(line => !line.trim().startsWith(">")).join("").replace(/\s/g, "").toUpperCase();
  if (!alphabets[type] || !alphabets[type].test(sequence) || sequence.length > 100000)
    throw new Error(type === "dna" ? "AlphaFold3 DNA requires A, C, G and T only (no N), up to 100,000 bases." : `Invalid ${type} sequence; use its standard alphabet, up to 100,000 residues.`);
  return sequence;
}

export function buildAlphaFold3(input = {}) {
  if (!input || typeof input !== "object") throw new Error("Provide an AlphaFold3 job input.");
  const name = String(input.name || "BioLens prediction").trim();
  if (!name || name.length > 120) throw new Error("Job names must contain 1–120 characters.");
  const seed = input.seed === undefined ? 1 : Number(input.seed);
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 2147483647) throw new Error("Seed must be an integer from 0 to 2147483647.");
  if (input.partners !== undefined && (!Array.isArray(input.partners) || input.partners.length > 25)) throw new Error("Provide at most 25 partner chains.");
  const chains = [{ type: input.type || "dna", sequence: input.sequence, id: "A" }, ...(input.partners || [])];
  const ids = new Set();
  const sequences = chains.map((chain, index) => {
    if (!chain || typeof chain !== "object") throw new Error("Each partner must specify a type and sequence.");
    if (index > 0 && chain.type === undefined) throw new Error("Each partner must explicitly specify a type.");
    const id = chain.id || String.fromCharCode(65 + index);
    if (typeof id !== "string" || !/^[A-Z]+$/.test(id) || id.length > 4 || ids.has(id)) throw new Error("Chain IDs must be unique uppercase letters (main chain is A).");
    ids.add(id);
    return { [chain.type]: { id, sequence: normalizeSequence(chain.sequence, chain.type) } };
  });
  if (sequences.reduce((total, chain) => total + Object.values(chain)[0].sequence.length, 0) > 100000) throw new Error("Combined input exceeds 100,000 residues. GPU capacity may be much lower.");
  // Initial dialect is sufficient for unmodified sequence chains and compatible with all native AF3 versions.
  return { name, modelSeeds: [seed], sequences, dialect: "alphafold3", version: 1 };
}

export function safeStructureUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && ["alphafold.ebi.ac.uk", "www.ebi.ac.uk"].includes(url.hostname) ? url.href : null;
  } catch { return null; }
}
