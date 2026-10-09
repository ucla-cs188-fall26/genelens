// Only adapter-contract rejections known to precede provider dispatch may drop
// an idempotency identity. Network/502/409 remain ambiguous and retain it.
export function submissionDefinitelyRejected(error) {
  return [400,429,503].includes(error?.status);
}
