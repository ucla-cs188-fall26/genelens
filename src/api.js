import {retryAfterMilliseconds} from '../shared/evidence-transport-retry.js';

export async function api(url, body, options = {}) {
  let r;
  try{r = await fetch("/api" + url, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    ...(options.signal ? {signal:options.signal} : {}),
  });}catch(error){if(error&&typeof error==='object'&&error.name!=='AbortError')error.transportFailure=true;throw error;}
  let j;
  try{j=await r.json();}catch(error){
    if(error?.name==='AbortError')throw error;
    if(r.ok){if(error?.name==='TypeError')error.transportFailure=true;throw error;}
    j={};
  }
  if (!r.ok) {
    const error = new Error(j?.error || "Request failed");
    error.workspace = j?.workspace;
    error.conflict = j?.conflict;
    error.status = r.status;
    error.retryAfterMs=retryAfterMilliseconds(r.headers?.get?.('retry-after'));
    throw error;
  }
  return j;
}
export function download(name, text, type = "application/json") {
  const a = document.createElement("a"),
    url = URL.createObjectURL(new Blob([text], { type }));
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
