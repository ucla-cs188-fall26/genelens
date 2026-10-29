export const tools = [
  [
    "population-crispr",
    "Population-aware CRISPR",
    "Minimize a guide library meeting the supplied cohort coverage requirement.",
  ],
  [
    "crispr",
    "CRISPR guide selection",
    "Balance editing efficiency, off-target risk and experiment size.",
  ],
  [
    "minimal-guides",
    "Minimal guide set",
    "Cover every target with the fewest guides.",
  ],
  [
    "multiplex-crispr",
    "Multiplex CRISPR",
    "Choose guides without interactions or shared off-targets.",
  ],
  [
    "primer",
    "Primer design",
    "Cover target intervals using compatible primer pairs.",
  ],
  [
    "multiplex-pcr",
    "Multiplex PCR panel",
    "Assign compatible primer pairs to reaction pools.",
  ],
  [
    "codon",
    "Codon optimization",
    "Preserve protein sequence, control GC and avoid motifs.",
  ],
  [
    "assembly",
    "Genome assembly",
    "Find the shortest consistent path through read overlaps.",
  ],
  [
    "haplotype",
    "Haplotype assembly",
    "Phase reads with minimum weighted disagreement.",
  ],
  [
    "breeding",
    "Genetic cross planner",
    "Plan linked-locus crosses toward a target genotype.",
  ],
  [
    "knockout",
    "Gene knockout selection",
    "Choose minimal knockouts for a pathway phenotype.",
  ],
  [
    "metabolic",
    "Metabolic engineering",
    "Maximize the weighted sum of reaction fluxes under stoichiometric constraints.",
  ],
  [
    "sequencing",
    "Sequencing strategy",
    "Allocate sequencing depths within an experiment budget.",
  ],
  [
    "variant-panel",
    "Variant panel selection",
    "Find the minimum SNP panel distinguishing all samples.",
  ],
  [
    "regulatory",
    "Regulatory intervention",
    "Control a regulatory network toward target expression.",
  ],
  ["motif", "Motif detection", "Scan both DNA strands using IUPAC patterns."],
  ['ancestry-classifier','Genetic ancestry classifier','Classify a selected GRCh37 genotype sample against a validated reference-group model; not admixture percentages.'],
  [
    "ancestry",
    "Ancestry estimation",
    "Compare genotype likelihoods against reference populations.",
  ],
];
const candidates = Array.from({ length: 12 }, (_, i) => ({
  id: "guide-" + (i + 1),
  sequence: "ACGTACGTACGTACGTACGT",
  pam: "AGG",
  chrom: "chr17",
  position: 7668400 + i * 120,
  targets: [["TP53", "BRCA1", "MYC"][Math.floor(i / 4)]],
  gc: 0.5,
  efficiency: 0.75 + (i % 4) * 0.05,
  offTarget: 0.01 + (i % 3) * 0.03,
  motifs: [],
}));
const guides = {
  targets: [
    { id: "TP53", coverage: 2 },
    { id: "BRCA1", coverage: 2 },
    { id: "MYC", coverage: 2 },
  ],
  candidates,
  gcMin: 0.4,
  gcMax: 0.6,
  maxOffTarget: 0.2,
  maxGuides: 96,
  spacing: 100,
  lambda: 1,
  gamma: 0.1,
  conflicts: [],
  avoidMotifs: ["homopolymer"],
};
const primers = {
  targets: ["locus-A", "locus-B"],
  candidates: [
    {
      id: "pair-A",
      forward: "TCGGAAGGTCCTCTATCCCT",
      reverse: "TCGCAATGCTCTACCATCTC",
      tm: 60,
      targets: ["locus-A"],
      cost: 2,
    },
    {
      id: "pair-B",
      forward: "TCCCGCCTTTCTAAAATCCG",
      reverse: "AGCAGGTTTGGTTCGTGATG",
      tm: 62,
      targets: ["locus-B"],
      cost: 2,
    },
  ],
  pools: 2,
  tmTolerance: 3,
  requireAll: true,
};
export const examples = {
  "population-crispr": {
    ...guides,
    targets: [{ id: "TP53", coverage: 1 }],
    minEfficiency: 0.5,
    populationCoverage: 0.99,
    individuals: Array.from({ length: 100 }, (_, i) => ({
      id: "person-" + i,
      compatibility: {
        "guide-1": i < 80,
        "guide-2": i >= 70,
        "guide-3": i < 50,
        "guide-4": false,
      },
    })),
    candidates: guides.candidates.slice(0, 4),
  },
  crispr: guides,
  "minimal-guides": guides,
  "multiplex-crispr": { ...guides, conflicts: [["guide-1", "guide-6"]] },
  primer: primers,
  "multiplex-pcr": primers,
  codon: {
    protein: "MALWMRLLPLL",
    frequencies: {
      CTG: 0.4,
      CTC: 0.2,
      TTA: 0.05,
      TTG: 0.1,
      CTA: 0.1,
      CTT: 0.15,
      GCG: 0.4,
      GCC: 0.3,
      GCT: 0.2,
      GCA: 0.1,
    },
    avoidMotifs: ["GAATTC", "TTTT"],
    gcMin: 0.4,
    gcMax: 0.7,
  },
  assembly: {
    reads: ["ACGTTGCA", "TTGCAGGA", "CAGGATTC", "GATTCCGA"],
    minOverlap: 3,
    requireOverlap: true,
  },
  haplotype: {
    loci: 6,
    ploidy: 2,
    reads: ["0011--", "--1100", "1100--", "--0011", "001100", "110011"],
  },
  breeding: {
    parents: [
      { id: "Parent-A", haplotypes: ["111000", "111000"] },
      { id: "Parent-B", haplotypes: ["000111", "000111"] },
    ],
    target: "111111",
    recombination: [0.1, 0.1, 0.25, 0.1, 0.1],
    generations: 3,
    beamWidth: 12,
    draws: 128,
    seed: 42,
    generationWeight: 1,
    crossWeight: 1,
    offspringWeight: 0.01,
  },
  knockout: {
    genes: ["A", "B", "C", "D"],
    pathways: [
      { id: "growth", genes: ["A", "B"], logic: "OR", active: true },
      { id: "byproduct", genes: ["B", "C"], logic: "AND", active: false },
      { id: "product", genes: ["D"], logic: "AND", active: true },
    ],
  },
  metabolic: {
    metabolites: ["substrate", "intermediate"],
    product: "product",
    reactions: [
      { id: "uptake", lower: 0, upper: 10, stoichiometry: { substrate: 1 } },
      {
        id: "convert",
        lower: 0,
        upper: 100,
        stoichiometry: { substrate: -1, intermediate: 1 },
      },
      {
        id: "product",
        lower: 0,
        upper: 100,
        stoichiometry: { intermediate: -1 },
      },
    ],
  },
  sequencing: {
    budget: 10000,
    depths: [
      { depth: 1, costMultiplier: 1 },
      { depth: 5, costMultiplier: 3 },
      { depth: 15, costMultiplier: 6 },
      { depth: 30, costMultiplier: 10 },
    ],
    individuals: Array.from({ length: 8 }, (_, i) => ({
      id: "sample-" + (i + 1),
      cost: 150 + i * 30,
      existingQuality: (i % 3) * 0.1,
      variants: {
        rs1: 0.5 + i * 0.04,
        rs2: 0.8 - i * 0.03,
        rs3: 0.2 + i * 0.05,
      },
    })),
    weights: { rs1: 2, rs2: 1, rs3: 3 },
    relatedness: [["sample-1", "sample-2", 0.95]],
    maxRelatedness: 0.9,
    qualityScale: 10,
  },
  "variant-panel": {
    samples: ["A", "B", "C", "D"],
    snps: [
      { id: "rs1", cost: 1, genotypes: { A: 0, B: 1, C: 0, D: 1 } },
      { id: "rs2", cost: 1, genotypes: { A: 0, B: 0, C: 1, D: 1 } },
      { id: "rs3", cost: 2, genotypes: { A: 0, B: 1, C: 2, D: 2 } },
    ],
    linkageConflicts: [],
  },
  regulatory: {
    nodes: [
      { id: "A", initial: 0, threshold: 1, cost: 1 },
      { id: "B", initial: 0, threshold: 1, cost: 1 },
      { id: "C", initial: 0, threshold: 1, cost: 3, intervenable: false },
    ],
    edges: [
      { from: "A", to: "B", weight: 1 },
      { from: "B", to: "C", weight: 1 },
    ],
    steps: 3,
    target: { C: 1 },
  },
  motif: { sequence: "ACGTACGTGATTACACGTTATAACGT", pattern: "ACGN" },
  ancestry: {
    variants: [
      { id: "rs1", dosage: 2 },
      { id: "rs2", dosage: 0 },
      { id: "rs3", dosage: 1 },
    ],
    populations: [
      { name: "Reference A", frequencies: { rs1: 0.8, rs2: 0.1, rs3: 0.5 } },
      { name: "Reference B", frequencies: { rs1: 0.2, rs2: 0.7, rs3: 0.3 } },
    ],
  },
  'ancestry-classifier':{schema:'biolens-ancestry-classifier-input/1',sample:'',assembly:'hg19',genotypes:[],provenance:{interpretation:'Select a real imported genotype sample and prepare the declared model. This empty configuration is not a synthetic person or ancestry estimate.'}},
};
