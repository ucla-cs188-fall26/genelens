import { IUPAC_COMPLEMENT } from './coordinate-model.js';

// Pure sequence utilities shared by document and scientific code. Importing
// these functions must not require loading document mutation/recovery modules.
export const complement = (s) =>
  s
    .toUpperCase()
    .replace(
      /[ACGTRYSWKMBDHVN]/g,
      (b) => IUPAC_COMPLEMENT[b],
    );
export const reverseComplement = (s) => {
  // Uppercase first (including expansions), then reverse UTF-16 code units,
  // exactly as complement(s).split('').reverse().join('') did.
  const upper = s.toUpperCase(), result = new Array(upper.length);
  for (let i = 0; i < upper.length; i++) {
    const base = upper[upper.length - 1 - i];
    result[i] = IUPAC_COMPLEMENT[base] || base;
  }
  return result.join('');
};
export function dna(s, allowEmpty = false) {
  if (
    typeof s !== "string" ||
    (!allowEmpty && !s.length) ||
    /[^ACGTRYSWKMBDHVN]/i.test(s) ||
    s.length > 100000
  )
    throw new Error("Use IUPAC DNA symbols A C G T R Y S W K M B D H V N; maximum 100,000 bases.");
  return s.toUpperCase();
}
