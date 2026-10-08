import { reverseComplement } from "../shared/model.js";

export function motifMatchesWorkspace(input, source, state) {
  return !!source && typeof input?.sequence === "string" && input.sequence.toUpperCase() === state.sequence &&
    source.sequence === state.sequence && source.genome === state.genome && source.chrom === state.chrom && source.start === state.start;
}

/** Verify sequence + PAM, not merely plausible-looking coordinates. */
export function guidesMatchWorkspace(guides, source, state) {
  if (!guides?.length || !source || source.genome !== state.genome) return false;
  return guides.every(guide => [state, source].some((region, index) => {
    if (region.genome !== state.genome || guide.chrom !== region.chrom || !Number.isInteger(guide.position) ||
      !["+", "-"].includes(guide.strand) || !/^[ACGT]{20}$/i.test(guide.sequence || "") || !/^[ACGT]GG$/i.test(guide.pam || "")) return false;
    if (index === 1 && (source.source !== "UCSC" || source.sequence !== source.reference ||
      (guide.chrom === state.chrom && guide.position >= state.start && guide.position + 23 <= state.start + state.sequence.length))) return false;
    const offset = guide.position - region.start;
    if (offset < 0 || offset + 23 > region.sequence.length) return false;
    const target = region.sequence.slice(offset, offset + 23);
    const oriented = guide.strand === "-" ? reverseComplement(target) : target;
    return oriented === (guide.sequence + guide.pam).toUpperCase();
  }));
}
