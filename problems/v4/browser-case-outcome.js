// Playwright's "expected" classification also includes expected failures and
// skips. Release evidence requires one actual pass, without a retry.
export function isCleanBrowserPass(test) {
  return test?.status === 'expected' && test.expectedStatus === 'passed'
    && Array.isArray(test.results) && test.results.length === 1
    && test.results[0]?.status === 'passed';
}
