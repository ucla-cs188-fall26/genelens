import loadHighs from "highs";
import { dna, reverseComplement } from "../shared/model.js";
import { compatibility } from "./population.js";
import {eligibleCoverGuide} from '../shared/guide-eligibility.js';
import {assertCodonOptimizerEligibility} from '../shared/codon-optimizer-eligibility.js';
let highs;
const number = (x, fallback = 0) => {
  const n = x ?? fallback;
  if (!Number.isFinite(n)) throw new Error("Expected a finite number.");
  return n;
};
const list = (x, name, max = 10000) => {
  if (!Array.isArray(x) || !x.length || x.length > max)
    throw new Error(`${name} must contain 1–${max} entries.`);
  return x;
};
function expr(terms) {
  const t = terms.filter(([c]) => c !== 0);
  return t.length
    ? t
        .map(([c, v], i) => `${c < 0 ? "-" : i ? "+" : ""} ${Math.abs(c)} ${v}`)
        .join(" ")
    : "0 x0";
}
class Model {
  constructor(max = false) {
    this.max = max;
    this.vars = [];
    this.rows = [];
    this.constraints = [];
  }
  variable(cost = 0, lower = 0, upper = 1, integer = true) {
    const v = "x" + this.vars.length;
    this.vars.push({
      v,
      cost: number(cost),
      lower: number(lower),
      upper: number(upper),
      integer,
    });
    return v;
  }
  row(terms, op, rhs) {
    if (!["<=", ">=", "="].includes(op)) throw new Error("Invalid constraint");
    this.rows.push(expr(terms) + " " + op + " " + number(rhs));
    this.constraints.push({ terms, op, rhs });
  }
  async solve() {
    if (!this.vars.length)
      throw new Error("No feasible candidates satisfy the input filters.");
    highs ||= await loadHighs();
    const lp = [
      this.max ? "Maximize" : "Minimize",
      " obj: " + expr(this.vars.map((x) => [x.cost, x.v])),
      "Subject To",
      ...this.rows.map((x, i) => " r" + i + ": " + x),
      "Bounds",
      ...this.vars.map((x) => ` ${x.lower} <= ${x.v} <= ${x.upper}`),
      "Generals",
      this.vars
        .filter((x) => x.integer)
        .map((x) => x.v)
        .join(" "),
      "End",
    ].join("\n");
    const r = highs.solve(lp, {
      output_flag: false,
      time_limit: 25,
      mip_rel_gap: 0,
    });
    const values = Object.fromEntries(
      Object.entries(r.Columns || {}).map(([k, v]) => [k, v.Primal]),
    );
    const feasible =
      ["Optimal", "Time limit reached"].includes(r.Status) &&
      this.vars.every(
        (v) =>
          Number.isFinite(values[v.v]) &&
          values[v.v] >= v.lower - 1e-6 &&
          values[v.v] <= v.upper + 1e-6 &&
          (!v.integer ||
            Math.abs(values[v.v] - Math.round(values[v.v])) < 1e-6),
      ) &&
      this.constraints.every(({ terms, op, rhs }) => {
        const value = terms.reduce((sum, [c, v]) => sum + c * values[v], 0);
        return op === "="
          ? Math.abs(value - rhs) < 1e-5
          : op === "<="
            ? value <= rhs + 1e-5
            : value >= rhs - 1e-5;
      });
    return {
      status: r.Status,
      objective: r.ObjectiveValue,
      values,
      solver: "HiGHS LP / MILP",
      optimal: r.Status === "Optimal",
      feasible,
      model: lp,
    };
  }
}
function selected(items, vars, r) {
  return r.feasible ? items.filter((_, i) => r.values[vars[i]] > 0.5) : [];
}
function ids(items) {
  const seen = new Set();
  for (const i of items) {
    if (typeof i.id !== "string" || !i.id || seen.has(i.id))
      throw new Error("Every candidate needs a unique string id.");
    seen.add(i.id);
  }
}
function targetRequirements(input) {
  const ts = list(input.targets, "targets", 1000);
  return ts.map((t) =>
    typeof t === "string" ? { id: t, coverage: input.coverage ?? 1 } : t,
  );
}
export function discoverGuides(
  sequence,
  offset = 0,
  target = "region",
  chrom = "custom",
) {
  sequence = dna(sequence);
  const counts = new Map();
  for (let i = 0; i + 20 <= sequence.length; i++) {
    const s = sequence.slice(i, i + 20);
    counts.set(s, (counts.get(s) || 0) + 1);
  }
  const guides = [];
  for (const strand of ["+", "-"]) {
    const seq = strand === "+" ? sequence : reverseComplement(sequence);
    for (let i = 0; i + 23 <= seq.length; i++) {
      const s = seq.slice(i, i + 20),
        pam = seq.slice(i + 20, i + 23);
      if (!/^[ACGT]GG$/.test(pam) || /[^ACGT]/.test(s)) continue;
      const gc = (s.match(/[GC]/g) || []).length / 20;
      const rc = reverseComplement(s),
        count = (counts.get(s) || 0) + (rc === s ? 0 : counts.get(rc) || 0);
      guides.push({
        id: `g${guides.length + 1}`,
        sequence: s,
        pam,
        strand,
        position: offset + (strand === "+" ? i : sequence.length - i - 23),
        nuclease: 'SpCas9',
        pamRule: 'NGG',
        positionMeaning: 'site-start',
        guideInterval: strand === '+' ? {start:offset+i,end:offset+i+20} : {start:offset+sequence.length-i-20,end:offset+sequence.length-i},
        pamInterval: strand === '+' ? {start:offset+i+20,end:offset+i+23} : {start:offset+sequence.length-i-23,end:offset+sequence.length-i-20},
        chrom,
        targets: [target],
        gc,
        efficiency: Math.max(
          0,
          1 - Math.abs(gc - 0.5) * 2 - (s.includes("TTTT") ? 0.3 : 0),
        ),
        offTarget: Math.min(1, Math.max(0, count - 1) * 0.25),
        localMatches: count,
        localUnique: count === 1,
        genomeWideUniqueness: "unknown",
        motifs: /TTTT|AAAA/.test(s) ? ["homopolymer"] : [],
      });
    }
  }
  return guides;
}
async function cover(input, kind) {
  const guides = list(input.candidates, "candidates");
  ids(guides);
  const targets = targetRequirements(input),
    m = new Model(kind === "crispr" || kind === "multiplex-crispr");
  const candidates = guides.filter(g=>eligibleCoverGuide(g,input,kind));
  const vars = candidates.map((g) =>
    m.variable(
      m.max
        ? number(g.efficiency, 1) -
            number(input.lambda, 1) * number(g.offTarget) -
            number(input.gamma, 0.1)
        : 1,
    ),
  );
  for (const t of targets) {
    const k = number(t.coverage, 1);
    if (!Number.isInteger(k) || k < 1)
      throw new Error("Coverage must be a positive integer.");
    m.row(
      candidates.flatMap((g, i) =>
        (g.targets || []).includes(t.id) ? [[1, vars[i]]] : [],
      ),
      ">=",
      k,
    );
  }
  m.row(
    vars.map((v) => [1, v]),
    "<=",
    number(input.maxGuides, 96),
  );
  const pairs = new Set();
  const add = (i, j) => {
    if (i !== j) pairs.add(`${Math.min(i, j)},${Math.max(i, j)}`);
  };
  const index = new Map(candidates.map((g, i) => [g.id, i]));
  for (const [a, b] of input.conflicts || []) {
    if (index.has(a) && index.has(b)) add(index.get(a), index.get(b));
  }
  const spacing = number(input.spacing, 100);
  const sorted = candidates
    .map((g, i) => ({ ...g, index: i }))
    .filter((g) => Number.isFinite(g.position))
    .sort(
      (a, b) =>
        String(a.chrom || "").localeCompare(String(b.chrom || "")) ||
        a.position - b.position,
    );
  for (let i = 0; i < sorted.length; i++)
    for (
      let j = i + 1;
      j < sorted.length &&
      sorted[j].chrom === sorted[i].chrom &&
      sorted[j].position - sorted[i].position < spacing;
      j++
    )
      add(sorted[i].index, sorted[j].index);
  if (kind === "multiplex-crispr" || kind === "population-crispr") {
    const byOff = new Map();
    candidates.forEach((g, i) =>
      (g.offTargets || []).forEach((o) => {
        for (const j of byOff.get(o) || []) add(i, j);
        byOff.set(o, [...(byOff.get(o) || []), i]);
      }),
    );
  }
  for (const p of pairs) {
    const [i, j] = p.split(",").map(Number);
    m.row(
      [
        [1, vars[i]],
        [1, vars[j]],
      ],
      "<=",
      1,
    );
  }
  let population = null;
  if (kind === "population-crispr") {
    const people = list(input.individuals, "individuals", 10000);
    ids(people);
    const fraction = number(input.populationCoverage, 0.99);
    if (fraction <= 0 || fraction > 1)
      throw new Error(
        "Population coverage must be greater than zero and at most one.",
      );
    const matrix = people.map((person) =>
      candidates.map((g) =>
        compatibility(g, person, number(input.minEfficiency, 0.5)),
      ),
    );
    const usable = people.map(() => m.variable(0));
    people.forEach((person, p) =>
      targets.forEach((t) =>
        m.row(
          [
            ...candidates.flatMap((g, i) =>
              matrix[p][i] && (g.targets || []).includes(t.id)
                ? [[1, vars[i]]]
                : [],
            ),
            [-number(t.coverage, 1), usable[p]],
          ],
          ">=",
          0,
        ),
      ),
    );
    const totalWeight = people.reduce((sum, p) => sum + number(p.weight, 1), 0);
    if (totalWeight <= 0 || people.some((p) => number(p.weight, 1) <= 0))
      throw new Error("Population weights must be positive.");
    m.row(
      people.map((p, i) => [number(p.weight, 1), usable[i]]),
      ">=",
      fraction * totalWeight,
    );
    population = { people, matrix, fraction, totalWeight };
  }
  const r = await m.solve(),
    chosen = selected(candidates, vars, r);
  let populationResult = {};
  if (population) {
    const covered = population.people.filter((p, i) =>
      targets.every(
        (t) =>
          chosen.filter(
            (g) =>
              population.matrix[i][candidates.indexOf(g)] &&
              g.targets.includes(t.id),
          ).length >= number(t.coverage, 1),
      ),
    );
    populationResult = {
      populationCoverage:
        covered.reduce((sum, p) => sum + number(p.weight, 1), 0) /
        population.totalWeight,
      requiredPopulationCoverage: population.fraction,
      coveredIndividuals: covered.map((p) => p.id),
      uncoveredIndividuals: population.people
        .filter((p) => !covered.includes(p))
        .map((p) => p.id),
    };
  }
  return {
    ...r,
    ...populationResult,
    selected: chosen,
    coverage: Object.fromEntries(
      targets.map((t) => [
        t.id,
        {
          required: t.coverage ?? 1,
          actual: chosen.filter((g) => g.targets.includes(t.id)).length,
        },
      ]),
    ),
    excluded: guides.length - candidates.length,
    assumptions:
      "Scores are user supplied or local sequence heuristics. Explicitly nonunique guides and guides with multiple supplied local matches are excluded. Unknown uniqueness is accepted unless requireGenomeWideUnique is true, which requires genomeWideUnique:true. Local uniqueness is not a genome-wide off-target assessment.",
  };
}
const populationGuides = (input) => cover(input, "population-crispr");
const tm = (s) =>
  2 * (s.match(/[AT]/g) || []).length + 4 * (s.match(/[GC]/g) || []).length;
function dimer(a, b) {
  const rev = reverseComplement(b);
  for (let i = 0; i + 4 <= a.length; i++)
    if (rev.includes(a.slice(i, i + 4))) return true;
  return false;
}
export function primerCandidates(input) {
  const s = dna(input.sequence),
    l = number(input.length, 20),
    ampMin = number(input.ampliconMin, 70),
    ampMax = number(input.ampliconMax, 180),
    step = number(input.step, 5);
  if (l < 12 || l > 35) throw new Error("Primer length must be 12–35.");
  if (!Number.isSafeInteger(step) || step <= 0)
    throw new Error('Primer step must be a positive safe integer.');
  if (![ampMin,ampMax].every(value=>Number.isSafeInteger(value)&&value>=0))
    throw new Error('Amplicon bounds must be nonnegative safe integers.');
  const primers = [];
  for (let i = 0; i + l < s.length; i += step) {
    const f = s.slice(i, i + l);
    for (
      let j = i + ampMin - l;
      j + l <= Math.min(s.length, i + ampMax);
      j += 10
    ) {
      const r = reverseComplement(s.slice(j, j + l)),
        gc = (x) => (x.match(/[GC]/g) || []).length / x.length;
      if (
        [f, r].some(
          (x) =>
            x.includes("N") ||
            gc(x) < number(input.gcMin, 0.35) ||
            gc(x) > number(input.gcMax, 0.65) ||
            tm(x) < number(input.tmMin, 50) ||
            tm(x) > number(input.tmMax, 70),
        ) ||
        Math.abs(tm(f) - tm(r)) > number(input.tmTolerance, 4) ||
        dimer(f, r)
      )
        continue;
      const targets = (
        input.targets || [{ id: "region", start: 0, end: s.length }]
      )
        .filter((t) => i <= t.start && j + l >= t.end)
        .map((t) => t.id);
      if (targets.length)
        primers.push({
          id: "p" + primers.length,
          forward: f,
          reverse: r,
          start: i,
          end: j + l,
          tm: (tm(f) + tm(r)) / 2,
          targets,
          cost: 2,
        });
      if (primers.length >= 500) break;
    }
    if (primers.length >= 500) break;
  }
  return primers;
}
async function primers(input, multiplex) {
  const all = list(
    input.candidates || primerCandidates(input),
    "primer candidates",
    1000,
  );
  ids(all);
  const ps = all.map(p=>({
    ...p,
    forward:dna(p.forward),
    reverse:dna(p.reverse),
    tm:(tm(dna(p.forward))+tm(dna(p.reverse)))/2,
    forwardTm:tm(dna(p.forward)),
    reverseTm:tm(dna(p.reverse)),
  })).filter((p) => {
    const forward = dna(p.forward),
      reverse = dna(p.reverse),
      length = number(p.end, 0) - number(p.start, 0);
    const valid = (s) => {
      const gc = (s.match(/[GC]/g) || []).length / s.length;
      return (
        !s.includes("N") &&
        gc >= number(input.gcMin, 0.35) &&
        gc <= number(input.gcMax, 0.65) &&
        tm(s) >= number(input.tmMin, 50) &&
        tm(s) <= number(input.tmMax, 70) &&
        !(input.avoidMotifs || []).some((m) => s.includes(m))
      );
    };
    return (
      valid(forward) &&
      valid(reverse) &&
      Math.abs(tm(forward) - tm(reverse)) <= number(input.tmTolerance, 4) &&
      !dimer(forward, reverse) &&
      (input.avoidSelfDimers === false ||
        (!dimer(forward, forward) && !dimer(reverse, reverse))) &&
      (input.ampliconMin === undefined || length >= input.ampliconMin) &&
      (input.ampliconMax === undefined || length <= input.ampliconMax)
    );
  });
  const targets = targetRequirements(input),
    m = new Model(multiplex),
    vars = ps.map((p) =>
      m.variable(multiplex
        ? number(p.value, 1) * new Set(p.targets.filter(id=>targets.some(t=>t.id===id))).size
        : number(p.cost, 1)),
    );
  const pools = number(input.pools, 1);
  if (!Number.isInteger(pools) || pools < 1 || pools > 12)
    throw new Error("Pools must be 1–12.");
  let assignments = [];
  if (multiplex) {
    assignments = ps.map((p, i) =>
      Array.from({ length: pools }, () => m.variable(0)),
    );
    ps.forEach((p, i) =>
      m.row([[1, vars[i]], ...assignments[i].map((v) => [-1, v])], "=", 0),
    );
    for (let i = 0; i < ps.length; i++)
      for (let j = i + 1; j < ps.length; j++) {
        const a = ps[i],
          b = ps[j];
        const conflict =
          Math.max(a.forwardTm,a.reverseTm,b.forwardTm,b.reverseTm) -
            Math.min(a.forwardTm,a.reverseTm,b.forwardTm,b.reverseTm) >
            number(input.tmTolerance, 3) ||
          [a.forward, a.reverse].some((x) =>
            [b.forward, b.reverse].some((y) => dimer(x, y)),
          ) ||
          (input.conflicts || []).some(
            (p) => p.includes(a.id) && p.includes(b.id),
          );
        if (conflict)
          for (let k = 0; k < pools; k++)
            m.row(
              [
                [1, assignments[i][k]],
                [1, assignments[j][k]],
              ],
              "<=",
              1,
            );
      }
  }
  for (const t of targets)
    m.row(
      ps.flatMap((p, i) => (p.targets.includes(t.id) ? [[1, vars[i]]] : [])),
      multiplex ? "<=" : ">=",
      multiplex ? 1 : number(t.coverage, 1),
    );
  if (multiplex && input.requireAll)
    for (const t of targets)
      m.row(
        ps.flatMap((p, i) => (p.targets.includes(t.id) ? [[1, vars[i]]] : [])),
        ">=",
        1,
      );
  if (input.maxCost !== undefined)
    m.row(
      ps.map((p, i) => [number(p.cost, 1), vars[i]]),
      "<=",
      input.maxCost,
    );
  const r = await m.solve();
  return {
    ...r,
    selected: selected(ps, vars, r).map((p) => ({
      ...p,
      pool: multiplex
        ? assignments[ps.indexOf(p)].findIndex((v) => r.values[v] > 0.5) + 1
        : 1,
    })),
    assumptions:
      (multiplex
        ? "Multiplex objective counts distinct requested loci covered (optionally weighted by candidate value); at most one selected pair covers each requested locus, preventing double-counting. Every primer in a shared pool must lie within tmTolerance of every other primer. "
        : "Minimize selected primer-pair cost while meeting required locus coverage. ") +
      "Wallace melting-temperature estimate computed from supplied forward/reverse sequences; supplied tm metadata cannot override this estimate. Conservative 4-base complement dimer screen. Supply experimentally calibrated candidates for research evaluation.",
  };
}
async function sequencing(input) {
  const supplied=(map,key)=>map!=null&&Object.hasOwn(map,key)?map[key]:undefined;
  const candidates = list(input.individuals, "individuals", 1000),
    depths = list(input.depths, "depths", 20),
    m = new Model(true),
    options = [],
    vars = [];
  ids(candidates);
  const minSamples=number(input.minSamples,0),maxSamples=number(input.maxSamples,candidates.length);
  if (!Number.isInteger(minSamples)||!Number.isInteger(maxSamples)||minSamples<0||maxSamples<minSamples)
    throw new Error("Sample limits must be nonnegative integers with minSamples <= maxSamples.");
  const coverageInput=input.requiredCoverage ?? input.coverage ?? {};
  const requested=Array.isArray(coverageInput)
    ? coverageInput.map(c=>({id:c.variant ?? c.id,minimum:c.minCoverage ?? c.coverage ?? 1}))
    : Object.entries(coverageInput).map(([id,minimum])=>({id,minimum}));
  for(const target of input.targets || [])requested.push(typeof target==='string'?{id:target,minimum:1}:{id:target.id,minimum:target.coverage ?? 1});
  if(requested.some(c=>typeof c.id!=="string"||!c.id||number(c.minimum)<0))throw new Error("Coverage requires variant IDs and nonnegative finite minimum expected observations.");
  for (const person of candidates)
    for (const depth of depths) {
      const d = number(depth.depth);
      if (d <= 0) throw new Error("Depth must be positive.");
      const cost = number(person.cost) * number(depth.costMultiplier, d);
      const scale=number(input.qualityScale,10);
      if(cost<0||scale<=0)throw new Error("Sequencing costs must be nonnegative and qualityScale positive.");
      const quality = 1 - Math.exp(-d / scale);
      const known = number(person.existingQuality, 0);
      if(known<0||known>1||Object.values(person.variants||{}).some(p=>number(p)<0||number(p)>1))throw new Error("Variant probabilities and existingQuality must be between zero and one.");
      const info = Object.entries(person.variants || {}).reduce(
        (a, [v, p]) =>
          a +
          number(supplied(input.weights,v), 1) *
            number(p) *
            Math.max(0, quality - known),
        0,
      );
      options.push({ id: person.id, depth: d, cost, information: info,
        expectedCoverage:Object.fromEntries(Object.entries(person.variants||{}).map(([id,p])=>[id,number(p)*quality])) });
      vars.push(m.variable(info));
    }
  candidates.forEach((p) =>
    m.row(
      options.flatMap((o, i) => (o.id === p.id ? [[1, vars[i]]] : [])),
      "<=",
      1,
    ),
  );
  m.row(
    options.map((o, i) => [o.cost, vars[i]]),
    "<=",
    number(input.budget, 10000),
  );
  m.row(vars.map(v=>[1,v]),">=",minSamples);
  m.row(vars.map(v=>[1,v]),"<=",maxSamples);
  for(const c of requested)m.row(options.map((o,i)=>[supplied(o.expectedCoverage,c.id)??0,vars[i]]),">=",c.minimum);
  for (const [a, b, relatedness] of input.relatedness || [])
    if (relatedness >= number(input.maxRelatedness, 0.9))
      m.row(
        options.flatMap((o, i) =>
          [a, b].includes(o.id) ? [[1, vars[i]]] : [],
        ),
        "<=",
        1,
      );
  const r = await m.solve(),
    chosen = selected(options, vars, r);
  return {
    ...r,
    selected: chosen,
    totalCost: chosen.reduce((a, x) => a + x.cost, 0),
    sampleCount:chosen.length,
    coverage:Object.fromEntries(requested.reduce((byId,c)=>{const previous=byId.get(c.id);byId.set(c.id,{required:previous?Math.max(number(previous.required),number(c.minimum)):c.minimum,actual:previous?.actual??chosen.reduce((sum,o)=>sum+(supplied(o.expectedCoverage,c.id)??0),0)});return byId;},new Map())),
    assumptions:
      "Quality = 1 − exp(−depth / qualityScale); information is weighted incremental variant quality. Related pairs at or above the threshold cannot both be chosen. minSamples/maxSamples bound sample count. requiredCoverage (or coverage) maps variant IDs to minimum expected observations, summing presence probability × quality over selected individuals; an array of {variant,minCoverage} or targets {id,coverage} is also accepted. Coverage is expected, not guaranteed realized coverage.",
  };
}
async function variants(input) {
  const samples = list(input.samples, "samples", 300),
    snps = list(input.snps, "snps", 5000),
    m = new Model(),
    vars = snps.map((s) => m.variable(number(s.cost, 1)));
  for (let i = 0; i < samples.length; i++)
    for (let j = i + 1; j < samples.length; j++)
      m.row(
        snps.flatMap((s, k) => {const calls=s.genotypes;if(calls==null||!Object.hasOwn(calls,samples[i]))return [];const a=calls[samples[i]];if(a===undefined||!Object.hasOwn(calls,samples[j]))return [];const b=calls[samples[j]];return b!==undefined&&a!==b?[[1,vars[k]]]:[];}),
        ">=",
        1,
      );
  for (const t of input.targets || [])
    m.row(
      snps.flatMap((s, i) =>
        (s.targets || []).includes(t) ? [[1, vars[i]]] : [],
      ),
      ">=",
      1,
    );
  for (const [a, b] of input.linkageConflicts || []) {
    const ia = snps.findIndex((s) => s.id === a),
      ib = snps.findIndex((s) => s.id === b);
    if (ia >= 0 && ib >= 0)
      m.row(
        [
          [1, vars[ia]],
          [1, vars[ib]],
        ],
        "<=",
        1,
      );
  }
  const r = await m.solve();
  return {
    ...r,
    selected: selected(snps, vars, r),
    pairs: (samples.length * (samples.length - 1)) / 2,
    assumptions:
      "Minimum-cost SNP set distinguishes every pair of supplied samples. Missing genotypes do not distinguish a pair; linkage conflicts forbid redundant combinations.",
  };
}
async function metabolic(input) {
  const supplied=(map,key)=>map!=null&&Object.hasOwn(map,key)?map[key]:undefined;
  const reactions = list(input.reactions, "reactions", 3000),
    metabolites = list(input.metabolites, "metabolites", 1000),
    m = new Model(true),
    vars = reactions.map((r) =>
      m.variable(
        r.id === input.product ? 1 : number(r.objective, 0),
        number(r.lower, 0),
        number(r.upper, 1000),
        false,
      ),
    );
  for (const metabolite of metabolites)
    m.row(
      reactions.flatMap((r, i) => {const value=supplied(r.stoichiometry,metabolite);return value?[[number(value),vars[i]]]:[];}),
      "=",
      0,
    );
  for (const c of input.constraints || [])
    m.row(
      reactions.flatMap((r, i) => {const value=supplied(c.coefficients,r.id);return value?[[number(value),vars[i]]]:[];}),
      c.op,
      c.rhs,
    );
  const r = await m.solve();
  return {
    ...r,
    fluxes: r.feasible
      ? Object.fromEntries(reactions.map((x, i) => [x.id, r.values[vars[i]]]))
      : {},
    assumptions:
      "Steady-state flux balance: S·v = 0, bounded reaction fluxes, maximize the weighted sum of reaction fluxes. The product reaction uses coefficient 1; other reactions use their supplied objective coefficient (default 0).",
  };
}
async function knockout(input) {
  const genes = list(input.genes, "genes", 3000),
    m = new Model(),
    vars = genes.map((g) =>
      m.variable(number(typeof g === "string" ? 1 : g.cost, 1)),
    ),
    names = genes.map((g) => (typeof g === "string" ? g : g.id));
  for (const p of list(input.pathways, "pathways", 3000)) {
    const indices = p.genes.map((g) => names.indexOf(g));
    if (indices.some((i) => i < 0))
      throw new Error("Pathway refers to unknown gene.");
    const terms = indices.map((i) => [1, vars[i]]);
    if (p.active) {
      if (p.logic === "OR") m.row(terms, "<=", indices.length - 1);
      else m.row(terms, "=", 0);
    } else if (p.logic === "OR") m.row(terms, "=", indices.length);
    else m.row(terms, ">=", 1);
  }
  const r = await m.solve();
  return {
    ...r,
    selected: r.feasible ? names.filter((g, i) => r.values[vars[i]] > 0.5) : [],
    assumptions:
      "Boolean pathway viability with AND (all genes required) or OR (redundant genes) rules; required pathway activity encodes the desired phenotype.",
  };
}
async function regulatory(input) {
  const nodes = list(input.nodes, "nodes", 100),
    edges = input.edges || [],
    steps = number(input.steps, 3),
    m = new Model();
  if (!Number.isInteger(steps) || steps < 1 || steps > 20)
    throw new Error("Steps must be 1–20.");
  const byId = new Map(nodes.map((n, i) => [n.id, i]));
  const states = Array.from({ length: steps + 1 }, () =>
      nodes.map(() => m.variable(0)),
    ),
    on = Array.from({ length: steps }, () =>
      nodes.map((n) => m.variable(number(n.cost, 1))),
    ),
    off = Array.from({ length: steps }, () =>
      nodes.map((n) => m.variable(number(n.cost, 1))),
    );
  nodes.forEach((n, i) =>
    m.row([[1, states[0][i]]], "=", number(n.initial, 0)),
  );
  for (let t = 0; t < steps; t++)
    nodes.forEach((n, i) => {
      m.row(
        [
          [1, on[t][i]],
          [1, off[t][i]],
        ],
        "<=",
        1,
      );
      m.row(
        [
          [1, states[t + 1][i]],
          [-1, on[t][i]],
        ],
        ">=",
        0,
      );
      m.row(
        [
          [1, states[t + 1][i]],
          [1, off[t][i]],
        ],
        "<=",
        1,
      );
      const incoming = edges.filter((e) => e.to === n.id);
      if (incoming.some((e) => !byId.has(e.from)))
        throw new Error("Unknown regulatory node.");
      const terms = incoming.map((e) => [
        number(e.weight),
        states[t][byId.get(e.from)],
      ]);
      if (
        incoming.some((e) => !Number.isInteger(e.weight)) ||
        !Number.isInteger(n.threshold)
      )
        throw new Error("Regulatory weights and thresholds must be integers.");
      const M =
        1 +
        Math.abs(n.threshold) +
        incoming.reduce((a, e) => a + Math.abs(e.weight), 0);
      m.row(
        [...terms, [-M, states[t + 1][i]], [M, on[t][i]], [M, off[t][i]]],
        ">=",
        n.threshold - M,
      );
      m.row(
        [...terms, [-M, states[t + 1][i]], [-M, on[t][i]], [-M, off[t][i]]],
        "<=",
        n.threshold - 1,
      );
      if (n.intervenable === false) {
        m.row([[1, on[t][i]]], "=", 0);
        m.row([[1, off[t][i]]], "=", 0);
      }
    });
  for (const [id, value] of Object.entries(input.target || {})) {
    if (!byId.has(id)) throw new Error("Unknown target node");
    m.row([[1, states[steps][byId.get(id)]]], "=", number(value));
  }
  const r = await m.solve();
  return {
    ...r,
    trajectory: r.feasible
      ? states.map((row) =>
          Object.fromEntries(
            nodes.map((n, i) => [n.id, Math.round(r.values[row[i]])]),
          ),
        )
      : [],
    interventions: r.feasible
      ? on.flatMap((row, t) =>
          nodes.flatMap((n, i) =>
            r.values[row[i]] > 0.5
              ? [{ step: t + 1, node: n.id, value: 1 }]
              : r.values[off[t][i]] > 0.5
                ? [{ step: t + 1, node: n.id, value: 0 }]
                : [],
          ),
        )
      : [],
    assumptions:
      "Synchronous integer-weight threshold network; controls clamp nodes for one time step. Minimize total intervention cost.",
  };
}
const geneticCode = {
  F: ["TTT", "TTC"],
  L: ["TTA", "TTG", "CTT", "CTC", "CTA", "CTG"],
  I: ["ATT", "ATC", "ATA"],
  M: ["ATG"],
  V: ["GTT", "GTC", "GTA", "GTG"],
  S: ["TCT", "TCC", "TCA", "TCG", "AGT", "AGC"],
  P: ["CCT", "CCC", "CCA", "CCG"],
  T: ["ACT", "ACC", "ACA", "ACG"],
  A: ["GCT", "GCC", "GCA", "GCG"],
  Y: ["TAT", "TAC"],
  "*": ["TAA", "TAG", "TGA"],
  H: ["CAT", "CAC"],
  Q: ["CAA", "CAG"],
  N: ["AAT", "AAC"],
  K: ["AAA", "AAG"],
  D: ["GAT", "GAC"],
  E: ["GAA", "GAG"],
  C: ["TGT", "TGC"],
  W: ["TGG"],
  R: ["CGT", "CGC", "CGA", "CGG", "AGA", "AGG"],
  G: ["GGT", "GGC", "GGA", "GGG"],
};
export function translate(sequence) {
  sequence = dna(sequence);
  if (sequence.length % 3)
    throw new Error("Coding sequence must contain complete codons.");
  return sequence
    .match(/.{3}/g)
    .map(
      (c) =>
        Object.entries(geneticCode).find(([, cs]) => cs.includes(c))?.[0] ||
        "X",
    )
    .join("");
}
function codon(input) {
  assertCodonOptimizerEligibility(input);
  const protein = input.protein || translate(input.sequence);
  if (
    typeof protein !== "string" ||
    !protein.length ||
    protein.length > 200 ||
    [...protein].some((a) => !geneticCode[a])
  )
    throw new Error(
      "Use a protein of 1–200 standard amino acids (or a coding DNA sequence).",
    );
  const avoid = (input.avoidMotifs || []).map((s) => dna(s));
  if (avoid.some((m) => m.length > 12))
    throw new Error("Forbidden motifs are limited to 12 bases.");
  const maxSuffix = Math.max(0, ...avoid.map((s) => s.length - 1)),
    minGC = Math.ceil(protein.length * 3 * number(input.gcMin, 0)),
    maxGC = Math.floor(protein.length * 3 * number(input.gcMax, 1));
  let states = new Map([[":0", { suffix: "", gc: 0, score: 0, sequence: "" }]]);
  for (let pos = 0; pos < protein.length; pos++) {
    const next = new Map();
    for (const state of states.values())
      for (const c of geneticCode[protein[pos]]) {
        const joined = state.suffix + c;
        if (avoid.some((m) => joined.includes(m))) continue;
        const gc = state.gc + (c.match(/[GC]/g) || []).length;
        if (gc > maxGC || gc + (protein.length - pos - 1) * 3 < minGC) continue;
        const suffix = maxSuffix ? joined.slice(-maxSuffix) : "",
          score =
            state.score +
            Math.log(Math.max(1e-9, number(input.frequencies?.[c], 1))),
          key = suffix + ":" + gc;
        if (!next.has(key) || next.get(key).score < score)
          next.set(key, { suffix, gc, score, sequence: state.sequence + c });
      }
    if (next.size > 200000)
      throw new Error(
        "Codon state space too large; reduce motif length or protein length.",
      );
    states = next;
  }
  const best = [...states.values()]
    .filter((s) => s.gc >= minGC && s.gc <= maxGC)
    .sort((a, b) => b.score - a.score)[0];
  return {
    status: best ? "Optimal" : "Infeasible",
    optimal: Boolean(best),
    feasible: Boolean(best),
    solver: "Dynamic programming",
    sequence: best?.sequence,
    protein,
    objective: best?.score,
    gc: best ? best.gc / (protein.length * 3) : null,
    assumptions:
      "Maximize sum log codon frequencies while preserving the amino-acid sequence, enforcing GC bounds, and forbidding motifs. Uniform frequencies are used for unspecified codons.",
  };
}
function assembly(input) {
  const original = list(input.reads, "reads", 16).map((r) => dna(r));
  const reads = [...new Set(original)].filter(
      (r, i, all) => !all.some((o, j) => j !== i && o.includes(r)),
    ),
    n = reads.length,
    overlap = Array.from({ length: n }, () => Array(n).fill(0));
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++)
      if (i !== j)
        for (
          let k = Math.min(reads[i].length, reads[j].length);
          k >= number(input.minOverlap, 1);
          k--
        )
          if (reads[i].slice(-k) === reads[j].slice(0, k)) {
            overlap[i][j] = k;
            break;
          }
  const dp = Array.from({ length: 1 << n }, () => Array(n)),
    previous = Array.from({ length: 1 << n }, () => Array(n));
  for (let i = 0; i < n; i++) dp[1 << i][i] = reads[i].length;
  for (let mask = 1; mask < 1 << n; mask++)
    for (let j = 0; j < n; j++)
      if (dp[mask][j] !== undefined)
        for (let k = 0; k < n; k++)
          if (!(mask & (1 << k))) {
            if (
              input.requireOverlap &&
              overlap[j][k] < number(input.minOverlap, 1)
            )
              continue;
            const newMask = mask | (1 << k),
              cost = dp[mask][j] + reads[k].length - overlap[j][k];
            if (dp[newMask][k] === undefined || cost < dp[newMask][k]) {
              dp[newMask][k] = cost;
              previous[newMask][k] = j;
            }
          }
  const final = (1 << n) - 1;
  let last = dp[final].reduce(
    (a, v, i) => (v !== undefined && (a < 0 || v < dp[final][a]) ? i : a),
    -1,
  );
  if (last < 0)
    return {
      status: "Infeasible",
      feasible: false,
      solver: "Overlap graph / subset dynamic programming",
    };
  const route = [];
  let mask = final;
  while (last !== undefined) {
    route.unshift(last);
    const prev = previous[mask][last];
    mask ^= 1 << last;
    last = prev;
  }
  let sequence = reads[route[0]];
  for (let i = 1; i < route.length; i++)
    sequence += reads[route[i]].slice(overlap[route[i - 1]][route[i]]);
  return {
    status: "Optimal",
    optimal: true,
    feasible: true,
    solver: "Overlap graph / subset dynamic programming",
    sequence,
    path: route.map((i) => reads[i]),
    objective: sequence.length,
    consistent: original.every((r) => sequence.includes(r)),
    assumptions:
      "Exact shortest superstring over supplied, oriented reads, up to 16. This is a small assembly model; it does not infer read orientation or sequencing-error corrections.",
  };
}
async function haplotype(input) {
  const reads = list(input.reads, "reads", 1000),
    loci = number(input.loci),
    ploidy = number(input.ploidy, 2);
  if (
    !Number.isInteger(loci) ||
    loci < 1 ||
    loci > 300 ||
    !Number.isInteger(ploidy) ||
    ploidy < 2 ||
    ploidy > 4
  )
    throw new Error("Use 1–300 loci and ploidy 2–4.");
  const m = new Model(),
    alleles = Array.from({ length: ploidy }, () =>
      Array.from({ length: loci }, () => m.variable(0)),
    ),
    assignments = reads.map(() =>
      Array.from({ length: ploidy }, () => m.variable(0)),
    );
  reads.forEach((read, r) => {
    if (typeof read !== "string" || read.length !== loci || /[^01-]/.test(read))
      throw new Error("Reads must use 0/1/- across all loci.");
    m.row(
      assignments[r].map((v) => [1, v]),
      "=",
      1,
    );
    for (let h = 0; h < ploidy; h++)
      [...read].forEach((a, i) => {
        if (a === "-") return;
        const z = m.variable(number(input.weights?.[r], 1));
        if (a === "0")
          m.row(
            [
              [1, z],
              [-1, alleles[h][i]],
              [-1, assignments[r][h]],
            ],
            ">=",
            -1,
          );
        else
          m.row(
            [
              [1, z],
              [1, alleles[h][i]],
              [-1, assignments[r][h]],
            ],
            ">=",
            0,
          );
      });
  });
  const result = await m.solve();
  return {
    ...result,
    haplotypes: result.feasible
      ? alleles.map((row) =>
          row.map((v) => Math.round(result.values[v])).join(""),
        )
      : [],
    assignment: result.feasible
      ? assignments.map((row) => row.findIndex((v) => result.values[v] > 0.5))
      : [],
    assumptions:
      "Minimum weighted error correction on biallelic phased reads; missing alleles are ignored.",
  };
}
function rng(seed) {
  let n = seed >>> 0;
  return () => {
    n = (1664525 * n + 1013904223) >>> 0;
    return n / 4294967296;
  };
}
function breeding(input) {
  const parents = list(input.parents, "parents", 30),
    target = input.target;
  if (typeof target !== "string" || !/^[01]{1,20}$/.test(target))
    throw new Error("Target haplotype must use 1–20 biallelic loci (0/1).");
  const loci = target.length,
    recombination = input.recombination || Array(loci - 1).fill(0.5);
  if (
    recombination.length !== loci - 1 ||
    recombination.some((p) => !Number.isFinite(p) || p < 0 || p > 0.5)
  )
    throw new Error(
      "Supply one recombination probability (0–0.5) between adjacent loci.",
    );
  parents.forEach((p) => {
    if (
      !p.id ||
      !Array.isArray(p.haplotypes) ||
      p.haplotypes.length !== 2 ||
      p.haplotypes.some((h) => h.length !== loci || /[^01]/.test(h))
    )
      throw new Error(
        "Each diploid parent needs an id and two phased 0/1 haplotypes.",
      );
  });
  const generations = number(input.generations, 3),
    maxCrosses=number(input.maxCrosses,Number.MAX_SAFE_INTEGER),
    beamWidth = number(input.beamWidth, 12),
    draws = number(input.draws, 128);
  if (
    !Number.isInteger(generations) ||
    generations < 1 ||
    generations > 5 ||
    beamWidth < 2 ||
    beamWidth > 30 ||
    draws < 1 ||
    draws > 1024
    || !Number.isInteger(maxCrosses) || maxCrosses<0
  )
    throw new Error("Use 1–5 generations, beam width 2–30, draws 1–1024, and a nonnegative integer maxCrosses.");
  const random = rng(number(input.seed, 42));
  const probabilities = new Map();
  const probability = (p, haplotype = target) => {
    const key = p.haplotypes.join("/") + ":" + haplotype;
    if (probabilities.has(key)) return probabilities.get(key);
    let weights = p.haplotypes.map((h) => (h[0] === haplotype[0] ? 0.5 : 0));
    for (let i = 1; i < loci; i++) {
      const r = recombination[i - 1];
      weights = [0, 1].map((h) =>
        p.haplotypes[h][i] === haplotype[i]
          ? weights[h] * (1 - r) + weights[1 - h] * r
          : 0,
      );
    }
    const result = weights[0] + weights[1];
    probabilities.set(key, result);
    return result;
  };
  const gamete = (p) => {
    let h = random() < 0.5 ? 0 : 1,
      s = p.haplotypes[h][0];
    for (let i = 1; i < loci; i++) {
      if (random() < recombination[i - 1]) h = 1 - h;
      s += p.haplotypes[h][i];
    }
    return s;
  };
  let beam = parents.map((p) => ({ ...p, route: [], generation: 0 })),
    best = parents.some(p=>p.haplotypes.every(h=>h===target))
      ? {route:[],objective:0,probability:1,generations:0}:null;
  for (let gen = 1; gen <= generations; gen++) {
    const offspring = new Map();
    for (let i = 0; i < beam.length; i++)
      for (let j = i; j < beam.length; j++) {
        const a = beam[i],
          b = beam[j],
          p = probability(a) * probability(b);
        const inherited = [
          ...new Map([...a.route, ...b.route].map((x) => [x.id, x])).values(),
        ];
        if(inherited.length+1>maxCrosses)continue;
        if (p > 0) {
          const route = [
            ...inherited,
            {
              id: `target-${gen}-${i}-${j}`,
              parents: [a.id, b.id],
              offspring: [target, target],
              generation: gen,
              probability: p,
              expectedOffspring: 1 / p,
            },
          ];
          const score =
            number(input.generationWeight, 1) * gen +
            number(input.crossWeight, 1) * route.length +
            number(input.offspringWeight, 0.01) *
              route.reduce((sum, r) => sum + r.expectedOffspring, 0) -
            number(input.probabilityWeight, 1) * Math.log(p);
          if (!best || score < best.objective)
            best = {
              route,
              objective: score,
              probability: p,
              generations: gen,
            };
        }
        for (let k = 0; k < draws; k++) {
          const h = [gamete(a), gamete(b)].sort(),
            key = h.join("/");
          const probabilityOfOffspring =
            probability(a, h[0]) * probability(b, h[1]) +
            (h[0] === h[1] ? 0 : probability(a, h[1]) * probability(b, h[0]));
          if (probabilityOfOffspring <= 0) continue;
          const routeCost =
            inherited.reduce((sum, r) => sum + r.expectedOffspring, 0) +
            1 / probabilityOfOffspring;
          if (offspring.has(key) && offspring.get(key).routeCost <= routeCost)
            continue;
          const desired = h.reduce(
            (n, x) => n + [...x].filter((v, l) => v === target[l]).length,
            0,
          );
          const id = `cross-${gen}-${i}-${j}-${k}`,
            step = {
              id,
              parents: [a.id, b.id],
              offspring: h,
              generation: gen,
              probability: probabilityOfOffspring,
              expectedOffspring: 1 / probabilityOfOffspring,
            };
          offspring.set(key, {
            id,
            haplotypes: h,
            desired,
            routeCost,
            generation: gen,
            route: [...inherited, step],
          });
        }
      }
    beam = [
      ...parents.map((p) => ({ ...p, route: [], generation: 0 })),
      ...[...offspring.values()]
        .sort((a, b) => b.desired - a.desired || a.routeCost - b.routeCost)
        .slice(0, beamWidth),
    ];
  }
  return {
    status: best ? "Feasible route" : "No route found",
    optimal: false,
    feasible: Boolean(best),
    solver: "Seeded stochastic beam search with linked meiosis",
    ...best,
    assumptions:
      "Target is homozygous for the requested haplotype. Gamete and offspring probabilities are exact under the supplied linked recombination model; expected offspring = 1 / probability at each cross. maxCrosses bounds distinct crosses in the complete inherited route. Candidate intermediate offspring are sampled. Minimize weighted generations, crosses, expected offspring and negative log target probability. Search does not prove global optimality.",
  };
}
export function motifs(input) {
  const s = dna(input.sequence),
    pattern = (input.pattern || "").toUpperCase();
  if (!/^[ACGTRYSWKMBDHVN]{1,50}$/.test(pattern))
    throw new Error("Enter a 1–50 base IUPAC motif.");
  const iupac = {
    A: "A",
    C: "C",
    G: "G",
    T: "T",
    R: "AG",
    Y: "CT",
    S: "GC",
    W: "AT",
    K: "GT",
    M: "AC",
    B: "CGT",
    D: "AGT",
    H: "ACT",
    V: "ACG",
    N: "ACGT",
  };
  const re = new RegExp(
    "^" + [...pattern].map((b) => "[" + iupac[b] + "]").join(""),
  );
  const hits = [];
  for (const strand of ["+", "-"]) {
    const seq = strand === "+" ? s : reverseComplement(s);
    for (let i = 0; i + pattern.length <= seq.length; i++)
      if (re.test(seq.slice(i, i + pattern.length)))
        hits.push({
          start: strand === "+" ? i : s.length - i - pattern.length,
          end: strand === "+" ? i + pattern.length : s.length - i,
          strand,
          sequence: seq.slice(i, i + pattern.length),
        });
  }
  return {
    pattern,
    hits,
    solver: "IUPAC sliding-window scan",
    status: "Complete",
  };
}
export function ancestry(input) {
  const variants = list(input.variants, "variants", 2000),
    populations = list(input.populations, "reference populations", 20);
  const markerIds = new Set(), populationNames = new Set();
  for (const variant of variants) {
    if (!variant || typeof variant.id !== "string" || !variant.id.trim() || markerIds.has(variant.id))
      throw new Error("Variant marker IDs must be nonempty strings and distinct; repeated markers cannot count as independent evidence.");
    markerIds.add(variant.id);
    if (![0, 1, 2].includes(variant.dosage))
      throw new Error("Dosage must be 0/1/2 and frequencies between 0 and 1.");
  }
  for (const population of populations) {
    if (!population || typeof population.name !== "string" || !population.name.trim() || populationNames.has(population.name))
      throw new Error("Reference population names must be nonempty strings and distinct.");
    populationNames.add(population.name);
    const frequencies = population.frequencies;
    if (!frequencies || typeof frequencies !== "object" || Array.isArray(frequencies) || ![Object.prototype, null].includes(Object.getPrototypeOf(frequencies)))
      throw new Error("Reference frequencies must be a plain marker-to-frequency object.");
    if (Object.values(frequencies).some(frequency => !Number.isFinite(frequency) || frequency < 0 || frequency > 1))
      throw new Error("Dosage must be 0/1/2 and frequencies between 0 and 1.");
    if (variants.some(variant => !Object.hasOwn(frequencies, variant.id)))
      throw new Error("All populations need frequencies for all submitted variants.");
  }
  const scores = populations.map((pop) => {
    let logLikelihood = 0,
      used = 0;
    for (const v of variants) {
      const p = pop.frequencies?.[v.id];
      if (p === undefined) continue;
      if (
        ![0, 1, 2].includes(v.dosage) ||
        !Number.isFinite(p) ||
        p < 0 ||
        p > 1
      )
        throw new Error(
          "Dosage must be 0/1/2 and frequencies between 0 and 1.",
        );
      const q = Math.max(1e-6, Math.min(1 - 1e-6, p));
      logLikelihood +=
        v.dosage * Math.log(q) +
        (2 - v.dosage) * Math.log(1 - q) +
        (v.dosage === 1 ? Math.log(2) : 0);
      used++;
    }
    return { population: pop.name, logLikelihood, markers: used };
  });
  const common = variants.filter((v) =>
    populations.every((p) => p.frequencies?.[v.id] !== undefined),
  );
  if (common.length !== variants.length)
    throw new Error(
      "All populations need frequencies for all submitted variants.",
    );
  const max = Math.max(...scores.map((s) => s.logLikelihood)),
    sum = scores.reduce((n, s) => n + Math.exp(s.logLikelihood - max), 0);
  return {
    status: "Complete",
    scores: scores.map((s) => ({
      ...s,
      relativeLikelihood: Math.exp(s.logLikelihood - max) / sum,
    })),
    assumptions:
      "Reference-population likelihood using supplied independent markers under Hardy–Weinberg equilibrium. These are relative likelihoods, not ancestry percentages or an admixture estimate. Use pruned, representative reference panels.",
  };
}
export async function optimize(kind, input) {
  if (!input || typeof input !== "object")
    throw new Error("Supply a JSON input object.");
  switch (kind) {
    case "population-crispr":
      return populationGuides(input);
    case "crispr":
    case "minimal-guides":
    case "multiplex-crispr":
      return cover(input, kind);
    case "primer":
      return primers(input, false);
    case "multiplex-pcr":
      return primers(input, true);
    case "codon":
      return codon(input);
    case "assembly":
      return assembly(input);
    case "haplotype":
      return haplotype(input);
    case "breeding":
      return breeding(input);
    case "knockout":
      return knockout(input);
    case "metabolic":
      return metabolic(input);
    case "sequencing":
      return sequencing(input);
    case "variant-panel":
      return variants(input);
    case "regulatory":
      return regulatory(input);
    case "motif":
      return motifs(input);
    case "ancestry":
      return ancestry(input);
    default:
      throw new Error("Unknown optimization problem.");
  }
}
