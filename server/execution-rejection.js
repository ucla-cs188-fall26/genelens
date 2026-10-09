// Private identity proof; provider JSON and HTTP status codes cannot create it.
const beforeDispatch = new WeakSet();
export function markPreDispatchRejection(error) { beforeDispatch.add(error); return error; }
export function isPreDispatchRejection(error) { return !!error && beforeDispatch.has(error); }
